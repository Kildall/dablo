import { expect, type Locator, type Page } from "@playwright/test";

import { rtcSummary } from "./rtc";

/**
 * Screen-share helpers (plan 3, Task 17). Selector sources are cited as
 * file:line relative to web/packages/client/components/.
 *
 * Publisher side: the encoding the browser was told to use is read from the
 * screen-share RTCRtpSender of the recorded peer connections (lib/rtc.ts
 * records every RTCPeerConnection on window.__pcs).
 *
 * Why the "top" encoding and not encodings[0]: livekit-client 2.22.3 publishes
 * screen shares with simulcast on (room/defaults.ts publishDefaults.simulcast =
 * true; rtc/state.tsx #open does not turn it off). For a source whose larger
 * side is >= 480 px, computeVideoEncodings (room/participant/publishUtils.ts)
 * returns two encodings ordered q..h: encodings[0] = rid "q" at half size with
 * maxBitrate max(150_000, B / 4), encodings[1] = rid "h" with the tier's
 * maxBitrate B; both carry maxFramerate = the tier's frame rate. Below 480 px
 * it returns one encoding, the tier's own. The tier table therefore describes
 * the last (full-size) encoding, which is encodings[0] only when there is a
 * single encoding. senderEncoding returns that one, whether or not dynacast has
 * it active at the moment; senderEncodings returns everything for the logs.
 * Pi run 2026-12-06: the fake screen is 3840x2160, two encodings (q, h) on
 * every tier.
 */

export type EncodingInfo = {
  rid?: string;
  active?: boolean;
  maxBitrate?: number;
  maxFramerate?: number;
  scaleResolutionDownBy?: number;
};

export type SenderInfo = {
  /** Index of the peer connection in window.__pcs */
  pc: number;
  trackId: string;
  label: string;
  contentHint: string;
  width?: number;
  height?: number;
  frameRate?: number;
  displaySurface?: string;
  /** The track comes from getDisplayMedia (displaySurface is reported) */
  screen: boolean;
  encodings: EncodingInfo[];
};

/** Every live video sender of the page's open peer connections. */
export async function senderEncodings(page: Page): Promise<SenderInfo[]> {
  return page.evaluate(() => {
    const pcs = (window as unknown as { __pcs?: RTCPeerConnection[] }).__pcs ?? [];
    const out: SenderInfo[] = [];
    pcs.forEach((pc, index) => {
      if (pc.connectionState === "closed") return;
      for (const sender of pc.getSenders()) {
        const track = sender.track;
        if (!track || track.kind !== "video" || track.readyState !== "live") continue;
        const settings = track.getSettings() as MediaTrackSettings & { displaySurface?: string };
        const params = sender.getParameters();
        out.push({
          pc: index,
          trackId: track.id,
          label: track.label,
          contentHint: track.contentHint,
          width: settings.width,
          height: settings.height,
          frameRate: settings.frameRate,
          displaySurface: settings.displaySurface,
          screen: typeof settings.displaySurface === "string",
          encodings: (params.encodings ?? []).map((e) => ({
            rid: e.rid,
            active: e.active,
            maxBitrate: e.maxBitrate,
            maxFramerate: e.maxFramerate,
            scaleResolutionDownBy: e.scaleResolutionDownBy,
          })),
        });
      }
    });
    return out;
  });
}

/**
 * The screen-share sender: the one whose track reports a displaySurface; if no
 * sender reports one, the only live video sender (the scenarios that read it
 * keep cameras off).
 */
function screenSender(senders: SenderInfo[]): SenderInfo | null {
  const screens = senders.filter((s) => s.screen);
  if (screens.length > 0) return screens[screens.length - 1];
  return senders.length === 1 ? senders[0] : null;
}

/**
 * The full-size encoding: the last one, as livekit orders simulcast layers by
 * increasing size (q, h, f; publishUtils.ts encodingsFromPresets). Not the one
 * with the highest maxBitrate: a layer left with a stale encoding can carry
 * less than the smaller one (Task 17 report, Part B, finding P1).
 */
