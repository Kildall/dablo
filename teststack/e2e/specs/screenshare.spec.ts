import type { Locator, Page } from "@playwright/test";

import { dragDivider, expectStored, fitAllGrid, hideOthersButton, pageUserId, snapshot } from "../lib/callui";
import { expectMediaFlowing } from "../lib/rtc";
import { expect, joinVoice, test } from "../lib/session";
import {
  changeScreenShareQuality,
  expectSenderEncoding,
  formatSenders,
  inboundVideoTrackIds,
  senderEncoding,
  senderEncodings,
  shareDiagnostics,
  shareSettingsDialog,
  shareTiles,
  startScreenShare,
  stopScreenShare,
  watchShare,
} from "../lib/share";

/**
 * Screen share (plan 3, Task 17). Setup is the `twoInCall` fixture
 * (lib/session.ts): A and B in a new voice channel; A shares, B watches.
 *
 * The test stack offers every tier (`video_resolution = [3840, 2160]`), but the
 * fake capture is far smaller than 4K, so tiers are checked on the publisher's
 * sender encoding (lib/share.ts senderEncoding) and on video reaching the
 * viewer, not on decoded frame size.
 *
 * Expected encodings: web/packages/client/components/rtc/screenShareQualities.ts.
 * 720p/1080p at 15/30 fps use LiveKit's ScreenSharePresets (livekit-client
 * 2.22.3 room/track/options.ts:534-544, as also recorded in
 * rtc/testing/fakeLivekit.ts); every other motion tier uses
 * SCREEN_SHARE_BITRATES; "Source 5FPS" uses ScreenSharePresets.original.encoding
 * ({ 7_000_000, maxFramerate 30 }: its 5 fps is a capture constraint, the
 * encoding keeps the preset's 30).
 */

test.skip(({ browserName }) => browserName !== "chromium", "fake screen capture is Chromium-only");

type Tier = { quality: string; maxBitrate: number; maxFramerate: number };

const TIERS: Tier[] = [
  { quality: "720p 15FPS", maxBitrate: 1_500_000, maxFramerate: 15 },
  { quality: "720p 30FPS", maxBitrate: 2_000_000, maxFramerate: 30 },
  { quality: "720p 60FPS", maxBitrate: 3_000_000, maxFramerate: 60 },
  { quality: "1080p 15FPS", maxBitrate: 2_500_000, maxFramerate: 15 },
  { quality: "1080p 30FPS", maxBitrate: 5_000_000, maxFramerate: 30 },
  { quality: "1080p 60FPS", maxBitrate: 8_000_000, maxFramerate: 60 },
  { quality: "1440p 15FPS", maxBitrate: 4_000_000, maxFramerate: 15 },
  { quality: "1440p 30FPS", maxBitrate: 8_000_000, maxFramerate: 30 },
  { quality: "1440p 60FPS", maxBitrate: 12_000_000, maxFramerate: 60 },
  { quality: "4K 15FPS", maxBitrate: 8_000_000, maxFramerate: 15 },
  { quality: "4K 30FPS", maxBitrate: 15_000_000, maxFramerate: 30 },
  { quality: "4K 60FPS", maxBitrate: 20_000_000, maxFramerate: 60 },
  { quality: "Source 5FPS", maxBitrate: 7_000_000, maxFramerate: 30 },
];

test("every quality tier can be chosen", async ({ twoInCall: { a, b } }, testInfo) => {
  test.setTimeout(600_000);
  // Every tier is run, then all failures are reported together, so one run
  // shows the whole table.
  const rows: string[] = [];
  const failures: string[] = [];
  // rtc/state.tsx warns when the chosen encoding cannot be written to the sender.
  const warnings: string[] = [];
  a.on("console", (message) => {
    if (message.text().includes("Could not apply the screen share")) warnings.push(message.text());
  });

  for (const tier of TIERS) {
    const expected = { maxBitrate: tier.maxBitrate, maxFramerate: tier.maxFramerate };
    const { asked } = await startScreenShare(a, { quality: tier.quality });
    expect(asked, `${tier.quality}: the quality dialog should open`).toBe(true);
    await watchShare(b);

    let flowing = "ok";
    try {
      await expectMediaFlowing(b, "video");
    } catch (error) {
      flowing = (error as Error).message.split("\n")[0];
      failures.push(`${tier.quality}: no video at B: ${flowing}`);
    }

    let got: Awaited<ReturnType<typeof senderEncoding>> = null;
    try {
      await expectSenderEncoding(a, expected);
      got = expected;
    } catch {
      got = await senderEncoding(a, "video");
      failures.push(`${tier.quality}: sender encoding ${JSON.stringify(got)}, expected ${JSON.stringify(expected)}`);
    }

    const senders = formatSenders(await senderEncodings(a));
    rows.push(`${tier.quality}: encoding ${JSON.stringify(got)} expected ${JSON.stringify(expected)}; B video ${flowing}\n${senders}`);
    console.log(`[share] ${rows[rows.length - 1]}`);

    await stopScreenShare(a);
    await expect(shareTiles(b), `${tier.quality}: B's share tile should go away`).toHaveCount(0, { timeout: 30_000 });
  }

  await testInfo.attach("tier-matrix", { body: rows.join("\n\n"), contentType: "text/plain" });
  expect(failures, `tiers that failed:\n${failures.join("\n")}`).toEqual([]);
  expect(warnings, "the publisher must not warn about the share's encoding").toEqual([]);
});

