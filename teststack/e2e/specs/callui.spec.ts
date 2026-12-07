import type { Page } from "@playwright/test";

import {
  box,
  callCard,
  cameraTileOf,
  cardButton,
  composer,
  bottomPane,
  channelLink,
  dragDivider,
  dragDividerTo,
  expectCardBox,
  expectCardInPane,
  expectCardOffScreen,
  expectInside,
  expectStored,
  fitAllGrid,
  fullscreenButton,
  hideOthersButton,
  patchStoredWhileAppClosed,
  separator,
  separatorValue,
  showVoicePanelButton,
  sidebarPreviewIcon,
  snapshot,
  splitMain,
  splitRatio,
  tiles,
  topPane,
  touchDragDivider,
} from "../lib/callui";
import { expect, lossyNetwork, restoreNetwork, test } from "../lib/peer";
import { expectMediaFlowing, inboundPackets, waitForPeerConnected } from "../lib/rtc";
import { callStatus, joinVoice, uniqueSuffix } from "../lib/session";
import { startScreenShare } from "../lib/share";

/**
 * Call UI (plan 3, Task 17): the split view of Task 12, upstream's layouts and
 * focused view, entry points, camera, connection quality, call sounds and
 * adaptive stream. Setup is `twoInCall` (lib/session.ts) or, for the lossy
 * client, `peerInCall` (lib/peer.ts, B on the peer host). Selectors live in
 * lib/callui.ts with their sources.
 *
 * Known product behaviour these scenarios rely on: the call card fills the
 * split view's top pane only while the user views the call's channel with the
 * default layout (VoiceSplitView.tsx `active`); "Show voice panel" sits in the
 * channel header; controls on share tiles are hover-only.
 */

const SPLIT_RATIO_KEY = "VOICE_TEXT_DIVIDER"; // ui/.../voice/split/splitState.ts SPLIT_RATIO_ID
const MIN_TOP_PX = 130; // splitState.ts MIN_TOP_PX

/** Boxes of the page's tiles that do not lie inside the top pane (empty when all fit). */
async function tilesOutsidePane(page: Page): Promise<string[]> {
  const pane = await box(topPane(page));
  const out: string[] = [];
  for (const tile of await tiles(page).all()) {
    const b = await tile.boundingBox();
    if (
      !b ||
      b.width <= 0 ||
      b.height <= 0 ||
      b.x < pane.x - 1 ||
      b.y < pane.y - 1 ||
      b.x + b.width > pane.x + pane.width + 1 ||
      b.y + b.height > pane.y + pane.height + 1
    ) {
      out.push(JSON.stringify(b));
    }
  }
  return out.length ? [...out, `pane ${JSON.stringify(pane)}`] : out;
}

async function expectTilesInsidePane(page: Page, what: string): Promise<void> {
  await expect.poll(() => tilesOutsidePane(page), { message: what, timeout: 10_000 }).toEqual([]);
}

/** A's camera tile on `page` shows video (on) or the avatar (off) (ParticipantTile.tsx:121-152). */
async function expectTileVideo(page: Page, username: string, on: boolean, what: string): Promise<void> {
  const video = cameraTileOf(page, username).locator("video");
  if (!on) {
    await expect(video, `${what}: no video in the tile`).toHaveCount(0, { timeout: 15_000 });
    return;
  }
  await expect(video, `${what}: a video in the tile`).toHaveCount(1, { timeout: 15_000 });
  await expect
    .poll(() => video.evaluate((v) => (v as HTMLVideoElement).videoWidth), {
      message: `${what}: the tile's video should have frames`,
      timeout: 20_000,
    })
    .toBeGreaterThan(0);
}

