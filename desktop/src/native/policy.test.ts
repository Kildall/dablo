import assert from "node:assert/strict";
import { test } from "node:test";

import {
  PAGE_CONFIG_KEYS,
  RateLimit,
  allowIpc,
  allowNavigation,
  allowRedirect,
  decidePermission,
  externalUrl,
  flashAction,
  isTrustedSender,
  originOf,
  pageConfigUpdate,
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
  assert.equal(allowNavigation("file:///app/selector/index.html", null), false);
});

test("trusted sender is the main frame on the active origin", () => {
  assert.equal(isTrustedSender(A + "/app", true, A), true);
  assert.equal(isTrustedSender(A + "/app", false, A), false);
  assert.equal(isTrustedSender("https://evil.example/", true, A), false);
  assert.equal(isTrustedSender(undefined, true, A), false);
  assert.equal(isTrustedSender(A, true, null), false);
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

test("a main-frame redirect is a navigation to its target", () => {
  // a 302 from the server's own origin to another one
  assert.equal(allowRedirect("https://evil.example/", true, A), false);
  assert.equal(allowRedirect("file:///etc/passwd", true, A), false);
  assert.equal(allowRedirect(`${A}/login`, true, A), true);
  // http and https are different origins
  assert.equal(allowRedirect("http://dablo.kildall.ar/", true, A), false);
  // nothing redirects the selector
  assert.equal(allowRedirect(`${A}/`, true, null), false);
  // embeds in the page may redirect
  assert.equal(allowRedirect("https://cdn.example/x", false, A), true);
});

const SELECTOR_URL = "file:///opt/Stoat/resources/selector/index.html";
const fromChat = {
  inMainWindow: true,
  isMainFrame: true,
  frameUrl: `${A}/app`,
  activeOrigin: A,
  selectorShown: false,
};
const fromSelector = {
  inMainWindow: true,
  isMainFrame: true,
  frameUrl: SELECTOR_URL,
  activeOrigin: null,
  selectorShown: true,
};

test("chat channels answer only the active server's page", () => {
  const chat = { audience: "chat" as const };
  assert.equal(allowIpc({ ...chat, ...fromChat }), true);
  // another window, an embedded frame, a page of another origin
  assert.equal(allowIpc({ ...chat, ...fromChat, inMainWindow: false }), false);
  assert.equal(allowIpc({ ...chat, ...fromChat, isMainFrame: false }), false);
  for (const frameUrl of [
    "https://evil.example/",
    "http://dablo.kildall.ar/",
    SELECTOR_URL,
    "about:blank",
    "",
    null,
    undefined,
  ]) {
    assert.equal(allowIpc({ ...chat, ...fromChat, frameUrl }), false);
  }
  // the selector page has no business on them
  assert.equal(allowIpc({ ...chat, ...fromSelector }), false);
});

test("window controls also answer the selector page", () => {
  const win = { audience: "window" as const };
  assert.equal(allowIpc({ ...win, ...fromChat }), true);
  assert.equal(allowIpc({ ...win, ...fromSelector }), true);
  const selector = { ...win, ...fromSelector };
  assert.equal(allowIpc({ ...selector, inMainWindow: false }), false);
  assert.equal(allowIpc({ ...selector, isMainFrame: false }), false);
  // a web page is not the selector, and a local file is not the chat
  const evil = "https://evil.example/";
  assert.equal(allowIpc({ ...selector, frameUrl: evil }), false);
  const chat = { ...win, ...fromChat };
  assert.equal(allowIpc({ ...chat, frameUrl: evil }), false);
  assert.equal(allowIpc({ ...chat, frameUrl: SELECTOR_URL }), false);
});

test("a page may set exactly the settings its settings page offers", () => {
  const offered = [
    "customFrame",
    "discordRpc",
    "hardwareAcceleration",
    "minimiseToTray",
    "spellchecker",
    "startMinimisedToTray",
  ];
  assert.deepEqual([...PAGE_CONFIG_KEYS].sort(), offered);
  const one = { minimiseToTray: false };
  assert.deepEqual(pageConfigUpdate(one), one);
  const all = Object.fromEntries(PAGE_CONFIG_KEYS.map((k) => [k, true]));
  assert.deepEqual(pageConfigUpdate(all), all);
});

test("other keys and other value types are dropped", () => {
  const update = pageConfigUpdate({
    firstLaunch: true,
    windowState: { x: 1, y: 1, width: 1, height: 1, isMaximised: true },
    sync: "x",
    snapshot: {},
    constructor: true,
    spellchecker: "yes",
    discordRpc: 1,
    customFrame: null,
    hardwareAcceleration: false,
  });
  assert.deepEqual(update, { hardwareAcceleration: false });
  // inherited keys do not count
  const inherited: unknown = Object.create({ spellchecker: false });
  assert.deepEqual(pageConfigUpdate(inherited), {});
  for (const junk of [null, undefined, "x", 1, true, [], [{ discordRpc: 1 }]]) {
    assert.deepEqual(pageConfigUpdate(junk), {});
  }
});

test("window.open reaches the system only for web and mail links", () => {
  for (const u of [
    "https://example.com/a?b#c",
    "http://example.com/",
    "HTTPS://EXAMPLE.COM/",
    "mailto:someone@example.com",
  ]) {
    assert.equal(externalUrl(u), u);
  }
  for (const u of [
    "file:///etc/passwd",
    "javascript:alert(1)",
    "ms-msdt:/id",
    "smb://host/share",
    "stoat://x",
    "about:blank",
    "httpx://example.com",
    "http:",
    "",
    "nonsense",
    null,
    undefined,
    7,
  ]) {
    assert.equal(externalUrl(u), null);
  }
});

test("RateLimit allows 5 per 10 s, then recovers", () => {
  const limit = new RateLimit(5, 10_000);
  const t0 = 1_000_000;
  for (let i = 0; i < 5; i++) assert.equal(limit.take(t0 + i), true);
  assert.equal(limit.take(t0 + 5), false);
  assert.equal(limit.take(t0 + 9999), false);
  // refused takes do not extend the wait: the first one has now expired
  assert.equal(limit.take(t0 + 10_000), true);
  assert.equal(limit.take(t0 + 10_000), false);
  // all of the first burst has expired
  for (let i = 0; i < 4; i++) assert.equal(limit.take(t0 + 10_004), true);
  assert.equal(limit.take(t0 + 10_004), false);
});
