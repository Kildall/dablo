import { createEffect, onCleanup } from "solid-js";

import { useLingui } from "@lingui/solid/macro";
import type { User } from "@stoat/lib";
import type { RelationshipStatus } from "stoat-api";

import { useNavigate } from "@revolt/routing";
import { useState } from "@revolt/state";
import { useSnackbar } from "@revolt/ui";

import { useClient } from ".";
import {
  FRIEND_TOAST_DELAY_MS,
  computeBadgeCount,
  createFriendToasts,
  shouldAlertDesktop,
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
   * Whether to alert outside the app: the gate NotificationsWorker uses
   * (background, desktop notifications on, not Busy or in Focus)
   */
  const mayAlert = () =>
    shouldAlertDesktop({
      focused: document.hasFocus(),
      notificationsState: state.settings.desktopNotificationsState,
      presence: client().user?.status?.presence,
    });

  /**
   * Show an OS notification
   */
  function osNotify(title: string, user: User, body: string, path: string) {
    if (
      typeof Notification === "undefined" ||
      Notification.permission !== "granted"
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

  createEffect(() => {
    const c = client();

    // one toast per user, closed once the relationship it is about has moved
    // on (see createFriendToasts); bound to this client, closed with it
    const toasts = createFriendToasts<User>({
      open(kind, user) {
        const name = user.displayName;
        const id: string = snackbar.show({
          ...(kind === "incoming"
            ? {
                message: t`${name} sent you a friend request`,
                action: t`Accept`,
                onAction: toasts.guard("incoming", user, () =>
                  user.addFriend().catch(snackbar.showError),
                ),
                secondaryAction: t`Reject`,
                onSecondaryAction: toasts.guard("incoming", user, () =>
                  user.removeFriend().catch(snackbar.showError),
                ),
              }
            : {
                message: t`${name} accepted your friend request`,
                action: t`Message`,
                onAction: toasts.guard("accepted", user, async () => {
                  try {
                    navigate((await user.openDM()).path);
                  } catch (e) {
                    snackbar.showError(e);
                  }
                }),
              }),
          closeOnAction: true,
          closeable: true,
          autoCloseDelay: FRIEND_TOAST_DELAY_MS,
          onClose: () => toasts.closed(user.id, id),
        });
        return id;
      },
      close: snackbar.dismiss,
    });

    function onRelationshipChanged(
      user: User,
      previous: RelationshipStatus,
      next: RelationshipStatus,
    ) {
      const name = user.displayName;

      const kind = toasts.change(user, previous, next);
      if (!kind || !mayAlert()) return;

      switch (kind) {
        case "incoming":
          osNotify(
            t`Friend request`,
            user,
            t`${name} sent you a friend request`,
            "/friends",
          );
          flashDesktopFrame(true);
          break;
        case "accepted":
          osNotify(
            t`Friend request`,
            user,
            t`${name} accepted your friend request`,
            "/friends",
          );
          break;
      }
    }

    c.addListener("userRelationshipChanged", onRelationshipChanged);
    onCleanup(() => {
      c.removeListener("userRelationshipChanged", onRelationshipChanged);
      toasts.dispose();
    });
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
