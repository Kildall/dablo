import { expect, type BrowserContext, type Page } from "@playwright/test";

/**
 * WebRTC probes. The app is not instrumented: an init script wraps
 * window.RTCPeerConnection before any page script runs and records every
 * instance on window.__pcs. LiveKit's client opens two peer connections per
 * room (publisher and subscriber), so every reading sums over all of them.
 */

export type MediaKind = "audio" | "video";

type RecordedWindow = { __pcs?: RTCPeerConnection[] };

/**
 * Install the RTCPeerConnection recorder on a context. Must run before the
 * context loads any page (addInitScript only affects later navigations).
 */
export async function installRtcCapture(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const w = window as unknown as {
      __pcs?: RTCPeerConnection[];
      RTCPeerConnection?: typeof RTCPeerConnection;
      webkitRTCPeerConnection?: unknown;
    };
    if (w.__pcs) return;
    const pcs: RTCPeerConnection[] = [];
    w.__pcs = pcs;
    const Native = w.RTCPeerConnection;
    if (typeof Native !== "function") return;
    // A subclass keeps instanceof, the prototype chain and static methods
    // (generateCertificate), so LiveKit and webrtc-adapter see a normal class.
    class Recorded extends Native {
      constructor(configuration?: RTCConfiguration) {
        super(configuration);
        pcs.push(this);
      }
    }
    w.RTCPeerConnection = Recorded;
    if ("webkitRTCPeerConnection" in w) w.webkitRTCPeerConnection = Recorded;
  });
}

/**
 * Sum of packetsReceived over all inbound-rtp reports of `kind`, across every
 * recorded peer connection of the page. Closed connections are skipped.
 */
export async function inboundPackets(page: Page, kind: MediaKind): Promise<number> {
  return page.evaluate(async (wanted) => {
    const pcs = (window as unknown as RecordedWindow).__pcs ?? [];
    let total = 0;
    for (const pc of pcs) {
      if (pc.connectionState === "closed") continue;
      try {
        const stats = await pc.getStats();
        stats.forEach((report: Record<string, unknown>) => {
          const reportKind = report.kind ?? report.mediaType;
          if (report.type === "inbound-rtp" && reportKind === wanted) {
            total += Number(report.packetsReceived ?? 0);
          }
        });
      } catch {
        // a connection closing mid-read has no stats to contribute
      }
    }
    return total;
  }, kind);
}

/** Connection states and per-kind inbound counters, for failure messages. */
export async function rtcSummary(page: Page): Promise<string> {
  const pcs = await page.evaluate(async () => {
    const list = (window as unknown as RecordedWindow).__pcs ?? [];
    const out: { connection: string; ice: string; audio: number; video: number }[] = [];
    for (const pc of list) {
      const row = { connection: pc.connectionState, ice: pc.iceConnectionState, audio: 0, video: 0 };
      if (pc.connectionState !== "closed") {
        try {
          const stats = await pc.getStats();
          stats.forEach((report: Record<string, unknown>) => {
            const k = report.kind ?? report.mediaType;
            if (report.type === "inbound-rtp" && (k === "audio" || k === "video")) {
              row[k] += Number(report.packetsReceived ?? 0);
            }
          });
        } catch {
          // ignore
        }
      }
      out.push(row);
    }
    return out;
  });
  if (pcs.length === 0) return "no RTCPeerConnection was created on this page";
  return pcs
    .map((p, i) => `pc${i}: connection=${p.connection} ice=${p.ice} inbound audio=${p.audio} video=${p.video}`)
    .join("; ");
}

/** Wait until at least one recorded peer connection reports connected. */
export async function waitForPeerConnected(page: Page, timeoutMs = 30_000): Promise<void> {
  try {
    await page.waitForFunction(
      () =>
        ((window as unknown as RecordedWindow).__pcs ?? []).some(
          (pc) =>
            pc.connectionState === "connected" ||
            pc.iceConnectionState === "connected" ||
            pc.iceConnectionState === "completed",
        ),
      undefined,
      { timeout: timeoutMs },
    );
  } catch (error) {
    throw new Error(`no peer connection reached "connected" within ${timeoutMs} ms (${await rtcSummary(page)})`, {
      cause: error,
    });
  }
}

/**
 * Pass when inboundPackets(page, kind) rises by at least 50 between a first
 * sample and a later one taken within `withinMs`.
 */
export async function expectMediaFlowing(page: Page, kind: MediaKind, withinMs = 15_000): Promise<void> {
  const baseline = await inboundPackets(page, kind);
  const started = Date.now();
  let rise = 0;
  try {
    await expect
      .poll(
        async () => {
          rise = (await inboundPackets(page, kind)) - baseline;
          return rise;
        },
        {
          message: `inbound ${kind} packets should rise by >= 50 within ${withinMs} ms (baseline ${baseline})`,
          timeout: withinMs,
          intervals: [500],
        },
      )
      .toBeGreaterThanOrEqual(50);
  } catch (error) {
    throw new Error(`${(error as Error).message}\nRTC state: ${await rtcSummary(page)}`, { cause: error });
  }
  // Evidence for the run log: how fast the counter actually moved.
  console.log(`[rtc] inbound ${kind}: +${rise} packets in ${Date.now() - started} ms (baseline ${baseline})`);
}
