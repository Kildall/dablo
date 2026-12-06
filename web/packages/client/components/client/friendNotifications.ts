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
