import { writeFile } from "node:fs/promises";

import type { Locator, Page, TestInfo } from "@playwright/test";

import { cameraTileOf } from "../lib/callui";
import { cutNetwork, expect, refuseNetwork, restoreNetwork, test } from "../lib/peer";
import {
  expectAudibleByReport,
  expectMediaFlowingByReport,
  expectNotAudibleByReport,
  rtcSummary,
} from "../lib/rtc";
import { callStatus } from "../lib/session";

/**
 * Network-cut reconnects with upstream's 10 s voice token (plan 3, Task 16).
 *
 * Setup is the `peerInCall` fixture (lib/peer.ts): A in the local browser, B in
 * the browser on the peer host, whose network to the stack is cut for real.
 *
 * Scenario 2 is the plan's decision gate: if it fails while scenario 1 passes,
 * reconnects fail with the 10 s token. Every test therefore records evidence and
 * attaches it as `call-diagnostics` (also on success): B's call status
 * transitions with timestamps and peer-connection counts (an in-page observer on
 * the call card, so a transition between two polls is not missed), console
 * messages, page errors, failed requests, WebSocket opens and closes (LiveKit's
 * signal is `/rtc`) and `join_call` requests (each one is an app-level rebuilt
 * room fetching a fresh token: rtc/state.tsx #open). URLs are logged without
 * their query and token-like strings are redacted.
 *
 * Scenario 4 forces the app-level rebuilt room that the first three never
 * reach (LiveKit's own resume or rejoin wins those). A silent cut does not do
 * it: with every packet dropped the SDK was still retrying after 5 minutes
 * (Pi run 2026-12-06), each of its attempts waiting for a timeout. So B's
 * network refuses instead (lib/peer.ts refuseNetwork): the SDK's attempts
 * fail at once and it gives up after its retries. The outage lasts until the
 * app starts its own attempt, seen as the app's latency probe (a GET of the
 * LiveKit node's https URL, rtc/state.tsx #open), and the rebuild is proved
 * by B's `join_call` request after it.
 *
 * Energy and packet checks are the report-by-report variants from lib/rtc.ts:
 * across a reconnect, reports of closed connections and removed tracks vanish,
 * which would make the page-wide sums of expectAudible/expectNotAudible fall.
 *
 * Selectors (web/packages/client/components/...):
 * - call status text: callStatus (lib/session.ts), "#floating" scoped. The call
 *   card is portalled into #floating in every layout, including the split pane
 *   of Task 12, where it is only positioned over the pane
 *   (ui/components/features/voice/callCard/VoiceCallCard.tsx). Texts from
 *   VoiceCallCardStatus.tsx: Connected, Connecting, Reconnecting, Disconnected.
 * - mic and deafen buttons: aria-label from the tooltip (floating.ts sets
 *   ariaLabel reactively): "Mute"/"Unmute", "Deafen"/"Undeafen"
 *   (callCard/VoiceCallCardActions.tsx). Matched exactly: a substring match of
 *   "Mute" would also hit "Unmute".
 * - participant tiles: class "vc_tile" (callCard/ParticipantTile.tsx), one per
 *   participant (camera placeholder) plus one per screen share; the overlay
 *   shows the username (user().username).
 */

test.skip(({ browserName }) => browserName !== "chromium", "B runs on the peer's Chromium; Chromium only");

const STATUS_WORDS = ["Connected", "Connecting", "Reconnecting", "Disconnected"];

type StatusEntry = { t: number; status: string; pcs: number; open: number };

type Diagnostics = {
  /** Record an event; returns ms since the test body started. */
  mark(what: string): number;
  /** B's (or A's) recorded status transitions. */
  statuses(page: Page): Promise<StatusEntry[]>;
  /** Status timelines of both clients, for error messages. */
  timelines(): Promise<string>;
  /** join_call requests made by a client since the test body started (ms). */
  joinCalls(label: string): number[];
  /** App latency probes (one per attempt to build a room) by a client since the test body started (ms). */
  probes(label: string): number[];
  /** Attach everything to the test and print the timelines. */
  attach(testInfo: TestInfo): Promise<void>;
};