test("changing quality mid-share keeps the viewer's stream", async ({ twoInCall: { a, b } }) => {
  test.setTimeout(300_000);
  await startScreenShare(a, { quality: "720p 30FPS" });
  await watchShare(b);
  await expectMediaFlowing(b, "video");
  await expectSenderEncoding(a, { maxBitrate: 2_000_000, maxFramerate: 30 });

  const before = await inboundVideoTrackIds(b);
  expect(before.length, `B should receive the share\n${await shareDiagnostics(a, b)}`).toBeGreaterThan(0);

  await changeScreenShareQuality(a, "4K 60FPS");
  await expectSenderEncoding(a, { maxBitrate: 20_000_000, maxFramerate: 60 });

  expect(await inboundVideoTrackIds(b), "B's inbound video tracks should be the same ones").toEqual(before);
  await expectMediaFlowing(b, "video");
  expect(await inboundVideoTrackIds(b), "B's inbound video tracks after the change").toEqual(before);
  await expect(shareSettingsDialog(a), "the share settings dialog must not reappear").toHaveCount(0);
});

/**
 * Not in the brief (added in part B): a change that keeps the capture size,
 * here only the frame rate, must reach the sender too. A diagnostic run on
 * 2026-12-06 showed it does not (report, finding P1).
 */
test("a frame-rate-only change mid-share reaches the sender", async ({ twoInCall: { a, b } }) => {
  await startScreenShare(a, { quality: "1080p 30FPS" });
  await watchShare(b);
  await expectMediaFlowing(b, "video");
  await expectSenderEncoding(a, { maxBitrate: 5_000_000, maxFramerate: 30 });

  await changeScreenShareQuality(a, "1080p 60FPS");
  await expectSenderEncoding(a, { maxBitrate: 8_000_000, maxFramerate: 60 });
  await expectMediaFlowing(b, "video");
});

test("\"don't ask again\" applies the saved quality", async ({ twoInCall: { a } }) => {
  const first = await startScreenShare(a, { quality: "1440p 60FPS", dontAsk: true });
  expect(first.asked, "the first share asks").toBe(true);
  await stopScreenShare(a);

  const second = await startScreenShare(a);
  expect(second.asked, "the second share must not ask").toBe(false);
  await expect(shareSettingsDialog(a)).toHaveCount(0);
  await expectSenderEncoding(a, { maxBitrate: 12_000_000, maxFramerate: 60 });
});

/**
 * Per-share audio controls on a remote share tile
 * (ui/components/features/voice/callCard/ScreenShareAudioControls.tsx): a
 * button "Mute screen share"/"Unmute screen share" and an mdui-slider (0..3,
 * label `value * 100 %`). They sit in the tile overlay, which on share tiles
 * is only opaque on hover (ParticipantTile.tsx:279-306): hover the tile first.
 * Values are stored per sharer in the voice store (screenShareVolumes,
 * screenShareMutes keyed by the sharer's user id, state/stores/Voice.ts).
 */
function muteButton(tile: Locator, name: "Mute screen share" | "Unmute screen share"): Locator {
  return tile.getByRole("button", { name, exact: true });
}

/**
 * Hover a share tile in a corner: in the focused view the "Hide Others" button
 * (VoiceCallCardActiveRoom.tsx:142-165) overlaps the middle of the focused tile.
 */
async function hoverTile(tile: Locator): Promise<void> {
  await tile.hover({ position: { x: 8, y: 8 } });
}

/**
 * Press the share tile's mute button at its centre, after checking that the
 * centre is the button itself: the mdui-slider next to it renders its range
 * <input> 20 px wider than its 80 px slot on each side (mdui slider shadow
 * DOM), which covered the button before the fix (Task 17 report, P4).
 */
async function pressMute(tile: Locator, name: "Mute screen share" | "Unmute screen share"): Promise<void> {
  const button = muteButton(tile, name);
  const hit = await button.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return top === el || (top !== null && el.contains(top)) ? "button" : `${top?.tagName.toLowerCase() ?? "nothing"} covers it`;
  });
  expect(hit, `the centre of "${name}" must hit the button (ScreenShareAudioControls.tsx; slider input overhang)`).toBe(
    "button",
  );
  await button.click();
}

