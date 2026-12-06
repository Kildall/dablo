import assert from "node:assert/strict";
import { test } from "node:test";

import type { ServerManagerDeps } from "./serverManager.ts";
import {
  RETRY_BUDGET_MS,
  RETRY_DELAYS_MS,
  ServerManager,
  configUrls,
  probeWithRetry,
} from "./serverManager.ts";
import type { KeyValue } from "./serverStore.ts";
import { ServerStore } from "./serverStore.ts";

type Reply = { ok: boolean; body?: unknown } | Error | "hang" | "hang-body";

const GOOD = { revolt: "0.11.0", ws: "wss://x.example/ws", features: {} };

function memory(): KeyValue {
  const m = new Map<string, unknown>();
  return {
    get: (k) => m.get(k),
    set: (k, v) => {
      m.set(k, v);
    },
  };
}

function setup(
  replies: Record<string, Reply>,
  extra: Partial<ServerManagerDeps> = {},
) {
  const calls: string[] = [];
  const cleared: string[] = [];
  let n = 0;
  const store = new ServerStore(memory());
  const deps: ServerManagerDeps = {
    fetch: (url, init) => {
      calls.push(url);
      const r = replies[url];
      if (r === undefined) return Promise.reject(new Error("unreachable"));
      if (r instanceof Error) return Promise.reject(r);
      if (r === "hang") {
        return new Promise((_resolve, reject) => {
          init.signal.addEventListener("abort", () => {
            const e = new Error("aborted");
            e.name = "AbortError";
            reject(e);
          });
        });
      }
      if (r === "hang-body") {
        // headers arrive, the body never does
        return Promise.resolve({
          ok: true,
          json: () => new Promise(() => {}),
        });
      }
      return Promise.resolve({ ok: r.ok, json: async () => r.body });
    },
    clearServerData: async (id) => {
      cleared.push(id);
    },
    newId: () => `id-${++n}`,
    now: () => new Date("2026-02-03T04:05:06.000Z"),
    ...extra,
  };
  return { store, manager: new ServerManager(store, deps), calls, cleared };
}

const api = (base: string) => `${base}/api/`;
const D = "https://dablo.kildall.ar";

test("validateServer normalises and reads the response", async () => {
  const { manager, calls } = setup({
    [api(D)]: { ok: true, body: GOOD },
  });
  const v = await manager.validateServer(" dablo.kildall.ar/ ");
  assert.deepEqual(v, {
    baseUrl: D,
    appUrl: D,
    serverVersion: "0.11.0",
    label: "dablo.kildall.ar",
  });
  assert.deepEqual(calls, [api(D)]);
});

test("appUrl comes from data.app only when it is http(s)", async () => {
  const ok = setup({
    [api(D)]: { ok: true, body: { ...GOOD, app: "https://app.example" } },
  });
  assert.equal(
    (await ok.manager.validateServer(D)).appUrl,
    "https://app.example",
  );
  const bad = setup({
    [api(D)]: { ok: true, body: { ...GOOD, app: "javascript:alert(1)" } },
  });
  assert.equal((await bad.manager.validateServer(D)).appUrl, D);
  const none = setup({ [api(D)]: { ok: true, body: GOOD } });
  assert.equal((await none.manager.validateServer(D)).appUrl, D);
});

test("bad schemes and credentials are rejected without a request", async () => {
  for (const u of [
    "file:///etc/passwd",
    "javascript:alert(1)",
    "ftp://x",
    "https://user:pw@host",
  ]) {
    const { manager, calls } = setup({});
    await assert.rejects(manager.validateServer(u), /INVALID_URL/);
    assert.equal(calls.length, 0);
  }
});

test("a server with the same origin is a duplicate", async () => {
  const { manager } = setup({ [api(D)]: { ok: true, body: GOOD } });
  await manager.addServer(D);
  await assert.rejects(
    manager.validateServer("HTTPS://DABLO.kildall.ar/"),
    /DUPLICATE_URL/,
  );
});

