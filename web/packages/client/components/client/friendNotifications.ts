import type { RelationshipStatus } from "stoat-api";

/**
 * Work out whether a relationship change deserves a friend-request notification
 * @returns "incoming" for a new request, "accepted" when our request was accepted
 */
export function classifyRelationshipChange(
  previous: RelationshipStatus,
  next: RelationshipStatus,
): "incoming" | "accepted" | undefined {
  if (next === "Incoming" && previous !== "Incoming") return "incoming";
  if (previous === "Outgoing" && next === "Friend") return "accepted";
  return undefined;
}

/**
 * Number shown on the desktop app icon: pending friend requests, unread
 * conversations and server mentions. Never negative.
 */
export function computeBadgeCount(input: {
  incomingRequests: number;
  unreadConversations: number;
  serverMentions: number;
}): number {
  return Math.max(
    0,
    input.incomingRequests + input.unreadConversations + input.serverMentions,
  );
}

export type FriendToastKind = "incoming" | "accepted";

/** The part of a user the toast bookkeeping reads */
export type FriendToastUser = {
  id: string;
  /** the SDK types this as a plain string */
  relationship?: string | null;
};

/**
 * Relationship a toast of each kind is about; once the user leaves it the
 * toast is stale
 */
const TOAST_RELATIONSHIP: Record<FriendToastKind, RelationshipStatus> = {
  incoming: "Incoming",
  accepted: "Friend",
};

/** How long a friend toast stays up; the pending badge remains afterwards */
export const FRIEND_TOAST_DELAY_MS = 15_000;

/**
 * Bookkeeping for friend toasts: at most one per user, closed as soon as the
 * relationship it is about has moved on, and all closed on dispose.
 *
 * `open` shows a toast and returns its id, `close` dismisses one by id.
 */
export function createFriendToasts<U extends FriendToastUser>(deps: {
  open: (kind: FriendToastKind, user: U) => string;
  close: (id: string) => void;
}) {
  const active = new Map<string, { id: string; kind: FriendToastKind }>();

  /**
   * Close and forget the toast of a user, if any
   */
  function dismiss(userId: string) {
    const toast = active.get(userId);
    if (!toast) return;
    active.delete(userId);
    deps.close(toast.id);
  }

  return {
    /**
     * Apply a relationship change: closes the user's toast when it no longer
     * matches, opens a new one when the change deserves it.
     * @returns The kind of toast opened, if any
     */
    change(
      user: U,
      previous: RelationshipStatus,
      next: RelationshipStatus,
    ): FriendToastKind | undefined {
      const kind = classifyRelationshipChange(previous, next);
      const current = active.get(user.id);
      if (current && (kind || TOAST_RELATIONSHIP[current.kind] !== next)) {
        dismiss(user.id);
      }

      if (kind) active.set(user.id, { id: deps.open(kind, user), kind });
      return kind;
    },

    /**
     * Wrap a toast button: runs `action` only while the user's relationship
     * is still the one the toast is about. A stale toast does nothing and is
     * closed.
     */
    guard(kind: FriendToastKind, user: U, action: () => void): () => void {
      return () => {
        if (user.relationship === TOAST_RELATIONSHIP[kind]) {
          action();
        } else {
          dismiss(user.id);
        }
      };
    },

    /**
     * The toast closed by itself (timeout, close button, action): forget it
     */
    closed(userId: string, id: string) {
      if (active.get(userId)?.id === id) active.delete(userId);
    },

    /**
     * Close every toast still open (client change, logout, unmount)
     */
    dispose() {
      for (const userId of [...active.keys()]) dismiss(userId);
    },
  };
}

/**
 * Whether a friend event may raise an OS notification or flash the window:
 * only in the background, with desktop notifications enabled, and never while
 * Busy or in Focus (the gate NotificationsWorker applies to messages that do
 * not mention us).
 */
export function shouldAlertDesktop(input: {
  focused: boolean;
  notificationsState: string;
  presence?: string | null;
}): boolean {
  if (input.focused) return false;
  if (input.notificationsState !== "allowed") return false;
  return input.presence !== "Busy" && input.presence !== "Focus";
}