async function sliderReading(tile: Locator): Promise<{ value: number; label: string | null }> {
  return tile.locator("mdui-slider").evaluate((el) => {
    const slider = el as HTMLElement & { value: number; labelFormatter?: (value: number) => string };
    return { value: Number(slider.value), label: slider.labelFormatter ? slider.labelFormatter(slider.value) : null };
  });
}

/** Rejoin after a reload and watch A's share again; returns the share tile, hovered. */
async function rejoinAndWatch(b: Page, serverId: string, channelId: string): Promise<Locator> {
  await b.reload();
  await joinVoice(b, serverId, channelId);
  const tile = await watchShare(b);
  await hoverTile(tile);
  return tile;
}

test("per-share volume 0 survives a reload and shares start audible", async ({
  twoInCall: { a, b, server },
}) => {
  test.setTimeout(300_000);
  const sharer = await pageUserId(a);
  // Bigger pane (kept across reloads in the layout store): in the default
  // pane the focused share tile is too short for its controls.
  await dragDivider(b, 200);
  await startScreenShare(a);

  let tile = await watchShare(b);
  await hoverTile(tile);
  await expect(muteButton(tile, "Mute screen share"), "a new share starts audible").toBeVisible();
  expect((await sliderReading(tile)).value, "default share volume").toBe(1);

  // Slider to 0 the way mdui reports a user change: value, then an input event.
  await tile.locator("mdui-slider").evaluate((el) => {
    (el as HTMLElement & { value: number }).value = 0;
    el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  });
  await expectStored(
    b,
    "voice",
    (v) => (v?.screenShareVolumes as Record<string, number> | undefined)?.[sharer] === 0,
    "screenShareVolumes[A] === 0",
  );

  tile = await rejoinAndWatch(b, server.serverId, server.voiceChannelId);
  const reading = await sliderReading(tile);
  console.log(`[share] slider after reload: ${JSON.stringify(reading)}`);
  expect(reading.value, "the slider after a reload").toBe(0);
  expect(reading.label, "the slider label after a reload").toBe("0%");
  await expect(muteButton(tile, "Mute screen share")).toBeVisible();

  await pressMute(tile, "Mute screen share");
  await expect(muteButton(tile, "Unmute screen share")).toBeVisible();
  await expectStored(
    b,
    "voice",
    (v) => (v?.screenShareMutes as Record<string, boolean> | undefined)?.[sharer] === true,
    "screenShareMutes[A] === true",
  );
  tile = await rejoinAndWatch(b, server.serverId, server.voiceChannelId);
  await expect(muteButton(tile, "Unmute screen share"), "muted after a reload").toBeVisible();

  await pressMute(tile, "Unmute screen share");
  await expect(muteButton(tile, "Mute screen share")).toBeVisible();
  await expectStored(
    b,
    "voice",
    (v) => (v?.screenShareMutes as Record<string, boolean> | undefined)?.[sharer] === false,
    "screenShareMutes[A] === false",
  );
  tile = await rejoinAndWatch(b, server.serverId, server.voiceChannelId);
  await expect(muteButton(tile, "Mute screen share"), "unmuted after a reload").toBeVisible();
  await snapshot(b, "share-tile-controls");
});

test("using the tile controls does not toggle focus", async ({ twoInCall: { a, b } }) => {
  await startScreenShare(a);
  // Bigger pane: fit-all tiles shorter than 120 px hide their overlay
  // (callCard/fitAllGridLayout.ts OVERLAY_HEIGHT_THRESHOLD), controls included.
  await dragDivider(b, 200);

  // Fit-all grid, nothing focused.
  let tile = shareTiles(b).first();
  await expect(tile).toBeVisible({ timeout: 30_000 });
  await expect(fitAllGrid(b)).toBeVisible();
  await expect(hideOthersButton(b)).toHaveCount(0);
  await hoverTile(tile);
  await pressMute(tile, "Mute screen share");
  await expect(muteButton(tile, "Unmute screen share")).toBeVisible();
  await b.waitForTimeout(500);
  await expect(hideOthersButton(b), "the mute button must not focus the tile").toHaveCount(0);
  await expect(fitAllGrid(b)).toBeVisible();

  // Focused on the share.
  tile = await watchShare(b);
  await hoverTile(tile);
  await snapshot(b, "share-tile-focused-controls");
  await pressMute(tile, "Unmute screen share");
  await expect(muteButton(tile, "Mute screen share")).toBeVisible();
  await b.waitForTimeout(500);
  await expect(hideOthersButton(b), "the mute button must not unfocus the tile").toBeVisible();
  await expect(fitAllGrid(b)).toHaveCount(0);
});
