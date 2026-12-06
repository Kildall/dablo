import assert from "node:assert/strict";
import { test } from "node:test";

import type { KeyValue } from "./serverStore.ts";
import {
  partitionFor,
  SERVER_STORE_DEFAULTS,
  SERVER_STORE_NAME,
  ServerStore,
} from "./serverStore.ts";

function memory(initial: Record<string, unknown> = {}): KeyValue {
  const m = new Map<string, unknown>(Object.entries(initial));
  return {
    get: (k) => m.get(k),
    set: (k, v) => {
      m.set(k, v);
    },
  };
}

function entry(id: string, extra: Partial<ServerEntry> = {}): ServerEntry {
  return {
    id,
    label: "dablo.kildall.ar",
    baseUrl: "https://dablo.kildall.ar",
    appUrl: "https://dablo.kildall.ar",
    serverVersion: "0.11.0",
    addedAt: "2026-01-01T00:00:00.000Z",
    hasSession: false,
    ...extra,
  };
}

test("names and defaults", () => {
  assert.equal(SERVER_STORE_NAME, "servers");
  assert.equal(partitionFor("abc"), "persist:server-abc");
  assert.deepEqual(SERVER_STORE_DEFAULTS.servers, []);
  assert.equal(SERVER_STORE_DEFAULTS.lastServerId, null);
  assert.equal(SERVER_STORE_DEFAULTS.autoConnectServerId, null);
});

test("add, update and remove round trip", () => {
  const store = new ServerStore(memory());
  assert.deepEqual(store.getServers(), []);
  store.addServer(entry("a"));
  store.addServer(entry("b"));
  assert.deepEqual(
    store.getServers().map((s) => s.id),
    ["a", "b"],
  );
  store.updateServer("a", { hasSession: true, label: "x" });
  assert.equal(store.getServers()[0].hasSession, true);
  assert.equal(store.getServers()[0].label, "x");
  assert.equal(store.getServers()[1].label, "dablo.kildall.ar");
  store.removeServer("a");
  assert.deepEqual(
    store.getServers().map((s) => s.id),
    ["b"],
  );
});

test("a 1.1.13 store reads back unchanged", () => {
  const e = entry("0b9f0c1e-1111-4222-8333-444455556666");
  const store = new ServerStore(
    memory({ servers: [e], lastServerId: e.id, autoConnectServerId: e.id }),
  );
  assert.deepEqual(store.getServers(), [e]);
  assert.equal(store.getLastServerId(), e.id);
  assert.equal(store.getAutoConnectServerId(), e.id);
});

test("garbage is tolerated", () => {
  const junk = new ServerStore(memory({ servers: "garbage" }));
  assert.deepEqual(junk.getServers(), []);
  const good = entry("good");
  const store = new ServerStore(
    memory({
      servers: [
        {},
        { id: 5 },
        { id: "x", baseUrl: "https://a", appUrl: "file:///x" },
        { id: "y", baseUrl: "nonsense", appUrl: "https://a" },
        good,
      ],
    }),
  );
  assert.deepEqual(store.getServers(), [good]);
});

test("id getters and setters", () => {
  const store = new ServerStore(
    memory({ lastServerId: 7, autoConnectServerId: {} }),
  );
  assert.equal(store.getLastServerId(), null);
  assert.equal(store.getAutoConnectServerId(), null);
  store.setLastServerId("a");
  store.setAutoConnectServerId("b");
  assert.equal(store.getLastServerId(), "a");
  assert.equal(store.getAutoConnectServerId(), "b");
  store.setLastServerId(null);
  assert.equal(store.getLastServerId(), null);
});

test("switch hint", () => {
  const store = new ServerStore(memory());
  assert.equal(store.getSwitchHintShown(), false);
  store.setSwitchHintShown();
  assert.equal(store.getSwitchHintShown(), true);
});
