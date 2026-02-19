import { createEffect, onCleanup } from "solid-js";

import { useLingui } from "@lingui-solid/solid/macro";
import type { User } from "stoat.js";

import { useNavigate } from "@revolt/routing";
import { showActionToast } from "@revolt/ui";

import { useClient } from ".";

/**
 * Process and display friend request notifications
 */
export function FriendNotificationsWorker() {
  const { t } = useLingui();
  const client = useClient();
  const navigate = useNavigate();

  const recentlyNotified = new Set<string>();

  /**
   * Handle user relationship changes
   * @param user The user whose relationship changed
   * @param previousRelationship Previous relationship status
   * @param newRelationship New relationship status
   */
  function onUserRelationshipChanged(
    user: User,
    previousRelationship: string,
    newRelationship: string,
  ) {
    const key = `${user.id}-${newRelationship}`;
    if (recentlyNotified.has(key)) return;
    recentlyNotified.add(key);
    setTimeout(() => recentlyNotified.delete(key), 5000);

    const name = user.displayName;
    const icon = user.avatarURL;

    if (newRelationship === "Incoming") {
      // Someone sent us a friend request
      showActionToast({
        message: t`${name} sent you a friend request`,
        icon,
        actions: [
          {
            label: t`Accept`,
            variant: "primary",
            onClick: () => {
              user.addFriend().catch(console.error);
            },
          },
          {
            label: t`Reject`,
            variant: "destructive",
            onClick: () => {
              user.removeFriend().catch(console.error);
            },
          },
        ],
      });

      if (!document.hasFocus() && Notification.permission === "granted") {
        new Notification(t`Friend Request`, {
          body: t`${name} sent you a friend request`,
        });
      }

      window.native?.flashFrame();
    } else if (
      newRelationship === "Friend" &&
      previousRelationship === "Outgoing"
    ) {
      // Someone accepted our friend request
      showActionToast({
        message: t`${name} accepted your friend request`,
        icon,
        actions: [
          {
            label: t`Message`,
            variant: "primary",
            onClick: () => {
              user
                .openDM()
                .then((channel) => {
                  navigate(channel.path);
                })
                .catch(console.error);
            },
          },
        ],
      });

      if (!document.hasFocus() && Notification.permission === "granted") {
        new Notification(t`Friend Request Accepted`, {
          body: t`${name} accepted your friend request`,
        });
      }
    }
  }

  createEffect(() => {
    client().addListener("userRelationshipChanged", onUserRelationshipChanged);
    onCleanup(() =>
      client().removeListener(
        "userRelationshipChanged",
        onUserRelationshipChanged,
      ),
    );
  });

  createEffect(() => {
    const pendingCount = client()
      .users.filter((user) => user.relationship === "Incoming")
      .length;
    window.native?.setBadgeCount(pendingCount);
  });

  return null;
}