test("falls back to the root when /api/ is not ok", async () => {
  const { manager, calls } = setup({
    [api(D)]: { ok: false },
    [D + "/"]: { ok: true, body: GOOD },
  });
  assert.equal((await manager.validateServer(D)).serverVersion, "0.11.0");
  assert.deepEqual(calls, [api(D), D + "/"]);
});

test("both probes failing is a network error", async () => {
  const { manager } = setup({});
  await assert.rejects(manager.validateServer(D), /NETWORK_ERROR/);
  const both = setup({ [api(D)]: { ok: false }, [D + "/"]: { ok: false } });
  await assert.rejects(both.manager.validateServer(D), /NETWORK_ERROR/);
});

test("aborts are timeouts", async () => {
  const abort = new Error("aborted");
  abort.name = "AbortError";
  const a = setup({ [api(D)]: abort });
  await assert.rejects(a.manager.validateServer(D), /TIMEOUT/);
  const b = setup({ [api(D)]: "hang" }, { timeoutMs: 20 });
  await assert.rejects(b.manager.validateServer(D), /TIMEOUT/);
});

test("malformed answers are invalid responses", async () => {
  for (const body of [
    { ws: GOOD.ws, features: {} },
    { ...GOOD, ws: "nope" },
    { ...GOOD, features: null },
  ]) {
    const { manager } = setup({ [api(D)]: { ok: true, body } });
    await assert.rejects(manager.validateServer(D), /INVALID_RESPONSE/);
  }
});

test("addServer stores a fresh entry", async () => {
  const { manager, store } = setup({ [api(D)]: { ok: true, body: GOOD } });
  const e = await manager.addServer(D);
  assert.deepEqual(e, {
    id: "id-1",
    label: "dablo.kildall.ar",
    baseUrl: D,
    appUrl: D,
    serverVersion: "0.11.0",
    addedAt: "2026-02-03T04:05:06.000Z",
    hasSession: false,
  });
  assert.deepEqual(store.getServers(), [e]);
  assert.deepEqual(manager.listServers(), [e]);
});

test("removeServer clears pointers and session data", async () => {
  const { manager, store, cleared } = setup({
    [api(D)]: { ok: true, body: GOOD },
  });
  const e = await manager.addServer(D);
  store.setLastServerId(e.id);
  store.setAutoConnectServerId(e.id);
  await manager.removeServer(e.id);
  assert.deepEqual(manager.listServers(), []);
  assert.equal(store.getLastServerId(), null);
  assert.equal(store.getAutoConnectServerId(), null);
  assert.deepEqual(cleared, [e.id]);
});

test("auto connect", async () => {
  const { manager, store } = setup({ [api(D)]: { ok: true, body: GOOD } });
  const e = await manager.addServer(D);
  assert.throws(() => manager.setAutoConnect("missing"), /SERVER_NOT_FOUND/);
  manager.setAutoConnect(e.id);
  assert.deepEqual(manager.getAutoConnectServer(), e);
  manager.setAutoConnect(null);
  assert.equal(manager.getAutoConnectServer(), null);
  store.setAutoConnectServerId("stale");
  assert.equal(manager.getAutoConnectServer(), null);
  assert.equal(store.getAutoConnectServerId(), null);
});

test("markConnected", async () => {
  const { manager, store } = setup({ [api(D)]: { ok: true, body: GOOD } });
  const e = await manager.addServer(D);
  const m = manager.markConnected(e.id);
  assert.equal(m.lastConnectedAt, "2026-02-03T04:05:06.000Z");
  assert.equal(store.getLastServerId(), e.id);
  assert.equal(
    store.getServers()[0].lastConnectedAt,
    "2026-02-03T04:05:06.000Z",
  );
  assert.throws(() => manager.markConnected("nope"), /SERVER_NOT_FOUND/);
});