function stripQuery(url: string): string {
  return url.split("?")[0];
}

/** Keep tokens out of logs and attachments. */
function redact(text: string): string {
  return text
    .replace(/(access_token|token|join_request)=[^&\s"']+/gi, "$1=<redacted>")
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, "<jwt>");
}

/** A value, or `fallback` when it takes longer than `ms` (a wedged page must not hang teardown). */
function within<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise.catch(() => fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

/**
 * In-page recorder of the call status text and of the RTCPeerConnections
 * (lib/rtc.ts records them on window.__pcs): an entry whenever the status, the
 * number of connections or the number of open ones changes. Self-contained,
 * because Playwright serialises it into the page.
 */
function installStatusRecorder(arg: { t0: number; words: string[] }): void {
  const w = window as unknown as {
    __e2eStatus?: { t: number; status: string; pcs: number; open: number }[];
    __pcs?: RTCPeerConnection[];
  };
  if (w.__e2eStatus) return;
  const log: { t: number; status: string; pcs: number; open: number }[] = [];
  w.__e2eStatus = log;
  const read = (): string => {
    const root = document.getElementById("floating");
    if (!root) return "no #floating";
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = (node.textContent ?? "").trim();
      if (arg.words.includes(text)) return text;
    }
    return "none";
  };
  const record = () => {
    const status = read();
    const all = w.__pcs ?? [];
    const pcs = all.length;
    const open = all.filter((pc) => pc.connectionState !== "closed").length;
    const last = log[log.length - 1];
    if (!last || last.status !== status || last.pcs !== pcs || last.open !== open) {
      log.push({ t: Date.now() - arg.t0, status, pcs, open });
    }
  };
  record();
  const root = document.getElementById("floating");
  if (root) new MutationObserver(record).observe(root, { subtree: true, childList: true, characterData: true });
  setInterval(record, 250);
}

function formatTimeline(label: string, entries: StatusEntry[]): string {
  if (entries.length === 0) return `${label}: (no status recorded)`;
  return [
    `${label} status timeline (s since test start; RTCPeerConnections created/open):`,
    ...entries.map((e) => `  +${(e.t / 1000).toFixed(1)}s ${e.status} pcs=${e.pcs}/${e.open}`),
  ].join("\n");
}

/** Start recording evidence on the clients (labels "A", "B"). */
async function watchCall(clients: Record<string, Page>): Promise<Diagnostics> {
  const t0 = Date.now();
  const events: string[] = [];
  const joins: Record<string, number[]> = {};
  const probes: Record<string, number[]> = {};
  const log = (label: string, text: string) => {
    if (events.length >= 3000) return;
    events.push(`+${((Date.now() - t0) / 1000).toFixed(1)}s ${label} ${redact(text).slice(0, 800)}`);
  };

  for (const [label, page] of Object.entries(clients)) {
    joins[label] = [];
    probes[label] = [];
    page.on("console", (message) => log(label, `console.${message.type()}: ${message.text()}`));
    page.on("pageerror", (error) => log(label, `pageerror: ${error.message}`));
    page.on("requestfailed", (request) =>
      log(label, `requestfailed ${request.method()} ${stripQuery(request.url())}: ${request.failure()?.errorText ?? "?"}`),
    );
    page.on("request", (request) => {
      if (stripQuery(request.url()).endsWith("/join_call")) {
        joins[label].push(Date.now() - t0);
        log(label, "join_call request");
      }
      // rtc/state.tsx #open fetches the node's public_url as https before
      // every room it builds; the SDK's own requests go below /livekit/rtc.
      if (request.method() === "GET" && stripQuery(request.url()).replace(/\/$/, "").endsWith("/livekit")) {
        probes[label].push(Date.now() - t0);
        log(label, "latency probe request (the app builds a room)");
      }
    });
    // Only the status: the body carries the LiveKit token.
    page.on("response", (response) => {
      if (stripQuery(response.url()).endsWith("/join_call")) log(label, `join_call -> ${response.status()}`);
    });
    page.on("websocket", (ws) => {
      const url = stripQuery(ws.url());
      log(label, `websocket open ${url}`);
      ws.on("close", () => log(label, `websocket close ${url}`));
      ws.on("socketerror", (error) => log(label, `websocket error ${url}: ${error}`));
    });
    await page.evaluate(installStatusRecorder, { t0, words: STATUS_WORDS });
  }

  const statuses = async (page: Page): Promise<StatusEntry[]> =>
    within(
      page.evaluate(
        () => (window as unknown as { __e2eStatus?: StatusEntry[] }).__e2eStatus ?? [],
      ) as Promise<StatusEntry[]>,
      10_000,
      [],
    );

  const timelines = async (): Promise<string> => {
    const parts: string[] = [];
    for (const [label, page] of Object.entries(clients)) parts.push(formatTimeline(label, await statuses(page)));
    return parts.join("\n");
  };

  return {
    mark(what) {
      const t = Date.now() - t0;
      events.push(`+${(t / 1000).toFixed(1)}s TEST ${what}`);
      console.log(`[reconnect] +${(t / 1000).toFixed(1)}s ${what}`);
      return t;
    },
    statuses,
    timelines,
    joinCalls: (label) => [...(joins[label] ?? [])],
    probes: (label) => [...(probes[label] ?? [])],
    async attach(testInfo) {
      const lines = await timelines();
      console.log(lines);
      const rtc: string[] = [];
      for (const [label, page] of Object.entries(clients)) {
        rtc.push(`${label} RTC: ${await within(rtcSummary(page), 10_000, "(unavailable)")}`);
      }
      for (const [label, list] of Object.entries(joins)) {
        const at = list.map((t) => `+${(t / 1000).toFixed(1)}s`).join(", ") || "none";
        testInfo.annotations.push({ type: `join_call ${label}`, description: at });
      }
      for (const [label, list] of Object.entries(probes)) {
        const at = list.map((t) => `+${(t / 1000).toFixed(1)}s`).join(", ") || "none";
        testInfo.annotations.push({ type: `latency probe ${label}`, description: at });
      }
      const body = [lines, "", ...rtc, "", "Events:", ...events].join("\n");
      // As a file, so that it is also copied back with test-results/.
      const path = testInfo.outputPath("call-diagnostics.txt");
      await writeFile(path, body);
      await testInfo.attach("call-diagnostics", { path, contentType: "text/plain" });
    },
  };
}

/** A call-card button by its exact accessible name (tooltip text). */
function callButton(
  page: Page,
  name: "Mute" | "Unmute" | "Deafen" | "Undeafen" | "Start camera" | "Stop camera",
): Locator {
  return page.locator("#floating").getByRole("button", { name, exact: true });
}

/** Participant tiles of the call card. */
function tiles(page: Page): Locator {
  return page.locator("#floating .vc_tile");
}

/** callStatus(page, text) is attached within `timeout`, else fail with the timelines. */
async function expectStatus(
  page: Page,
  text: "Connected" | "Reconnecting",
  timeout: number,
  diag: Diagnostics,
): Promise<void> {
  try {
    await expect(callStatus(page, text)).toBeAttached({ timeout });
  } catch (error) {
    throw new Error(
      `call status "${text}" not shown within ${timeout} ms\n${await diag.timelines()}\n` +
        `RTC: ${await within(rtcSummary(page), 10_000, "(unavailable)")}`,
      { cause: error },
    );
  }
}

/**
 * Cut B's network, wait until B's call card reads "Reconnecting" (at most
 * 20 s), keep the cut for at least `minCutMs` in all, then restore.
 * LiveKit may need longer than `minCutMs` to notice a silent cut (signal ping
 * timeout), so the cut lasts until it has: restoring earlier could let the
 * call carry on without any reconnect, and the test would prove nothing.
 */
async function cutUntilReconnecting(diag: Diagnostics, b: Page, minCutMs: number): Promise<void> {
  await cutNetwork();
  const cutAt = Date.now();
  diag.mark("network cut");
  await expectStatus(b, "Reconnecting", 20_000, diag);
  diag.mark(`B shows Reconnecting, ${Date.now() - cutAt} ms after the cut`);
  const left = minCutMs - (Date.now() - cutAt);
  if (left > 0) await b.waitForTimeout(left);
  await restoreNetwork();
  diag.mark(`network restored after ${Date.now() - cutAt} ms`);
}

test("a muted client returns to the call after a short network cut, still muted", async ({
  peerInCall: { a, b },
}, testInfo) => {
  test.setTimeout(300_000);
  const diag = await watchCall({ A: a, B: b });
  try {
    await callButton(b, "Mute").click();
    await expect(callButton(b, "Unmute")).toBeVisible();
    // Let audio already in flight drain before measuring silence.
    await b.waitForTimeout(1_000);
    await expectNotAudibleByReport(a);

    await cutUntilReconnecting(diag, b, 8_000);
    await expectStatus(b, "Connected", 60_000, diag);
    diag.mark("B shows Connected");

    // A to B works again.
    await expectMediaFlowingByReport(b, "audio");
    await expectAudibleByReport(b);
    // B is still silent.
    await expectNotAudibleByReport(a);
    await expect(callButton(b, "Unmute"), "B's mic button after reconnecting").toBeVisible();
  } finally {
    await diag.attach(testInfo);
  }
});

test("a client returns after a cut longer than the voice token lifetime", async ({
  peerInCall: { a, b, cb },
}, testInfo) => {
  test.setTimeout(300_000);
  const diag = await watchCall({ A: a, B: b });
  try {
    await expect(callButton(b, "Mute"), "B starts unmuted").toBeVisible();

    // 45 s: more than four 10 s token lifetimes, long enough for the SDK's own
    // resume to give up.
    await cutNetwork();
    const cutAt = diag.mark("network cut (45 s)");
    await b.waitForTimeout(45_000);
    await restoreNetwork();
    const restoredAt = diag.mark("network restored");

    // The cut must have been noticed, or nothing was tested.
    const during = (await diag.statuses(b)).filter((e) => e.t >= cutAt && e.t <= restoredAt);
    expect(
      during.some((e) => e.status === "Reconnecting" || e.status === "Disconnected"),
      `B's call status should leave Connected during the cut\n${await diag.timelines()}`,
    ).toBe(true);

    await expectStatus(b, "Connected", 90_000, diag);
    diag.mark("B shows Connected");

    await expectMediaFlowingByReport(a, "audio");
    await expectMediaFlowingByReport(b, "audio");
    await expectAudibleByReport(a);
    await expectAudibleByReport(b);

    // No ghost: A lists B exactly once.
    await expect(tiles(a).filter({ hasText: cb.username }), "tiles with B's username on A").toHaveCount(1, {
      timeout: 30_000,
    });
    await expect(tiles(a), "A's call shows A and B").toHaveCount(2);
    await expect(tiles(b), "B's call shows A and B").toHaveCount(2);
    await expect(callStatus(b, "Disconnected")).toHaveCount(0);
    await expect(callStatus(a, "Connected")).toBeAttached();
  } finally {
    await diag.attach(testInfo);
  }
});

test("a deafened client stays deafened and silent after reconnecting", async ({
  peerInCall: { a, b },
}, testInfo) => {
  test.setTimeout(300_000);
  const diag = await watchCall({ A: a, B: b });
  try {
    await callButton(b, "Deafen").click();
    await expect(callButton(b, "Undeafen")).toBeVisible();
    // Deafening also turns B's mic off (rtc/state.tsx toggleDeafen); let audio
    // already in flight drain, then check A hears nothing before the cut.
    await b.waitForTimeout(1_000);
    await expectNotAudibleByReport(a);

    await cutUntilReconnecting(diag, b, 8_000);
    await expectStatus(b, "Connected", 60_000, diag);
    diag.mark("B shows Connected");

    await expect(callButton(b, "Undeafen"), "B's deafen button after reconnecting").toBeVisible();
    await expectNotAudibleByReport(a);
  } finally {
    await diag.attach(testInfo);
  }
});

/** `username`'s camera tile on `page` holds a video that has frames. */
async function expectCameraShown(page: Page, username: string, what: string): Promise<void> {
  const video = cameraTileOf(page, username).locator("video");
  await expect(video, `${what}: a video in the tile`).toHaveCount(1, { timeout: 30_000 });
  await expect
    .poll(() => video.evaluate((v) => (v as HTMLVideoElement).videoWidth), {
      message: `${what}: the tile's video should have frames`,
      timeout: 20_000,
    })
    .toBeGreaterThan(0);
}

test("a call the SDK gave up on is rebuilt: Mute pressed meanwhile is kept and the camera returns", async ({
  peerInCall: { a, b, ca, cb },
}, testInfo) => {
  test.setTimeout(600_000);
  const diag = await watchCall({ A: a, B: b });
  try {
    await expect(callButton(b, "Mute"), "B starts unmuted").toBeVisible();
    await expectAudibleByReport(a);

    // A's camera, watched by B: what must come back after the rebuild.
    await callButton(a, "Start camera").click();
    await expect(callButton(a, "Stop camera")).toBeVisible();
    await expectCameraShown(b, ca.username, "B before the cut");
    await expectMediaFlowingByReport(b, "video");

    // Outage until the SDK has given up and the app starts building a room
    // itself. How long the SDK takes is its business (its retry policy), so
    // the outage lasts as long as that takes.
    const probesBefore = diag.probes("B").length;
    await refuseNetwork();
    const cutStarted = Date.now();
    const cutAt = diag.mark("network refusing (until the app rebuilds the room)");
    await expectStatus(b, "Reconnecting", 30_000, diag);
    diag.mark("B shows Reconnecting");
    try {
      await expect
        .poll(() => diag.probes("B").length, {
          message: "B's app should start an attempt of its own once the SDK has given up",
          timeout: 180_000,
          intervals: [250],
        })
        .toBeGreaterThan(probesBefore);
    } catch (error) {
      throw new Error(`${(error as Error).message}\n${await diag.timelines()}`, { cause: error });
    }
    diag.mark(`B's app attempt started, ${Date.now() - cutStarted} ms into the outage`);

    // Mute while the app is between rooms: the dropped one is gone, the new
    // one has not joined. The button must follow at once.
    await callButton(b, "Mute").click();
    await expect(callButton(b, "Unmute"), "B's mic button right after Mute while reconnecting").toBeVisible();
    await expect(callStatus(b, "Reconnecting"), "B still reconnecting when Mute was pressed").toBeAttached();

    await restoreNetwork();
    const restoredAt = diag.mark("network restored");

    // Back without any user action.
    await expectStatus(b, "Connected", 120_000, diag);
    diag.mark("B shows Connected");
    const rebuilt = diag.joinCalls("B").filter((t) => t >= cutAt);
    expect(
      rebuilt.length,
      `B should have asked for a new token (join_call) after the cut: a rebuilt room, not an SDK resume\n${await diag.timelines()}`,
    ).toBeGreaterThanOrEqual(1);
    diag.mark(`join_call by B after the cut: ${rebuilt.length} (first ${rebuilt[0] - restoredAt} ms after the restore)`);

    // A to B flows again; B, muted meanwhile, is silent and shows it.
    await expectMediaFlowingByReport(b, "audio");
    await expectAudibleByReport(b);
    await expect(callButton(b, "Unmute"), "B's mic button after the rebuild").toBeVisible();
    await b.waitForTimeout(1_000);
    await expectNotAudibleByReport(a);

    // A's camera is back on B: a tile with frames, and video arriving on the
    // new connections (a tile left over from the dropped room receives none).
    await expectCameraShown(b, ca.username, "B after the rebuild");
    await expectMediaFlowingByReport(b, "video");

    // No ghosts on either side.
    await expect(tiles(a).filter({ hasText: cb.username }), "tiles with B's username on A").toHaveCount(1, {
      timeout: 30_000,
    });
    await expect(tiles(a), "A's call shows A and B").toHaveCount(2);
    await expect(tiles(b), "B's call shows A and B").toHaveCount(2);

    // B to A works in the rebuilt room once B unmutes.
    await callButton(b, "Unmute").click();
    await expect(callButton(b, "Mute")).toBeVisible();
    await expectMediaFlowingByReport(a, "audio");
    await expectAudibleByReport(a);
    await expect(callStatus(b, "Disconnected")).toHaveCount(0);
  } finally {
    await diag.attach(testInfo);
  }
});
