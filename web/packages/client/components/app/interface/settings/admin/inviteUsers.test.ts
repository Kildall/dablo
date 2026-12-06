import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { RegistrationInvite } from "@stoat/lib/dablo/types";

import {
  collectUserIds,
  createUserResolver,
  isUserId,
  parseRetryAfter,
  userLabel,
} from "./inviteUsers";

const A = "01ARZ3NDEKTSV4RRFFQ69G5FAA";
const B = "01ARZ3NDEKTSV4RRFFQ69G5FAB";
const C = "01ARZ3NDEKTSV4RRFFQ69G5FAC";

const invite = (
  created_by: string,
  claims: string[] = [],
): RegistrationInvite => ({
  code: "code",
  created_by,
  created_at: "2026-12-01T00:00:00Z",
  times_used: claims.length,
  claims: claims.map((user_id) => ({
    user_id,
    claimed_at: "2026-12-02T00:00:00Z",
  })),
  revoked: false,
});

describe("isUserId", () => {
  test("ULIDs are user ids, other words are not", () => {
    expect(isUserId(A)).toBe(true);
    expect(isUserId("CLI")).toBe(false);
    expect(isUserId("")).toBe(false);
    expect(isUserId(A + "0")).toBe(false);
  });
});

describe("collectUserIds", () => {
  test("distinct creators and claimants, skipping non-user creators", () => {
    expect(
      collectUserIds([
        invite(A, [B, C]),
        invite("CLI", [B]),
        invite(B),
        invite(A),
      ]),
    ).toEqual([A, B, C]);
  });
});

describe("userLabel", () => {
  test("non-user ids show as text, unresolved ids show the id", () => {
    const name = (id: string) => (id === A ? "Alice" : undefined);
    expect(userLabel("CLI", name)).toBe("CLI");
    expect(userLabel(A, name)).toBe("Alice");
    expect(userLabel(B, name)).toBe(B);
  });
});

describe("parseRetryAfter", () => {
  test("reads retry_after from the JSON body the API client throws", () => {
    expect(parseRetryAfter('{"retry_after":2500}')).toBe(2500);
    expect(parseRetryAfter({ retry_after: 2500 })).toBe(2500);
  });
  test("clamps to a sane range", () => {
    expect(parseRetryAfter('{"retry_after":0}')).toBe(250);
    expect(parseRetryAfter('{"retry_after":999999}')).toBe(15000);
  });
  test("other errors are not rate limits", () => {
    expect(parseRetryAfter('{"type":"NotFound"}')).toBeUndefined();
    expect(parseRetryAfter("boom")).toBeUndefined();
    expect(parseRetryAfter(new Error("x"))).toBeUndefined();
    expect(parseRetryAfter(undefined)).toBeUndefined();
  });
  test("a bare 429 status falls back to the default", () => {
    expect(parseRetryAfter({ status: 429 })).toBe(5000);
  });
});

describe("createUserResolver", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** Fetch that records calls and resolves, or rejects with `fail(id, n)` */
  function setup(
    options: Partial<Parameters<typeof createUserResolver>[0]> = {},
    fail: (id: string, attempt: number) => unknown = () => undefined,
  ) {
    const calls: string[] = [];
    const attempts = new Map<string, number>();
    let active = 0;
    let maxActive = 0;
    const onError = vi.fn();
    const resolver = createUserResolver({
      isCached: () => false,
      fetch: async (id) => {
        calls.push(id);
        const n = (attempts.get(id) ?? 0) + 1;
        attempts.set(id, n);
        active++;
        maxActive = Math.max(maxActive, active);
        try {
          await Promise.resolve();
          const err = fail(id, n);
          if (err !== undefined) throw err;
        } finally {
          active--;
        }
      },
      onError,
      ...options,
    });
    return { resolver, calls, onError, maxActive: () => maxActive };
  }
  const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  test("cache hits make no request", async () => {
    const { resolver, calls } = setup({ isCached: (id) => id === "a" });
    resolver.request(["a", "b"]);
    await tick(0);
    expect(calls).toEqual(["b"]);
  });

  test("requests are paced: at most N per window, one at a time", async () => {
    const { resolver, calls, maxActive } = setup({
      maxPerWindow: 3,
      windowMs: 1000,
    });
    resolver.request(["1", "2", "3", "4", "5", "6", "7"]);
    await tick(0);
    expect(calls.length).toBe(3);
    await tick(999);
    expect(calls.length).toBe(3);
    await tick(1);
    expect(calls.length).toBe(6);
    await tick(1000);
    expect(calls.length).toBe(7);
    expect(maxActive()).toBe(1);
  });

  test("duplicates, in flight or resolved, are fetched once", async () => {
    const { resolver, calls } = setup();
    resolver.request(["a", "a", "b"]);
    resolver.request(["a"]);
    await tick(0);
    resolver.request(["a", "b"]);
    await tick(5000);
    expect(calls).toEqual(["a", "b"]);
  });

  test("a 429 waits retry_after, retries the same id and resolves", async () => {
    const { resolver, calls, onError } = setup({}, (id, n) =>
      id === "a" && n === 1 ? '{"retry_after":2000}' : undefined,
    );
    resolver.request(["a", "b"]);
    await tick(0);
    expect(calls).toEqual(["a"]);
    await tick(1999);
    expect(calls).toEqual(["a"]);
    await tick(1);
    // the retry resolves, then the next id follows
    expect(calls).toEqual(["a", "a", "b"]);
    expect(onError).not.toHaveBeenCalled();
  });

  test("exhausted retries report once and do not block the rest", async () => {
    const { resolver, calls, onError } = setup({ maxRetries: 2 }, (id) =>
      id === "a" ? '{"retry_after":500}' : undefined,
    );
    resolver.request(["a", "b"]);
    await tick(5000);
    expect(calls).toEqual(["a", "a", "a", "b"]);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toBe("a");
    resolver.request(["a"]);
    await tick(5000);
    expect(calls.length).toBe(4);
  });

  test("a non-429 failure is not retried and does not block the rest", async () => {
    const { resolver, calls, onError } = setup({}, (id) =>
      id === "a" ? '{"type":"NotFound"}' : undefined,
    );
    resolver.request(["a", "b"]);
    await tick(5000);
    expect(calls).toEqual(["a", "b"]);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  test("ids added later jump ahead of the backlog, in their own order", async () => {
    const { resolver, calls } = setup({ maxPerWindow: 1, windowMs: 1000 });
    resolver.request(["a", "b", "c", "d"]);
    await tick(0);
    resolver.request(["x", "y", "b"]);
    await tick(10000);
    expect(calls).toEqual(["a", "x", "y", "b", "c", "d"]);
  });

  test("dispose stops further requests", async () => {
    const { resolver, calls } = setup({ maxPerWindow: 1, windowMs: 1000 });
    resolver.request(["a", "b", "c"]);
    await tick(0);
    resolver.dispose();
    await tick(10000);
    resolver.request(["z"]);
    await tick(10000);
    expect(calls).toEqual(["a"]);
  });
});