test("isReachable", async () => {
  const server = {
    id: "1",
    baseUrl: D,
    appUrl: D,
    label: "x",
    serverVersion: "1",
    addedAt: "",
    hasSession: false,
  };
  const up = setup({ [api(D)]: { ok: true, body: GOOD } });
  assert.equal(await up.manager.isReachable(server), true);
  const down = setup({});
  assert.equal(await down.manager.isReachable(server), false);
  const bad = setup({ [api(D)]: { ok: false } });
  assert.equal(await bad.manager.isReachable(server), false);
  const slow = setup({ [api(D)]: "hang" });
  assert.equal(await slow.manager.isReachable(server, 20), false);
});

test("a body that never arrives is a timeout", async () => {
  const v = setup({ [api(D)]: "hang-body" }, { timeoutMs: 20 });
  await assert.rejects(v.manager.validateServer(D), /TIMEOUT/);
  const server = {
    id: "1",
    baseUrl: D,
    appUrl: D,
    label: "x",
    serverVersion: "1",
    addedAt: "",
    hasSession: false,
  };
  const r = setup({ [api(D)]: "hang-body" });
  assert.equal(await r.manager.isReachable(server, 20), false);
});

test("typed addresses are normalised from the parsed URL", async () => {
  const lower = setup({ [api(D)]: { ok: true, body: GOOD } });
  assert.equal(
    (await lower.manager.validateServer("HTTPS://DABLO.Kildall.AR/")).baseUrl,
    D,
  );
  const sub = setup({ ["https://h/sub/api/"]: { ok: true, body: GOOD } });
  assert.equal(
    (await sub.manager.validateServer("https://h/sub/")).baseUrl,
    "https://h/sub",
  );
  for (const u of ["https://h/?x", "https://h/#f"]) {
    const { manager, calls } = setup({});
    await assert.rejects(manager.validateServer(u), /INVALID_URL/);
    assert.equal(calls.length, 0);
  }
});

const entryAt = (baseUrl: string): ServerEntry => ({
  id: "1",
  baseUrl,
  appUrl: baseUrl,
  label: "x",
  serverVersion: "1",
  addedAt: "",
  hasSession: false,
});

test("configUrls: /api/ first, then the root", () => {
  assert.deepEqual(configUrls("https://h"), ["https://h/api/", "https://h/"]);
  assert.deepEqual(configUrls("https://h/sub"), [
    "https://h/sub/api/",
    "https://h/sub/",
  ]);
});

test("a server added by its API root is probed where it validated", async () => {
  const A = "https://api.example";
  // no /api/ under an API root: the configuration is at the root
  const replies: Record<string, Reply> = {
    [api(A)]: { ok: false },
    [`${A}/`]: { ok: true, body: GOOD },
  };
  const { manager, calls } = setup(replies);
  const added = await manager.addServer(A);
  assert.deepEqual([...calls], configUrls(A));
  calls.splice(0);
  assert.equal(await manager.isReachable(added), true);
  assert.deepEqual(calls, configUrls(A));

  // also when /api/ does not answer at all
  const refused = setup({ [`${A}/`]: { ok: true, body: GOOD } });
  assert.equal(await refused.manager.isReachable(entryAt(A)), true);
});

test("isReachable wants the server's configuration, not any answer", async () => {
  // the web app answers at the root while the API is down
  const html = setup({
    [api(D)]: { ok: false },
    [`${D}/`]: { ok: true, body: "<html>" },
  });
  assert.equal(await html.manager.isReachable(entryAt(D)), false);
  const down = setup({ [api(D)]: { ok: false }, [`${D}/`]: { ok: false } });
  assert.equal(await down.manager.isReachable(entryAt(D)), false);
  // a timeout under /api/ is not retried at the root (as when adding)
  const slow = setup({
    [api(D)]: "hang",
    [`${D}/`]: { ok: true, body: GOOD },
  });
  assert.equal(await slow.manager.isReachable(entryAt(D), 20), false);
  assert.deepEqual(slow.calls, [api(D)]);
});