function topEncoding(encodings: EncodingInfo[]): EncodingInfo | null {
  return encodings.length === 0 ? null : encodings[encodings.length - 1];
}

/**
 * maxBitrate and maxFramerate of the screen-share sender's full-size encoding, or
 * null when the page publishes no screen share.
 */
export async function senderEncoding(
  page: Page,
  kind: "video",
): Promise<{ maxBitrate?: number; maxFramerate?: number } | null> {
  if (kind !== "video") throw new Error(`senderEncoding: unsupported kind ${kind}`);
  const sender = screenSender(await senderEncodings(page));
  const top = sender ? topEncoding(sender.encodings) : null;
  return top ? { maxBitrate: top.maxBitrate, maxFramerate: top.maxFramerate } : null;
}

/** One line per video sender, for logs and failure messages. */
export function formatSenders(senders: SenderInfo[]): string {
  if (senders.length === 0) return "no live video sender";
  return senders
    .map((s) => {
      const encodings = s.encodings
        .map(
          (e) =>
            `{rid=${e.rid ?? "-"} active=${e.active} maxBitrate=${e.maxBitrate} ` +
            `maxFramerate=${e.maxFramerate} scale=${e.scaleResolutionDownBy}}`,
        )
        .join(" ");
      return (
        `pc${s.pc} ${s.screen ? "screen" : "video"} ${s.width}x${s.height}@${s.frameRate} ` +
        `surface=${s.displaySurface ?? "-"} hint=${s.contentHint || "-"} label=${JSON.stringify(s.label)} ${encodings}`
      );
    })
    .join("\n");
}

/** Poll until senderEncoding(page) equals `expected`; the message lists every sender. */
export async function expectSenderEncoding(
  page: Page,
  expected: { maxBitrate: number; maxFramerate: number },
  timeout = 20_000,
): Promise<void> {
  try {
    await expect
      .poll(() => senderEncoding(page, "video"), {
        message: `screen-share sender encoding should become ${JSON.stringify(expected)}`,
        timeout,
        intervals: [500],
      })
      .toEqual(expected);
  } catch (error) {
    throw new Error(`${(error as Error).message}\nsenders:\n${formatSenders(await senderEncodings(page))}`, {
      cause: error,
    });
  }
}

/**
 * trackIdentifier of every inbound-rtp video report (the receiving side's
 * MediaStreamTrack ids), sorted and without duplicates.
 */
export async function inboundVideoTrackIds(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const pcs = (window as unknown as { __pcs?: RTCPeerConnection[] }).__pcs ?? [];
    const ids = new Set<string>();
    for (const pc of pcs) {
      if (pc.connectionState === "closed") continue;
      try {
        const stats = await pc.getStats();
        stats.forEach((report: Record<string, unknown>) => {
          const kind = report.kind ?? report.mediaType;
          if (report.type === "inbound-rtp" && kind === "video" && typeof report.trackIdentifier === "string") {
            ids.add(report.trackIdentifier);
          }
        });
      } catch {
        // a connection closing mid-read has no stats to contribute
      }
    }
    return [...ids].sort();
  });
}

/**
 * Modal dialogs carry no role; the animated wrapper has class "dialog"
 * (ui/components/design/Dialog.tsx:84). Filter by title text.
 */
export function dialog(page: Page, title: string): Locator {
  return page.locator("div.dialog").filter({ hasText: title });
}

/** "Screen Share Settings" (modal/modals/ScreenShareSettings.tsx:72). */
export function shareSettingsDialog(page: Page): Locator {
  return dialog(page, "Screen Share Settings");
}

/** "Change quality" (modal/modals/ScreenShareQualityChange.tsx:53). */
export function qualityChangeDialog(page: Page): Locator {
  return dialog(page, "Change quality");
}