test.describe("Chromium", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "fake media, peer host and layouts: Chromium only");

  test("the call sits above the chat and the divider ratio persists", async ({ twoInCall: { a, server } }) => {
    await expectCardInPane(a);
    await expect(separator(a)).toBeVisible();
    const card = await box(callCard(a));
    const chat = await box(bottomPane(a));
    expect(card.y + card.height, "the call sits above the chat").toBeLessThanOrEqual(chat.y + 1);
    await snapshot(a, "split-view");

    const start = await splitRatio(a);
    await dragDivider(a, 100);
    await expect.poll(() => splitRatio(a), { message: "the drag should grow the call pane" }).toBeGreaterThan(start + 0.05);
    const dragged = await splitRatio(a);
    console.log(`[callui] ratio ${start.toFixed(3)} -> ${dragged.toFixed(3)} (aria-valuenow ${await separatorValue(a)})`);

    // The layout store is written 1.2 s after the change (state/index.tsx).
    await expectStored(
      a,
      "layout",
      (v) => {
        const stored = (v?.panelSizes as Record<string, number> | undefined)?.[SPLIT_RATIO_KEY];
        return typeof stored === "number" && Math.abs(stored - dragged) <= 0.02;
      },
      `panelSizes.${SPLIT_RATIO_KEY} within 0.02 of ${dragged.toFixed(3)}`,
    );

    await a.reload();
    // The split shows only while in the call: rejoin.
    await joinVoice(a, server.serverId, server.voiceChannelId);
    await expectCardInPane(a);
    const after = await splitRatio(a);
    console.log(`[callui] ratio after reload ${after.toFixed(3)}`);
    expect(Math.abs(after - dragged), `ratio after reload ${after} vs dragged ${dragged}`).toBeLessThanOrEqual(0.02);
  });

  test("the divider follows a touch pointer", async ({ twoInCall: { a } }) => {
    await expectCardInPane(a);
    const before = await splitRatio(a);
    const valueBefore = await separatorValue(a);

    await touchDragDivider(a, 80);

    await expect
      .poll(() => splitRatio(a), { message: "a touch drag of 80 px should grow the call pane" })
      .toBeGreaterThan(before + 0.05);
    expect(await separatorValue(a), "aria-valuenow should follow").not.toBe(valueBefore);
    // The pointerup ended the drag.
    await expect(separator(a)).not.toHaveAttribute("data-dragging", "");
  });

  test("hide and show panels; one always stays visible", async ({ twoInCall: { a } }) => {
    await expectCardInPane(a);
    await expect(composer(a)).toBeVisible();

    await cardButton(a, "Hide text chat").click();
    await expect(composer(a), "hiding the text chat hides the composer").toBeHidden();
    await expect(cardButton(a, "Hide voice panel"), "the last visible panel cannot be hidden").toBeDisabled();

    await cardButton(a, "Show text chat").click();
    await expect(composer(a)).toBeVisible();
    await expect(cardButton(a, "Hide voice panel")).toBeEnabled();

    await cardButton(a, "Hide voice panel").click();
    await expectCardOffScreen(a);
    await expect(showVoicePanelButton(a), "the header offers the voice panel back").toBeVisible();
    await expect(composer(a)).toBeVisible();

    await showVoicePanelButton(a).click();
    await expectCardInPane(a);
    await expect(showVoicePanelButton(a)).toHaveCount(0);
  });

  test("the composer draft survives hiding and showing the voice panel", async ({ twoInCall: { a } }) => {
    await expectCardInPane(a);
    const draft = `e2e draft ${uniqueSuffix()}`;
    await composer(a).click();
    await a.keyboard.type(draft);
    await expect(composer(a)).toHaveText(draft);

    // Mark the message list (the first element of the bottom pane is the root
    // of Messages' ListView2, components/app/interface/channels/text/Messages.tsx)
    // and the editor: a re-created element would lose the attribute.
    await a.evaluate(() => {
      const pane = document.querySelector('[data-split-pane="bottom"]');
      const list = pane?.firstElementChild;
      const editor = pane?.querySelector(".cm-editor");
      if (!list || !editor) throw new Error("bottom pane has no message list or editor");
      list.setAttribute("data-e2e-marker", "messages");
      editor.setAttribute("data-e2e-marker", "composer");
    });

    await cardButton(a, "Hide voice panel").click();
    await expectCardOffScreen(a);
    await showVoicePanelButton(a).click();
    await expectCardInPane(a);
    await dragDivider(a, 60);

    await expect(composer(a), "the draft is unchanged").toHaveText(draft);
    await expect(
      bottomPane(a).locator(':scope > [data-e2e-marker="messages"]'),
      "Messages was not re-created",
    ).toHaveCount(1);
    await expect(bottomPane(a).locator('.cm-editor[data-e2e-marker="composer"]'), "the editor was not re-created").toHaveCount(1);
  });

  test("all tiles fit the split pane; a small pane gives compact tiles", async ({ twoInCall: { a, b, ca, cb } }) => {
    test.setTimeout(300_000);
    for (const page of [a, b]) {
      await cardButton(page, "Start camera").click();
      await expect(cardButton(page, "Stop camera")).toBeVisible();
    }
    await startScreenShare(a);

    for (const page of [a, b]) {
      await expect(tiles(page), "two cameras and one share").toHaveCount(3, { timeout: 30_000 });
      await expectCardInPane(page);
      await expectTilesInsidePane(page, "every tile should lie inside the top pane");
    }
    await snapshot(a, "fit-all-grid-a");
    await snapshot(b, "fit-all-grid-b");

    // Divider to the minimum (clamped to MIN_TOP_PX, splitState.ts).
    const pane = await box(topPane(a));
    await dragDividerTo(a, pane.y + 1);
    await expect
      .poll(async () => (await box(topPane(a))).height, { message: "the call pane should shrink to its minimum" })
      .toBeLessThanOrEqual(MIN_TOP_PX + 2);
    await expectCardInPane(a);
    await expectTilesInsidePane(a, "every tile should still lie inside the minimum pane (and have a size)");
    await snapshot(a, "compact-tiles");

    // Tiles shorter than 120 px hide the overlay with the username
    // (fitAllGridLayout.ts hideOverlay -> ParticipantTile.tsx Overlay `hide`).
    for (const name of [ca.username, cb.username]) {
      const labels = tiles(a).getByText(name, { exact: true });
      expect(await labels.count(), `${name} has tiles`).toBeGreaterThan(0);
      for (const label of await labels.all()) {
        await expect(label, `${name}'s overlay should be hidden on a compact tile`).toBeHidden();
      }
    }
  });

  test("upstream's layouts still work from the split view", async ({ twoInCall: { a } }) => {
    await expectCardInPane(a);
    const viewport = a.viewportSize() ?? { width: 1280, height: 720 };
    // Each return to the split pane is checked softly, so one broken layout
    // does not hide the state of the others; the test still fails.
    const backInPane = async (after: string) => {
      try {
        await expectCardInPane(a);
      } catch (error) {
        expect.soft(`${(error as Error).message}`, `after ${after} the card should fill the pane again`).toBe("");
        await snapshot(a, `layout-after-${after}`);
        // Resize the pane with the keyboard (SplitPanel.tsx onKeyDown): does the
        // card come back then? Recorded; the next layout starts from the result.
        await separator(a).focus();
        await a.keyboard.press("ArrowDown");
        const recovered = await expectCardInPane(a).then(
          () => "yes",
          (e: Error) => `no: ${e.message.split("\n").slice(-1)[0]}`,
        );
        test.info().annotations.push({ type: `card after ${after}, then a pane resize`, description: recovered });
      }
    };

    // Collapsed: the card shrinks to a 56 px bar at the mount (VoiceCallCard.tsx:139-147).
    await cardButton(a, "Collapse call window").click();
    await expect(separator(a), "the split view gives way").toHaveCount(0);
    await expect
      .poll(async () => (await box(callCard(a))).height, { message: "collapsed card height" })
      .toBeLessThanOrEqual(60);
    expect((await box(callCard(a))).height).toBeGreaterThanOrEqual(50);
    await snapshot(a, "layout-collapsed");
    await cardButton(a, "Restore call window").click();
    await backInPane("collapse");

    // Expanded: the card takes the whole channel area (VoiceCallCard.tsx:120-128).
    await cardButton(a, "Maximize call window").click();
    await expect(separator(a)).toHaveCount(0);
    await expectCardBox(a, () => box(splitMain(a)), "the expanded card should cover the channel area");
    await snapshot(a, "layout-expanded");
    await cardButton(a, "Restore call window").click();
    await backInPane("maximize");

    // Fullscreen: the card covers the viewport (VoiceCallCard.tsx:115-119, Float `fullscreen`).
    await fullscreenButton(a, "enter").click();
    await expectCardBox(
      a,
      async () => ({ x: 0, y: 0, width: viewport.width, height: viewport.height }),
      "the fullscreen card should cover the viewport",
    );
    await snapshot(a, "layout-fullscreen");
    await fullscreenButton(a, "exit").click();
    await backInPane("fullscreen");
  });

  test("clicking a tile focuses it with upstream's focused view", async ({ twoInCall: { a, cb } }) => {
    await expectCardInPane(a);
    await expect(fitAllGrid(a)).toBeVisible();
    await expect(hideOthersButton(a)).toHaveCount(0);
    const small = await box(cameraTileOf(a, cb.username));

    await cameraTileOf(a, cb.username).click();
    await expect(hideOthersButton(a), "the focused view shows Hide Others").toBeVisible();
    await expect(fitAllGrid(a)).toHaveCount(0);
    await expect
      .poll(async () => (await box(cameraTileOf(a, cb.username))).height, { message: "B's tile should be the large one" })
      .toBeGreaterThan(small.height);
    const focused = await box(cameraTileOf(a, cb.username));
    console.log(
      `[callui] focused view: B's tile ${focused.width.toFixed(0)}x${focused.height.toFixed(0)} ` +
        `(fit-all ${small.width.toFixed(0)}x${small.height.toFixed(0)})`,
    );
    await snapshot(a, "focused-view");

    // In a corner: "Hide Others" overlaps the middle of the focused tile.
    await cameraTileOf(a, cb.username).click({ position: { x: 8, y: 8 } });
    await expect(hideOthersButton(a)).toHaveCount(0);
    await expect(fitAllGrid(a), "back to the fit-all grid").toBeVisible();
  });

  test("upstream's entry points are intact", async ({ twoInCall: { a, b, server } }, testInfo) => {
    await cardButton(b, "End call").click();
    // After leaving, the channel offers "Join the voice channel". For a text
    // channel with voice (what the fixture creates) that is the call card
    // preview (callCard/VoiceCallCardPreview.tsx:47-54): ChannelHeader's
    // "Join the voice channel" button only shows when the card is not shown
    // (src/interface/channels/ChannelHeader.tsx:140, rtc/state.tsx showCard is
    // true for every TextChannel). Recorded, not asserted.
    await expect(b.getByText("Join the voice channel", { exact: true }).first()).toBeVisible({ timeout: 30_000 });
    const headerButtons = await b.getByRole("button", { name: "Join the voice channel", exact: true }).count();
    testInfo.annotations.push({ type: "header join button", description: `${headerButtons} found` });

    await channelLink(b, server.serverId, server.voiceChannelId).dblclick();
    await expect(cardButton(b, "End call"), "double-clicking the channel joins it").toBeVisible({ timeout: 30_000 });
    await expect(callStatus(b, "Connected")).toBeAttached({ timeout: 30_000 });
    await waitForPeerConnected(b);
    await expect(tiles(a), "A sees B again").toHaveCount(2, { timeout: 30_000 });
  });

  test("the camera toggles and the preview shows it", async ({ twoInCall: { a, b, ca, server } }) => {
    await cardButton(a, "Start camera").click();
    await expect(cardButton(a, "Stop camera")).toBeVisible();
    // The icon is a Material Symbol ligature (ui/utils/Symbol.tsx), VoiceCallCardActions.tsx:140-142;
    // its class names the style (outlined upstream, rounded in Dablo's brand layer).
    await expect(
      cardButton(a, "Stop camera").locator('span[class*="material-symbols-"]'),
      "camera button icon",
    ).toHaveText("videocam");

    await expectMediaFlowing(b, "video");
    await expectTileVideo(b, ca.username, true, "A's tile on B");
    await expect(
      sidebarPreviewIcon(b, server.serverId, server.voiceChannelId, ca.username, "camera_video").first(),
      "B's sidebar preview shows A's camera",
    ).toBeVisible({ timeout: 15_000 });
  });

  test("a camera toggled five times keeps matching tiles", async ({ twoInCall: { a, b, ca } }) => {
    test.setTimeout(300_000);
    for (let cycle = 1; cycle <= 5; cycle++) {
      await cardButton(a, "Start camera").click();
      await expect(cardButton(a, "Stop camera")).toBeVisible();
      await expectTileVideo(b, ca.username, true, `cycle ${cycle}, camera on`);

      await cardButton(a, "Stop camera").click();
      await expect(cardButton(a, "Start camera")).toBeVisible();
      await expectTileVideo(b, ca.username, false, `cycle ${cycle}, camera off`);

      await expect(cameraTileOf(b, ca.username), "one tile for A").toHaveCount(1);
      await expect(tiles(b), "two tiles on B").toHaveCount(2);
    }
  });

  test("a lossy client shows the poor-connection icon", async ({ peerInCall: { a, cb } }) => {
    test.setTimeout(300_000);
    // Shown only while LiveKit rates B poor or lost (callCard/ConnectionQualityIcon.tsx);
    // hidden elements count too, since small tiles may hide the overlay.
    const icon = cameraTileOf(a, cb.username).getByRole("img", { name: "Poor connection", includeHidden: true });
    await expect(icon).toHaveCount(0);
    try {
      await lossyNetwork(30);
      await expect(icon, "B's tile on A should warn within 30 s").toHaveCount(1, { timeout: 30_000 });
      await snapshot(a, "poor-connection");
      await restoreNetwork();
      await expect(icon, "the warning should go within 60 s of restoring").toHaveCount(0, { timeout: 60_000 });
    } finally {
      await restoreNetwork();
    }
  });

  test("call sounds play on the preferred output device", async ({ twoInCall: { a, b, server } }) => {
    // Record every setSinkId call with the element's source; the test device
    // does not exist, so it is answered here instead of by the browser.
    await a.context().addInitScript(() => {
      const w = window as unknown as { __e2eSinks?: { id: string; src: string }[] };
      if (w.__e2eSinks) return;
      const sinks: { id: string; src: string }[] = [];
      w.__e2eSinks = sinks;
      const proto = HTMLMediaElement.prototype as HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> };
      const native = proto.setSinkId;
      if (typeof native !== "function") return;
      proto.setSinkId = function (this: HTMLMediaElement, id: string) {
        sinks.push({ id: String(id), src: this.currentSrc || this.src || "" });
        if (id === "e2e-sink") return Promise.resolve();
        return native.call(this, id);
      };
    });

    // B leaves so that A can be set up and B's join is the event under test.
    await cardButton(b, "End call").click();
    await expect(tiles(a)).toHaveCount(1, { timeout: 30_000 });

    // The voice store lives in IndexedDB (lib/callui.ts): write it while A's
    // app is closed, then reopen. A leaves the call first (navigating away
    // mid-call leaves a stale participant behind), and the pending debounced
    // writes are waited out.
    await cardButton(a, "End call").click();
    await expect(cardButton(a, "End call")).toHaveCount(0);
    await a.waitForTimeout(1_500);
    await patchStoredWhileAppClosed(a, "voice", { preferredAudioOutputDevice: "e2e-sink" });
    await joinVoice(a, server.serverId, server.voiceChannelId);
    await expectStored(a, "voice", (v) => v?.preferredAudioOutputDevice === "e2e-sink", "preference kept");

    // A's own join sound is not the one under test.
    await a.waitForTimeout(2_000);
    await a.evaluate(() => {
      (window as unknown as { __e2eSinks: unknown[] }).__e2eSinks.length = 0;
    });

    await joinVoice(b, server.serverId, server.voiceChannelId);
    const sinks = () =>
      a.evaluate(() => (window as unknown as { __e2eSinks: { id: string; src: string }[] }).__e2eSinks);
    await expect
      .poll(
        // Vite inlines the small .ogg sounds as data: URLs (client/Sounds.tsx
        // imports); LiveKit's own audio elements play a srcObject and have no src.
        async () =>
          (await sinks()).some((s) => s.id === "e2e-sink" && /^data:audio\/ogg|user_join_voice/.test(s.src)),
        { message: "B's join sound on A should be routed to e2e-sink", timeout: 15_000 },
      )
      .toBe(true)
      .catch(async (error: Error) => {
        throw new Error(`${error.message}\nsetSinkId calls on A: ${JSON.stringify(await sinks())}`, { cause: error });
      });
    console.log(`[callui] setSinkId calls on A: ${JSON.stringify(await sinks())}`);
  });

  test("an adaptive-stream viewer resumes video after the pane is shown again", async ({ twoInCall: { a, b } }) => {
    await cardButton(a, "Start camera").click();
    await expect(cardButton(a, "Stop camera")).toBeVisible();
    await expectMediaFlowing(b, "video");

    await cardButton(b, "Hide voice panel").click();
    await expectCardOffScreen(b);
    const hiddenAt = await inboundPackets(b, "video");
    await b.waitForTimeout(10_000);
    console.log(`[callui] inbound video at B while hidden: +${(await inboundPackets(b, "video")) - hiddenAt} packets in 10 s`);

    await showVoicePanelButton(b).click();
    await expectCardInPane(b);
    await expectMediaFlowing(b, "video");
  });
});

test.describe("Firefox", () => {
  test.skip(({ browserName }) => browserName !== "firefox", "Firefox smoke of the split view");

  test("split view renders on Firefox", async ({ twoInCall: { a, b } }) => {
    for (const page of [a, b]) {
      await expectCardInPane(page);
      await expect(tiles(page)).toHaveCount(2);
      await expectTilesInsidePane(page, "every tile should lie inside the top pane");
      const card = await box(callCard(page));
      const chat = await box(bottomPane(page));
      expectInside(card, await box(topPane(page)), "the call card", 2);
      expect(card.y + card.height, "the call sits above the chat").toBeLessThanOrEqual(chat.y + 1);
      await expect(composer(page)).toBeVisible();
    }
    await snapshot(a, "firefox-split-view");
  });
});
