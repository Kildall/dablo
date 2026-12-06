import { expect, test, type BrowserContext, type Page } from "@playwright/test";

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
    const out: { connection: string; ice: string; audio: number; video: number; energy: number | null }[] = [];
    for (const pc of list) {
      const row = {
        connection: pc.connectionState,
        ice: pc.iceConnectionState,
        audio: 0,
        video: 0,
        energy: null as number | null,
      };
      if (pc.connectionState !== "closed") {
        try {
          const stats = await pc.getStats();
          stats.forEach((report: Record<string, unknown>) => {
            const k = report.kind ?? report.mediaType;
            if (report.type === "inbound-rtp" && (k === "audio" || k === "video")) {
              row[k] += Number(report.packetsReceived ?? 0);
              if (k === "audio" && typeof report.totalAudioEnergy === "number") {
                row.energy = (row.energy ?? 0) + report.totalAudioEnergy;
              }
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
    .map((p, i) => `pc${i}: connection=${p.connection} ice=${p.ice} inbound audio=${p.audio} video=${p.video} audio-energy=${p.energy ?? "unreported"}`)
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

/**
 * Sum of totalAudioEnergy over all inbound-rtp audio reports of the page's
 * recorded peer connections; null when no report carries the field (Firefox).
 * Packets alone prove nothing: silence (or a muted sender's comfort noise)
 * still flows, while the energy only rises when the received audio is audible.
 */
export async function inboundAudioEnergy(page: Page): Promise<number | null> {
  return page.evaluate(async () => {
    const pcs = (window as unknown as RecordedWindow).__pcs ?? [];
    let total: number | null = null;
    for (const pc of pcs) {
      if (pc.connectionState === "closed") continue;
      try {
        const stats = await pc.getStats();
        stats.forEach((report: Record<string, unknown>) => {
          const reportKind = report.kind ?? report.mediaType;
          if (
            report.type === "inbound-rtp" &&
            reportKind === "audio" &&
            typeof report.totalAudioEnergy === "number"
          ) {
            total = (total ?? 0) + report.totalAudioEnergy;
          }
        });
      } catch {
        // a connection closing mid-read has no stats to contribute
      }
    }
    return total;
  });
}

/**
 * Pass when the inbound audio energy rises by at least `minRise` within
 * `withinMs`. Chromium fails when energy is not reported at all; Firefox does
 * not expose it, so there the test is annotated `energy-unreported` and passes
 * on the packet check alone.
 */
export async function expectAudible(page: Page, withinMs = 15_000, minRise = 0.01): Promise<void> {
  const baseline = await inboundAudioEnergy(page);
  if (baseline === null) return unreportedEnergy(page);
  const started = Date.now();
  let rise = 0;
  try {
    await expect
      .poll(
        async () => {
          rise = ((await inboundAudioEnergy(page)) ?? baseline) - baseline;
          return rise;
        },
        {
          message: `inbound audio energy should rise by >= ${minRise} within ${withinMs} ms (baseline ${baseline})`,
          timeout: withinMs,
          intervals: [500],
        },
      )
      .toBeGreaterThanOrEqual(minRise);
  } catch (error) {
    throw new Error(`${(error as Error).message}\nRTC state: ${await rtcSummary(page)}`, { cause: error });
  }
  console.log(`[rtc] inbound audio energy: +${rise.toFixed(4)} in ${Date.now() - started} ms (baseline ${baseline})`);
}

/**
 * Pass when the inbound audio energy rises by at most `maxRise` over `forMs`
 * (the remote side is muted or silent). Same null handling as expectAudible.
 */
export async function expectNotAudible(page: Page, forMs = 5_000, maxRise = 0.001): Promise<void> {
  const baseline = await inboundAudioEnergy(page);
  if (baseline === null) return unreportedEnergy(page);
  await page.waitForTimeout(forMs);
  const after = (await inboundAudioEnergy(page)) ?? baseline;
  const rise = after - baseline;
  console.log(`[rtc] inbound audio energy while silent: +${rise.toFixed(4)} in ${forMs} ms (baseline ${baseline})`);
  expect(rise, `inbound audio energy should rise by <= ${maxRise} over ${forMs} ms`).toBeLessThanOrEqual(maxRise);
}

/** Energy is not reported: Chromium always reports it, so that is a failure there. */
async function unreportedEnergy(page: Page): Promise<void> {
  const info = test.info();
  if (info.project.use.browserName === "firefox" || info.project.name === "firefox") {
    info.annotations.push({ type: "energy-unreported", description: "totalAudioEnergy missing; packets only" });
    return;
  }
  throw new Error(`inbound audio energy is not reported (no totalAudioEnergy)\nRTC state: ${await rtcSummary(page)}`);
}

/**
 * Across a reconnect the set of inbound-rtp reports changes under a reading:
 * a rebuilt room closes its peer connections and opens new ones, and the
 * other side drops the old participant's tracks and subscribes to the new
 * ones. A page-wide sum then falls when a report goes away, so a sum taken
 * across that moment can hide a real rise (a false "not audible") or show a
 * fall (a false "no media"). The checks below compare report by report and
 * add up only rises; a report that is new since the baseline counts from 0.
 */

type InboundReport = { kind: MediaKind; packets: number; energy: number | null };

/** Every inbound-rtp audio/video report of the page, keyed by `pc<index>/<report id>`. */
export async function inboundReports(page: Page): Promise<Record<string, InboundReport>> {
  return page.evaluate(async () => {
    const pcs = (window as unknown as RecordedWindow).__pcs ?? [];
    const out: Record<string, { kind: "audio" | "video"; packets: number; energy: number | null }> = {};
    for (let i = 0; i < pcs.length; i++) {
      const pc = pcs[i];
      if (pc.connectionState === "closed") continue;
      try {
        const stats = await pc.getStats();
        stats.forEach((report: Record<string, unknown>) => {
          const k = report.kind ?? report.mediaType;
          if (report.type === "inbound-rtp" && (k === "audio" || k === "video")) {
            out[`pc${i}/${String(report.id)}`] = {
              kind: k,
              packets: Number(report.packetsReceived ?? 0),
              energy: typeof report.totalAudioEnergy === "number" ? report.totalAudioEnergy : null,
            };
          }
        });
      } catch {
        // a connection closing mid-read has no stats to contribute
      }
    }
    return out;
  });
}

/** Sum of per-report rises of `field` for `kind` from `before` to `after`. */
function riseByReport(
  before: Record<string, InboundReport>,
  after: Record<string, InboundReport>,
  kind: MediaKind,
  field: "packets" | "energy",
): number {
  let rise = 0;
  for (const [key, report] of Object.entries(after)) {
    if (report.kind !== kind) continue;
    const now = report[field];
    if (now === null) continue;
    const then = before[key]?.[field] ?? 0;
    rise += Math.max(0, now - then);
  }
  return rise;
}

/** Audio reports exist but none carries totalAudioEnergy (Firefox). */
function energyUnreported(reports: Record<string, InboundReport>): boolean {
  const audio = Object.values(reports).filter((r) => r.kind === "audio");
  return audio.length > 0 && audio.every((r) => r.energy === null);
}

function countKind(reports: Record<string, InboundReport>, kind: MediaKind): number {
  return Object.values(reports).filter((r) => r.kind === kind).length;
}

/** expectMediaFlowing, rise counted report by report (see above). */
export async function expectMediaFlowingByReport(page: Page, kind: MediaKind, withinMs = 15_000): Promise<void> {
  const baseline = await inboundReports(page);
  const started = Date.now();
  let rise = 0;
  try {
    await expect
      .poll(
        async () => {
          rise = riseByReport(baseline, await inboundReports(page), kind, "packets");
          return rise;
        },
        {
          message: `inbound ${kind} packets should rise by >= 50 within ${withinMs} ms (report by report; ${countKind(baseline, kind)} ${kind} reports at baseline)`,
          timeout: withinMs,
          intervals: [500],
        },
      )
      .toBeGreaterThanOrEqual(50);
  } catch (error) {
    throw new Error(`${(error as Error).message}\nRTC state: ${await rtcSummary(page)}`, { cause: error });
  }
  console.log(`[rtc] inbound ${kind} (by report): +${rise} packets in ${Date.now() - started} ms`);
}

/**
 * expectAudible, rise counted report by report (see above). A page with no
 * inbound audio report yet is not a failure here: a report that appears
 * during the wait counts from 0.
 */
export async function expectAudibleByReport(page: Page, withinMs = 15_000, minRise = 0.01): Promise<void> {
  const baseline = await inboundReports(page);
  if (energyUnreported(baseline)) return unreportedEnergy(page);
  const started = Date.now();
  let rise = 0;
  try {
    await expect
      .poll(
        async () => {
          rise = riseByReport(baseline, await inboundReports(page), "audio", "energy");
          return rise;
        },
        {
          message: `inbound audio energy should rise by >= ${minRise} within ${withinMs} ms (report by report; ${countKind(baseline, "audio")} audio reports at baseline)`,
          timeout: withinMs,
          intervals: [500],
        },
      )
      .toBeGreaterThanOrEqual(minRise);
  } catch (error) {
    throw new Error(`${(error as Error).message}\nRTC state: ${await rtcSummary(page)}`, { cause: error });
  }
  console.log(`[rtc] inbound audio energy (by report): +${rise.toFixed(4)} in ${Date.now() - started} ms`);
}

/**
 * expectNotAudible, rise counted report by report (see above). No inbound
 * audio report at all means nothing is received, which passes (and is logged).
 */
export async function expectNotAudibleByReport(page: Page, forMs = 5_000, maxRise = 0.001): Promise<void> {
  const before = await inboundReports(page);
  if (energyUnreported(before)) return unreportedEnergy(page);
  await page.waitForTimeout(forMs);
  const after = await inboundReports(page);
  if (energyUnreported(after)) return unreportedEnergy(page);
  const rise = riseByReport(before, after, "audio", "energy");
  console.log(
    `[rtc] inbound audio energy while silent (by report): +${rise.toFixed(4)} in ${forMs} ms ` +
      `(audio reports ${countKind(before, "audio")} -> ${countKind(after, "audio")})`,
  );
  expect(rise, `inbound audio energy should rise by <= ${maxRise} over ${forMs} ms (report by report)`).toBeLessThanOrEqual(
    maxRise,
  );
}