/**
 * A call-bar button by exact accessible name. Names come from the tooltip,
 * which the floating directive copies to aria-label
 * (ui/directives/floating.ts:232-235); exact because Playwright's default name
 * match is a substring match.
 */
export function callBarButton(page: Page, name: string): Locator {
  return page.locator("#floating").getByRole("button", { name, exact: true });
}

/** Remote and local screen-share tiles: "vc_tile group" (ui/.../callCard/ParticipantTile.tsx:101). */
export function shareTiles(page: Page): Locator {
  return page.locator("#floating .vc_tile.group");
}

export type Fps = 15 | 30 | 60;

/** What a quality string asks for: a motion tier label and frame rate, or Source at 5 fps. */
export type ParsedQuality = { label: string; fps?: Fps; text: boolean };

/**
 * Parse a quality as the dialogs show it (screenShareQualities.ts fullName):
 * "4K 60FPS" -> label "4K", fps 60; "Source 5FPS" -> the text tier (its frame
 * rate is fixed); a bare label ("4K") takes `fps` from the options.
 */
export function parseQuality(quality: string, fps?: Fps): ParsedQuality {
  if (/^Source\b/.test(quality)) return { label: "Source", text: true };
  const match = /^(.+?) (\d+)FPS$/.exec(quality.trim());
  if (!match) return { label: quality.trim(), fps, text: false };
  const parsed = Number(match[2]) as Fps;
  if (fps !== undefined && fps !== parsed) {
    throw new Error(`quality "${quality}" contradicts fps ${fps}`);
  }
  return { label: match[1], fps: parsed, text: false };
}

/**
 * Choose a quality in a dialog that has the quality and frame-rate button
 * groups (ScreenShareSettings.tsx:95-114, ScreenShareQualityChange.tsx:67-86).
 * The quality buttons' labels follow the selected frame rate
 * (`fullName.replace(/\d+FPS$/, "<fps>FPS")`, ScreenShareSettings.tsx:37-43),
 * and the frame-rate group ("15 FPS"/"30 FPS"/"60 FPS") is hidden while
 * "Source 5FPS" is selected, so the frame rate is picked first.
 */
async function chooseQuality(scope: Locator, quality: string | undefined, fps: Fps | undefined): Promise<void> {
  if (quality === undefined) {
    if (fps !== undefined) await scope.getByRole("button", { name: `${fps} FPS`, exact: true }).click();
    return;
  }
  const parsed = parseQuality(quality, fps);
  if (parsed.text) {
    await scope.getByRole("button", { name: "Source 5FPS", exact: true }).click();
    return;
  }
  const frameRates = scope.getByRole("button", { name: /^\d+ FPS$/ });
  if (parsed.fps !== undefined) {
    // The group is hidden while Source is selected: select a motion tier first.
    if ((await frameRates.count()) === 0) {
      await scope.getByRole("button", { name: new RegExp(`^${escapeRegExp(parsed.label)} \\d+FPS$`) }).click();
    }
    await scope.getByRole("button", { name: `${parsed.fps} FPS`, exact: true }).click();
    await scope.getByRole("button", { name: `${parsed.label} ${parsed.fps}FPS`, exact: true }).click();
  } else {
    await scope.getByRole("button", { name: new RegExp(`^${escapeRegExp(parsed.label)} \\d+FPS$`) }).click();
  }
}

export type StartShareOptions = {
  /** As the dialog shows it, e.g. "4K 60FPS" or "Source 5FPS"; or a bare tier label with `fps`. */
  quality?: string;
  fps?: Fps;
  /** Tick "Don't ask me again" (ScreenShareSettings.tsx:120-122). */
  dontAsk?: boolean;
};

