import assert from "node:assert/strict";
import { test } from "node:test";

import {
  allowNavigation,
  decidePermission,
  flashAction,
  isSelectorSender,
  isTrustedSender,
  originOf,
  resolveStartTarget,
} from "./policy.ts";

const A = "https://dablo.kildall.ar";

test("originOf", () => {
  assert.equal(originOf("https://dablo.kildall.ar/app?x#y"), A);
  for (const u of [
    "file:///etc/passwd",
    "javascript:alert(1)",
    "",
    null,
    undefined,
    "nonsense",
  ]) {
    assert.equal(originOf(u), null);
  }
});

test("own page gets media, capture, notifications, clipboard", () => {
  for (const p of [
    "media",
    "display-capture",
    "notifications",
    "clipboard-read",
    "clipboard-sanitized-write",
    "mediaKeySystem",
    "speaker-selection",
  ]) {
    assert.equal(
      decidePermission({
        permission: p,
        topOrigin: A,
        requestingOrigin: A,
        activeOrigin: A,
      }),
      true,
    );
  }
});

test("embedded frame gets fullscreen and nothing else", () => {
  const q = {
    topOrigin: A,
    requestingOrigin: "https://www.youtube.com",
    activeOrigin: A,
  };
  assert.equal(decidePermission({ ...q, permission: "fullscreen" }), true);
  for (const p of [
    "media",
    "display-capture",
    "notifications",
    "clipboard-read",
  ]) {
    assert.equal(decidePermission({ ...q, permission: p }), false);
  }
});

test("unknown permissions, other top pages and the selector get nothing", () => {
  assert.equal(
    decidePermission({
      permission: "geolocation",
      topOrigin: A,
      requestingOrigin: A,
      activeOrigin: A,
    }),
    false,
  );
  assert.equal(
    decidePermission({
      permission: "media",
      topOrigin: "https://evil.example",
      requestingOrigin: "https://evil.example",
      activeOrigin: A,
    }),
    false,
  );
  assert.equal(
    decidePermission({
      permission: "media",
      topOrigin: null,
      requestingOrigin: null,
      activeOrigin: null,
    }),
    false,
  );
});

test("navigation stays on the active origin", () => {
  assert.equal(allowNavigation(A + "/login", A), true);
  for (const u of [
    "https://evil.example/",
    "file:///etc/passwd",
    "http://dablo.kildall.ar/",
    "javascript:1",
    "x",
  ]) {
    assert.equal(allowNavigation(u, A), false);
  }
  assert.equal(
    allowNavigation("file:///app/selector/index.html", null),
    false,
  );
});

test("trusted sender is the main frame on the active origin", () => {
  assert.equal(isTrustedSender(A + "/app", true, A), true);
  assert.equal(isTrustedSender(A + "/app", false, A), false);
  assert.equal(isTrustedSender("https://evil.example/", true, A), false);
  assert.equal(isTrustedSender(undefined, true, A), false);
  assert.equal(isTrustedSender(A, true, null), false);
});

test("selector sender", () => {
  const s = "file:///opt/app/.vite/build/selector/index.html";
  assert.equal(isSelectorSender(s + "?error=x", s), true);
  assert.equal(isSelectorSender(s + "#h", s), true);
  assert.equal(isSelectorSender("file:///etc/passwd", s), false);
  assert.equal(isSelectorSender(A, s), false);
  assert.equal(isSelectorSender(undefined, s), false);
});

test("flashAction", () => {
  assert.equal(flashAction(true, false), "start");
  assert.equal(flashAction(undefined, false), "start");
  assert.equal(flashAction(true, true), "none");
  assert.equal(flashAction(false, false), "stop");
  assert.equal(flashAction(false, true), "stop");
});

test("start target order", () => {
  const s = { id: "1" } as ServerEntry;
  const t = { id: "2" } as ServerEntry;
  assert.deepEqual(
    resolveStartTarget({ forced: "http://x", current: s, autoConnect: t }),
    { kind: "forced", url: "http://x" },
  );
  assert.deepEqual(
    resolveStartTarget({ forced: null, current: s, autoConnect: t }),
    { kind: "server", server: s, probe: false },
  );
  assert.deepEqual(
    resolveStartTarget({ forced: null, current: null, autoConnect: t }),
    { kind: "server", server: t, probe: true },
  );
  assert.deepEqual(
    resolveStartTarget({ forced: null, current: null, autoConnect: null }),
    { kind: "selector" },
  );
});
