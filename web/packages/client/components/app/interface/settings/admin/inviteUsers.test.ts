import { describe, expect, test, vi } from "vitest";

import type { RegistrationInvite } from "@stoat/lib/dablo/types";

import {
  collectUserIds,
  createUserResolver,
  isUserId,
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

/** A fetch whose calls stay pending until resolved by the test */
function deferredFetch() {
  const calls: { id: string; resolve: () => void; reject: () => void }[] = [];
  let active = 0;
  let maxActive = 0;
  const fetch = (id: string) =>
    new Promise<void>((resolve, reject) => {
      active++;
      maxActive = Math.max(maxActive, active);
      calls.push({
        id,
        resolve: () => {
          active--;
          resolve();
        },
        reject: () => {
          active--;
          reject(new Error("nope"));
        },
      });
    });
  return { fetch, calls, maxActive: () => maxActive };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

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

describe("createUserResolver", () => {
  test("cache hits make no request", async () => {
    const { fetch, calls } = deferredFetch();
    const r = createUserResolver({ isCached: (id) => id === A, fetch });
    r.request([A, B]);
    await flush();
    expect(calls.map((c) => c.id)).toEqual([B]);
  });

  test("concurrency never exceeds the limit and all ids are fetched", async () => {
    const d = deferredFetch();
    const r = createUserResolver({
      isCached: () => false,
      fetch: d.fetch,
      concurrency: 2,
    });
    const ids = Array.from({ length: 7 }, (_, i) => `${A.slice(0, 25)}${i}`);
    r.request(ids);
    await flush();
    expect(d.calls.length).toBe(2);
    while (d.calls.some((c) => c.id)) {
      const next = d.calls.shift();
      if (!next) break;
      next.resolve();
      await flush();
    }
    expect(d.maxActive()).toBe(2);
    expect(r.requested()).toEqual(ids);
  });

  test("duplicates, in flight or resolved, are fetched once", async () => {
    const { fetch, calls } = deferredFetch();
    const r = createUserResolver({ isCached: () => false, fetch });
    r.request([A, A, B]);
    r.request([A]);
    await flush();
    calls[0].resolve();
    await flush();
    r.request([A, B]);
    await flush();
    expect(calls.map((c) => c.id)).toEqual([A, B]);
  });

  test("a rejected fetch is reported once, not retried, and does not block the rest", async () => {
    const { fetch, calls } = deferredFetch();
    const onError = vi.fn();
    const r = createUserResolver({
      isCached: () => false,
      fetch,
      concurrency: 1,
      onError,
    });
    r.request([A, B]);
    await flush();
    calls[0].reject();
    await flush();
    expect(calls.map((c) => c.id)).toEqual([A, B]);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toBe(A);
    r.request([A]);
    await flush();
    expect(calls.length).toBe(2);
  });
});