/**
 * Start a screen share through the call bar: "Share screen" (call card actions,
 * callCard/VoiceCallCardActions.tsx:144-171; it reads "Stop sharing" while
 * sharing). rtc/state.tsx toggleScreenshare publishes first (the button turns
 * into "Stop sharing"), then, when asking is on and more than one quality is
 * offered, pauses the upstream and opens "Screen Share Settings"; "Go" applies
 * the chosen quality and resumes. With "Don't ask me again" saved no dialog
 * opens and the saved quality is published directly.
 *
 * @returns whether the settings dialog was shown
 */
export async function startScreenShare(page: Page, opts: StartShareOptions = {}): Promise<{ asked: boolean }> {
  await callBarButton(page, "Share screen").click();
  await expect(callBarButton(page, "Stop sharing"), "the share should start").toBeVisible({ timeout: 30_000 });

  // The modal opens in the same task that turned the button into "Stop sharing".
  const settings = shareSettingsDialog(page);
  const asked = await settings.waitFor({ timeout: 5_000 }).then(
    () => true,
    () => false,
  );
  if (!asked) {
    if (opts.quality !== undefined || opts.fps !== undefined || opts.dontAsk) {
      throw new Error(`startScreenShare: options ${JSON.stringify(opts)} given but no "Screen Share Settings" dialog opened`);
    }
    return { asked };
  }

  await chooseQuality(settings, opts.quality, opts.fps);
  if (opts.dontAsk) {
    await settings.locator("mdui-checkbox").filter({ hasText: "Don't ask me again" }).click();
    await expect
      .poll(() =>
        settings
          .locator("mdui-checkbox")
          .filter({ hasText: "Don't ask me again" })
          .evaluate((el) => (el as HTMLElement & { checked: boolean }).checked),
      )
      .toBe(true);
  }
  await settings.getByRole("button", { name: "Go", exact: true }).click();
  await expect(settings).toHaveCount(0);
  return { asked };
}

/** Stop the page's screen share with "Stop sharing" and wait for "Share screen". */
export async function stopScreenShare(page: Page): Promise<void> {
  await callBarButton(page, "Stop sharing").click();
  await expect(callBarButton(page, "Share screen"), "the share should stop").toBeVisible({ timeout: 30_000 });
}

/**
 * Change the quality of the share in progress: the call bar's "Change quality"
 * button (callCard/ChangeQualityButton.tsx:38-53, shown only while sharing)
 * opens the "Change quality" dialog; its "Apply" action calls
 * voice.changeScreenShareQuality (modal/modals/ScreenShareQualityChange.tsx:38-63).
 */
export async function changeScreenShareQuality(page: Page, quality: string, fps?: Fps): Promise<void> {
  await callBarButton(page, "Change quality").click();
  const change = qualityChangeDialog(page);
  await expect(change).toBeVisible();
  await chooseQuality(change, quality, fps);
  await change.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(change).toHaveCount(0);
}

/**
 * Watch the first remote screen share: bring its tile into view and click it,
 * which focuses it as the large tile (callCard/ParticipantTile.tsx:103) and,
 * the <video> being fully visible, subscribes it (VideoTrack
 * manageSubscription, ParticipantTile.tsx:134-151). Waits until no other tile
 * is focused first, so a stale tile from an earlier share is never clicked.
 */
export async function watchShare(page: Page): Promise<Locator> {
  const tile = shareTiles(page).first();
  await expect(tile, "a screen-share tile should appear").toBeVisible({ timeout: 30_000 });
  await tile.scrollIntoViewIfNeeded();
  await tile.click();
  await expect(
    page.locator("#floating").getByRole("button", { name: "Hide Others", exact: true }),
    "clicking the share tile should focus it",
  ).toBeVisible();
  return tile;
}

/** Diagnostics for a failed share step. */
export async function shareDiagnostics(publisher: Page, viewer: Page): Promise<string> {
  return [
    `publisher senders:\n${formatSenders(await senderEncodings(publisher))}`,
    `viewer RTC: ${await rtcSummary(viewer)}`,
    `viewer inbound video tracks: ${JSON.stringify(await inboundVideoTrackIds(viewer))}`,
  ].join("\n");
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
