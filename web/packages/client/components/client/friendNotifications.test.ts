import type { RelationshipStatus } from "stoat-api";
import { describe, expect, test, vi } from "vitest";

import {
  classifyRelationshipChange,
  computeBadgeCount,
  createFriendToasts,
  shouldAlertDesktop,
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

describe("createFriendToasts", () => {
  type TestUser = { id: string; relationship: RelationshipStatus };

  function setup() {
    let next = 0;
    const opened: { id: string; kind: string; user: string }[] = [];
    const closed: string[] = [];
    const toasts = createFriendToasts<TestUser>({
      open: (kind, user) => {
        const id = `toast-${++next}`;
        opened.push({ id, kind, user: user.id });
        return id;
      },
      close: (id) => closed.push(id),
    });

    /** move a user to a new relationship the way the client does */
    function move(user: TestUser, to: RelationshipStatus) {
      const previous = user.relationship;
      user.relationship = to;
      return toasts.change(user, previous, to);
    }

    return { toasts, opened, closed, move };
  }

  const stranger = (id = "U1"): TestUser => ({ id, relationship: "None" });

  test("an incoming request opens one toast", () => {
    const { opened, closed, move } = setup();
    expect(move(stranger(), "Incoming")).toBe("incoming");
    expect(opened).toEqual([{ id: "toast-1", kind: "incoming", user: "U1" }]);
    expect(closed).toEqual([]);
  });

  test("the sender cancelling dismisses the toast", () => {
    const { closed, move } = setup();
    const user = stranger();
    move(user, "Incoming");
    expect(move(user, "None")).toBeUndefined();
    expect(closed).toEqual(["toast-1"]);
  });

  test("accepting elsewhere dismisses the toast", () => {
    const { opened, closed, move } = setup();
    const user = stranger();
    move(user, "Incoming");
    expect(move(user, "Friend")).toBeUndefined();
    expect(closed).toEqual(["toast-1"]);
    expect(opened).toHaveLength(1);
  });

  test("blocking dismisses the toast", () => {
    const { closed, move } = setup();
    const user = stranger();
    move(user, "Incoming");
    move(user, "Blocked");
    expect(closed).toEqual(["toast-1"]);
  });

  test("a change for another user leaves the toast alone", () => {
    const { closed, move } = setup();
    move(stranger("U1"), "Incoming");
    move(stranger("U2"), "Outgoing");
    expect(closed).toEqual([]);
  });

  test("Accept and Reject run while the request is pending", () => {
    const { toasts, closed, move } = setup();
    const user = stranger();
    move(user, "Incoming");
    const accept = vi.fn();
    const reject = vi.fn();
    toasts.guard("incoming", user, accept)();
    toasts.guard("incoming", user, reject)();
    expect(accept).toHaveBeenCalledTimes(1);
    expect(reject).toHaveBeenCalledTimes(1);
    expect(closed).toEqual([]);
  });

  test.each(["None", "Friend", "Outgoing", "Blocked"] as const)(
    "stale Accept and Reject do nothing when the user is %s",
    (relationship) => {
      const { toasts, closed, move } = setup();
      const user = stranger();
      move(user, "Incoming");
      const accept = toasts.guard("incoming", user, () => {
        throw new Error("accept ran on a stale toast");
      });
      const reject = toasts.guard("incoming", user, () => {
        throw new Error("reject ran on a stale toast");
      });

      // the relationship moved on without the toast hearing about it
      user.relationship = relationship;
      accept();
      reject();
      expect(closed).toEqual(["toast-1"]);
    },
  );

  test("a re-sent request replaces the old toast", () => {
    const { opened, closed, move } = setup();
    const user = stranger();
    move(user, "Incoming");
    move(user, "None");
    move(user, "Incoming");
    expect(closed).toEqual(["toast-1"]);
    expect(opened.map((o) => o.id)).toEqual(["toast-1", "toast-2"]);
  });

  test("an accepted toast closes when the friendship ends", () => {
    const { opened, closed, move } = setup();
    const user: TestUser = { id: "U1", relationship: "Outgoing" };
    expect(move(user, "Friend")).toBe("accepted");
    expect(opened[0].kind).toBe("accepted");
    move(user, "None");
    expect(closed).toEqual(["toast-1"]);
  });

  test("a toast that closed by itself is not closed again", () => {
    const { toasts, closed, move } = setup();
    const user = stranger();
    move(user, "Incoming");
    toasts.closed("U1", "toast-1");
    move(user, "None");
    toasts.dispose();
    expect(closed).toEqual([]);
  });

  test("a late close of a replaced toast keeps the new one tracked", () => {
    const { toasts, closed, move } = setup();
    const user = stranger();
    move(user, "Incoming");
    move(user, "None");
    move(user, "Incoming");
    toasts.closed("U1", "toast-1");
    toasts.dispose();
    expect(closed).toEqual(["toast-1", "toast-2"]);
  });

  test("dispose dismisses every open toast", () => {
    const { toasts, closed, move } = setup();
    move(stranger("U1"), "Incoming");
    move(stranger("U2"), "Incoming");
    move({ id: "U3", relationship: "Outgoing" }, "Friend");
    toasts.dispose();
    expect(closed).toEqual(["toast-1", "toast-2", "toast-3"]);
    toasts.dispose();
    expect(closed).toHaveLength(3);
  });
});

describe("shouldAlertDesktop", () => {
  const background = { focused: false, notificationsState: "allowed" };

  test.each([undefined, null, "Online", "Idle", "Invisible"])(
    "alerts in the background with presence %s",
    (presence) =>
      expect(shouldAlertDesktop({ ...background, presence })).toBe(true),
  );

  test.each(["Busy", "Focus"])("stays quiet while %s", (presence) =>
    expect(shouldAlertDesktop({ ...background, presence })).toBe(false),
  );

  test("stays quiet while the window has focus", () =>
    expect(shouldAlertDesktop({ ...background, focused: true })).toBe(false));

  test.each(["default", "denied", "unsupported"])(
    "stays quiet when desktop notifications are %s",
    (notificationsState) =>
      expect(shouldAlertDesktop({ focused: false, notificationsState })).toBe(
        false,
      ),
  );
});
