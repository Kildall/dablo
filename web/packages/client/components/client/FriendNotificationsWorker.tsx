import { createEffect, onCleanup } from "solid-js";

import { useLingui } from "@lingui/solid/macro";
import type { User } from "@stoat/lib";
import type { RelationshipStatus } from "stoat-api";

import { useNavigate } from "@revolt/routing";
import { useState } from "@revolt/state";
import { useSnackbar } from "@revolt/ui";

import { useClient } from ".";
import {
  classifyRelationshipChange,
  computeBadgeCount,
} from "./friendNotifications";
import { flashDesktopFrame, setDesktopBadge } from "./nativeBridge";

/**
 * Friend request toasts, OS notifications, desktop badge and frame flash
 */
export function FriendNotificationsWorker() {
  const state = useState();
  const { t } = useLingui();
  const client = useClient();
  const navigate = useNavigate();
  const snackbar = useSnackbar();

  /**
   * Show an OS notification under the same gate as NotificationsWorker
   */
  function osNotify(title: string, user: User, body: string, path: string) {
    if (
      document.hasFocus() ||
      typeof Notification === "undefined" ||
      Notification.permission !== "granted" ||
      state.settings.desktopNotificationsState !== "allowed"
    )
      return;

    const notification = new Notification(title, {
      body,
      icon: user.avatarURL,
      tag: `friend-${user.id}`,
    });

    notification.addEventListener("click", () => {
      window.focus();
      navigate(path);
    });
  }

  function onRelationshipChanged(
    user: User,
    previous: RelationshipStatus,
    next: RelationshipStatus,
  ) {
    const name = user.displayName;

    switch (classifyRelationshipChange(previous, next)) {
      case "incoming": {
        const message = t`${name} sent you a friend request`;
        snackbar.show({
          message,
          action: t`Accept`,
          onAction: () => user.addFriend().catch(snackbar.showError),
          secondaryAction: t`Reject`,
          onSecondaryAction: () =>
            user.removeFriend().catch(snackbar.showError),
          closeOnAction: true,
          closeable: true,
        });
        osNotify(t`Friend request`, user, message, "/friends");
        if (!document.hasFocus()) flashDesktopFrame(true);
        break;
      }
      case "accepted": {
        const message = t`${name} accepted your friend request`;
        snackbar.show({
          message,
          action: t`Message`,
          onAction: async () => {
            try {
              navigate((await user.openDM()).path);
            } catch (e) {
              snackbar.showError(e);
            }
          },
          closeOnAction: true,
          closeable: true,
        });
        osNotify(t`Friend request`, user, message, "/friends");
        break;
      }
    }
  }

  createEffect(() => {
    const c = client();
    c.addListener("userRelationshipChanged", onRelationshipChanged);
    onCleanup(() =>
      c.removeListener("userRelationshipChanged", onRelationshipChanged),
    );
  });

  const onFocus = () => flashDesktopFrame(false);
  window.addEventListener("focus", onFocus);
  onCleanup(() => window.removeEventListener("focus", onFocus));

  createEffect(() => {
    const c = client();
    setDesktopBadge(
      computeBadgeCount({
        incomingRequests: c.users.filter((u) => u.relationship === "Incoming")
          .length,
        unreadConversations: state.ordering
          .orderedConversations(c)
          .filter((channel) => channel.unread).length,
        serverMentions: c.servers
          .toList()
          .reduce(
            (total, server) =>
              total +
              server.channels.reduce(
                (count, channel) =>
                  count +
                  (state.notifications.isChannelMuted(channel)
                    ? 0
                    : (channel.mentions?.size ?? 0)),
                0,
              ),
            0,
          ),
      }),
    );
  });
  onCleanup(() => setDesktopBadge(0));

  return null;
}