test("the retry schedule is 1, 2, 4, 8, 15 s: 30 s in all", () => {
  assert.deepEqual([...RETRY_DELAYS_MS], [1000, 2000, 4000, 8000, 15_000]);
  assert.equal(
    RETRY_DELAYS_MS.reduce((a, b) => a + b, 0),
    RETRY_BUDGET_MS,
  );
});

/** Let pending promise callbacks run (setImmediate is not mocked). */
const settle = () => new Promise<void>((r) => setImmediate(r));

/** Run the clock forward in steps until the promise settles. */
async function runClock<T>(
  t: { mock: { timers: { tick(ms: number): void } } },
  promise: Promise<T>,
  stepMs = 500,
  maxMs = 120_000,
): Promise<T> {
  let done = false;
  const mark = () => {
    done = true;
  };
  void promise.then(mark, mark);
  for (let ms = 0; ms < maxMs && !done; ms += stepMs) {
    await settle();
    if (!done) t.mock.timers.tick(stepMs);
  }
  await settle();
  assert.equal(done, true, "still pending when the clock ran out");
  return promise;
}

test("probeWithRetry retries on the schedule, then gives up", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const start = Date.now();
  const at: number[] = [];
  let waiting = 0;
  const result = await runClock(
    t,
    probeWithRetry({
      attempt: async () => {
        at.push(Date.now() - start);
        return false;
      },
      onWaiting: () => waiting++,
    }),
  );
  assert.equal(result, "unreachable");
  // a first probe, then one after each wait
  assert.deepEqual(at, [0, 1000, 3000, 7000, 15_000, 30_000]);
  assert.equal(waiting, 1);
});

test("probeWithRetry stops at the first answer", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const start = Date.now();
  const at: number[] = [];
  let waiting = 0;
  const result = await runClock(
    t,
    probeWithRetry({
      attempt: async () => at.push(Date.now() - start) === 3,
      onWaiting: () => waiting++,
    }),
  );
  assert.equal(result, "reachable");
  assert.deepEqual(at, [0, 1000, 3000]);
  assert.equal(waiting, 1);

  // an answer at once: no wait, nothing shown
  let quiet = 0;
  const first = await probeWithRetry({
    attempt: async () => true,
    onWaiting: () => quiet++,
  });
  assert.equal(first, "reachable");
  assert.equal(quiet, 0);
});

test("probes that time out use the budget too", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const start = Date.now();
  const at: number[] = [];
  const timeouts: number[] = [];
  const result = await runClock(
    t,
    probeWithRetry({
      // a black hole: every probe takes its whole timeout
      attempt: (timeoutMs) => {
        at.push(Date.now() - start);
        timeouts.push(timeoutMs);
        return new Promise((r) => setTimeout(() => r(false), timeoutMs));
      },
    }),
  );
  assert.equal(result, "unreachable");
  // 5 s probes with waits of 1, 2 and 4 s; the 8 s wait is cut to the 3 s
  // left, and the last probe gets one second
  assert.deepEqual(at, [0, 6000, 13_000, 22_000, 30_000]);
  assert.deepEqual(timeouts, [5000, 5000, 5000, 5000, 1000]);
  assert.equal(Date.now() - start, 31_000);
});

test("probeWithRetry stops when cancelled", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  let attempts = 0;
  let cancelled = false;
  const during = await runClock(
    t,
    probeWithRetry({
      attempt: async () => {
        attempts++;
        return false;
      },
      // the user picks a server during the first wait
      onWaiting: () => setTimeout(() => (cancelled = true), 500),
      cancelled: () => cancelled,
    }),
  );
  assert.equal(during, "cancelled");
  assert.equal(attempts, 1);

  // cancelled while the probe ran: its answer is not used
  const after = await probeWithRetry({
    attempt: async () => true,
    cancelled: () => true,
  });
  assert.equal(after, "cancelled");
});
