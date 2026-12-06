import { expect, test } from "vitest";

import {
  classifyRelationshipChange,
  computeBadgeCount,
} from "./friendNotifications";

test.each([
  ["None", "Incoming", "incoming"],
  ["Outgoing", "Friend", "accepted"],
  ["Incoming", "Friend", undefined],
  ["Friend", "None", undefined],
  ["Incoming", "Incoming", undefined],
  ["None", "Outgoing", undefined],
  ["Friend", "Blocked", undefined],
] as const)("%s -> %s is %s", (p, n, want) =>
  expect(classifyRelationshipChange(p, n)).toBe(want),
);

test("badge adds requests, unread conversations and mentions", () =>
  expect(
    computeBadgeCount({
      incomingRequests: 2,
      unreadConversations: 1,
      serverMentions: 3,
    }),
  ).toBe(6));

test("badge is zero when nothing is pending", () =>
  expect(
    computeBadgeCount({
      incomingRequests: 0,
      unreadConversations: 0,
      serverMentions: 0,
    }),
  ).toBe(0));
