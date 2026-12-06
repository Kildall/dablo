import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * Call UI helpers (plan 3, Task 17): the split view, the call card, tiles and
 * the app's persisted state. Selector sources are cited as file:line relative
 * to web/packages/client/components/ (ui/ = ui/components/).
 */

export type Box = { x: number; y: number; width: number; height: number };

/**
 * Screenshot of `page` named `<name>.png` in the test's output directory,
 * attached to the report (Task 17 step 6 reviews these).
 */
export async function snapshot(page: Page, name: string): Promise<void> {
  const info = test.info();
  const path = info.outputPath(`${name}.png`);
  await page.screenshot({ path });
  await info.attach(name, { path, contentType: "image/png" });
}

/** A visible element's bounding box; fails when it has none. */
export async function box(locator: Locator): Promise<Box> {
  const b = await locator.boundingBox();
  if (!b) throw new Error(`no bounding box for ${locator}`);
  return b;
}

/**
 * The divider: role "separator", aria-label "Resize call and chat"
 * (ui/layout/SplitPanel.tsx:117-133). Rendered only while both panes show.
 */
export function separator(page: Page): Locator {
  return page.getByRole("separator", { name: "Resize call and chat" });
}

/** The panes: data-split-pane="top" | "bottom" (ui/layout/SplitPanel.tsx:105-145). */
export function topPane(page: Page): Locator {
  return page.locator('[data-split-pane="top"]');
}

export function bottomPane(page: Page): Locator {
  return page.locator('[data-split-pane="bottom"]');
}

/**
 * The <main> holding the split view (src/interface/channels/text/TextChannel.tsx
 * `<main class={main()}>`); in the "expanded" layout the card takes its rect
 * (ui/features/voice/callCard/VoiceCallCard.tsx:120-128, parentRect of the mount).
 */
export function splitMain(page: Page): Locator {
  return page.locator("main").filter({ has: topPane(page) });
}

/**
 * The floating call card: the element positioned by VoiceCallCardContext
 * (ui/features/voice/callCard/VoiceCallCard.tsx:208-228), the child of the
 * Portal's container div in #floating. Dialogs and tooltips also portal into
 * #floating, so it is the one holding "End call" (VoiceCallCardActions.tsx:174-186).
 * Only valid while in a call.
 */
export function callCard(page: Page): Locator {
  return page
    .locator("#floating > div > div")
    .filter({ has: page.getByRole("button", { name: "End call", exact: true }) });
}

/** A call-card button by exact accessible name (tooltip -> aria-label, ui/directives/floating.ts:232-235). */
export function cardButton(page: Page, name: string): Locator {
  return page.locator("#floating").getByRole("button", { name, exact: true });
}

/**
 * The fullscreen toggle (callCard/VoiceCallCardActiveRoom.tsx:86-97) has no
 * tooltip and its Symbol is aria-hidden (ui/utils/Symbol.tsx), so it has no
 * accessible name: it is found by its icon ligature, "fullscreen" or
 * "fullscreen_exit". "close_fullscreen" (the expanded-layout icon) does not match.
 */
export function fullscreenButton(page: Page, state: "enter" | "exit"): Locator {
  const icon = state === "enter" ? /^fullscreen$/ : /^fullscreen_exit$/;
  return page.locator("#floating button").filter({ hasText: icon });
}

/** "Show voice panel" in the channel header (ui/features/voice/split/PanelToggleButtons.tsx:83-110). */
export function showVoicePanelButton(page: Page): Locator {
  return page.getByRole("button", { name: "Show voice panel", exact: true });
}

/** "Hide Others"/"Show Others", shown only in the focused view (callCard/VoiceCallCardActiveRoom.tsx:142-165). */
export function hideOthersButton(page: Page): Locator {
  return cardButton(page, "Hide Others");
}

/** Participant tiles: class "vc_tile" (callCard/ParticipantTile.tsx:101). */
export function tiles(page: Page): Locator {
  return page.locator("#floating .vc_tile");
}

/** Camera (placeholder) tiles only: screen-share tiles add "group". */
export function cameraTiles(page: Page): Locator {
  return page.locator("#floating .vc_tile:not(.group)");
}

/** A participant's camera tile; the overlay shows the username (ParticipantTile.tsx:155). */
export function cameraTileOf(page: Page, username: string): Locator {
  return cameraTiles(page).filter({ hasText: username });
}

/**
 * The fit-all grid used while the card fills the split pane
 * (callCard/FitAllGrid.tsx:33-48): the only call grid with an inline
 * grid-template-columns.
 */
export function fitAllGrid(page: Page): Locator {
  return page.locator('#floating [style*="grid-template-columns"]');
}

/**
 * The composer's editor: CodeMirror's contenteditable `.cm-content`
 * (ui/features/texteditor/TextEditor2.tsx:125-135), in the bottom pane.
 */
export function composer(page: Page): Locator {
  return bottomPane(page).locator(".cm-content");
}

/**
 * The voice channel's entry in the server sidebar: a MenuButton rendered as
 * <a href="/server/:server/channel/:channel"> (src/interface/navigation/channels/
 * ServerSidebar.tsx:579-653, ui/design/MenuButton.tsx), with onDblClick joining.
 */
export function channelLink(page: Page, serverId: string, channelId: string): Locator {
  return page.locator(`a[href="/server/${serverId}/channel/${channelId}"]`);
}

/**
 * A participant row of the sidebar voice preview below the channel entry
 * (ServerSidebar.tsx:655 VoiceChannelPreview, ui/features/voice/
 * VoiceChannelPreview.tsx:148-171), holding `icon` as a Material Symbol
 * ligature from VoiceStatefulUserIcons.tsx ("camera_video", "mic_off",
 * "screen_share", "headset_off").
 */
export function sidebarPreviewIcon(
  page: Page,
  serverId: string,
  channelId: string,
  username: string,
  icon: string,
): Locator {
  return channelLink(page, serverId, channelId)
    .locator("xpath=..")
    .locator("div")
    .filter({ hasText: username })
    .filter({ has: page.locator("span", { hasText: new RegExp(`^${icon}$`) }) });
}

/** Height share of the top pane: top / (top + bottom). */
export async function splitRatio(page: Page): Promise<number> {
  const top = await box(topPane(page));
  const bottom = await box(bottomPane(page));
  return top.height / (top.height + bottom.height);
}

/** aria-valuenow of the divider: the ratio in whole percent. */
export async function separatorValue(page: Page): Promise<number> {
  return Number(await separator(page).getAttribute("aria-valuenow"));
}

/**
 * Drag the divider with the mouse to `clientY`. SplitPanel captures the
 * pointer on pointerdown (SplitPanel.tsx:53-65), so the moves reach it wherever
 * the mouse goes.
 */
export async function dragDividerTo(page: Page, clientY: number): Promise<void> {
  await separator(page).hover();
  const b = await box(separator(page));
  const x = b.x + b.width / 2;
  await page.mouse.move(x, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, clientY, { steps: 10 });
  await page.mouse.up();
}

/** Drag the divider by `dy` pixels with the mouse. */
export async function dragDivider(page: Page, dy: number): Promise<void> {
  const b = await box(separator(page));
  await dragDividerTo(page, b.y + b.height / 2 + dy);
}

/**
 * Drag the divider with a synthetic touch pointer. SplitPanel listens on the
 * separator itself and ignores a pointerdown while a drag is active
 * (SplitPanel.tsx:53-87); setPointerCapture throws for synthetic pointers and
 * is caught there, so every event goes to the separator, with one pointerId,
 * and the pointerup is always sent.
 */
export async function touchDragDivider(page: Page, dy: number): Promise<void> {
  await separator(page).evaluate(async (el, delta) => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const init = { pointerId: 41, pointerType: "touch", isPrimary: true, bubbles: true, cancelable: true, composed: true };
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    el.dispatchEvent(new PointerEvent("pointerdown", { ...init, clientX: x, clientY: y, button: 0, buttons: 1 }));
    try {
      for (let step = 1; step <= 5; step++) {
        await frame();
        el.dispatchEvent(
          new PointerEvent("pointermove", { ...init, clientX: x, clientY: y + (delta * step) / 5, button: -1, buttons: 1 }),
        );
      }
      await frame();
    } finally {
      el.dispatchEvent(new PointerEvent("pointerup", { ...init, clientX: x, clientY: y + delta, button: 0, buttons: 0 }));
    }
  }, dy);
}

/** Pass when `inner` lies within `outer`, `tolerance` px allowed on each side. */
export function expectInside(inner: Box, outer: Box, what: string, tolerance = 1): void {
  const ok =
    inner.x >= outer.x - tolerance &&
    inner.y >= outer.y - tolerance &&
    inner.x + inner.width <= outer.x + outer.width + tolerance &&
    inner.y + inner.height <= outer.y + outer.height + tolerance;
  expect(ok, `${what}: ${JSON.stringify(inner)} should lie inside ${JSON.stringify(outer)}`).toBe(true);
}

/** Whether two boxes match within `tolerance` px on every edge. */
export function sameBox(a: Box, b: Box, tolerance = 2): boolean {
  return (
    Math.abs(a.x - b.x) <= tolerance &&
    Math.abs(a.y - b.y) <= tolerance &&
    Math.abs(a.width - b.width) <= tolerance &&
    Math.abs(a.height - b.height) <= tolerance
  );
}

/**
 * Wait until the call card's box matches `target()` (the card moves with a
 * 0.3 s CSS transition, VoiceCallCard.tsx:242).
 */
export async function expectCardBox(page: Page, target: () => Promise<Box>, what: string, timeout = 10_000): Promise<void> {
  let last = "";
  await expect
    .poll(
      async () => {
        const card = await callCard(page).boundingBox();
        const want = await target();
        last = `card ${JSON.stringify(card)} vs ${JSON.stringify(want)}`;
        return card !== null && sameBox(card, want);
      },
      { message: `${what} (${last})`, timeout, intervals: [250] },
    )
    .toBe(true)
    .catch((error: Error) => {
      throw new Error(`${error.message}\nlast: ${last}`, { cause: error });
    });
}

/**
 * The card fills the split view's top pane, which shows with its divider
 * (VoiceCallCard.tsx:129-138 `inPane`, VoiceSplitView.tsx:36-66).
 */
export async function expectCardInPane(page: Page, timeout = 10_000): Promise<void> {
  await expect(topPane(page), "the top pane should show").toBeVisible({ timeout });
  await expect(separator(page), "the divider should show").toBeVisible();
  await expectCardBox(page, () => box(topPane(page)), "the call card should fill the top pane", timeout);
}

/** The card was moved off-screen to the right (VoiceCallCard.tsx:148-153). */
export async function expectCardOffScreen(page: Page, timeout = 10_000): Promise<void> {
  const width = page.viewportSize()?.width ?? (await page.evaluate(() => innerWidth));
  await expect
    .poll(async () => (await callCard(page).boundingBox())?.x ?? -1, {
      message: `the call card should move off-screen (x >= ${width})`,
      timeout,
      intervals: [250],
    })
    .toBeGreaterThanOrEqual(width);
}

/**
 * Persisted app state. Stores are written to IndexedDB through localforage
 * (state/index.tsx): database "localforage", one object store per signed-in
 * user named "@<userId>" for the per-user stores ("voice", "layout", ...), the
 * value under the store key (state/stores/Voice.ts `super(state, "voice")`,
 * Layout.ts `super(state, "layout")`). Writes are debounced by 1200 ms
 * (DISK_WRITE_WAIT_MS, state/index.tsx:49,185-195) and not flushed on unload,
 * so a reload right after a change must first wait for the write to land
 * (expectStored). Only "auth" is mirrored to localStorage.
 */
export type StoreKey = "voice" | "layout";

/** The signed-in user's id, from the localStorage "auth" mirror (state/stores/Auth.ts Session.userId). */
export async function pageUserId(page: Page): Promise<string> {
  const id = await page.evaluate(() => {
    try {
      const auth = JSON.parse(localStorage.getItem("auth") ?? "null") as { session?: { userId?: string } } | null;
      return auth?.session?.userId ?? null;
    } catch {
      return null;
    }
  });
  if (!id) throw new Error("no signed-in session in localStorage auth");
  return id;
}

/** The stored value of a per-user store, or null. Opens and closes its own connection. */
export async function readStored(page: Page, key: StoreKey): Promise<Record<string, unknown> | null> {
  return page.evaluate(async (storeKey) => {
    const auth = JSON.parse(localStorage.getItem("auth") ?? "null") as { session?: { userId?: string } } | null;
    const userId = auth?.session?.userId;
    if (!userId) return null;
    const storeName = `@${userId}`;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("localforage");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      if (!db.objectStoreNames.contains(storeName)) return null;
      return await new Promise<Record<string, unknown> | null>((resolve, reject) => {
        const request = db.transaction(storeName, "readonly").objectStore(storeName).get(storeKey);
        request.onsuccess = () => resolve((request.result as Record<string, unknown> | undefined) ?? null);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  }, key);
}

/** Wait until the stored value satisfies `check` (the debounced write landed). */
export async function expectStored(
  page: Page,
  key: StoreKey,
  check: (value: Record<string, unknown> | null) => boolean,
  what: string,
  timeout = 10_000,
): Promise<void> {
  let last: unknown = null;
  await expect
    .poll(
      async () => {
        last = await readStored(page, key);
        return check(last as Record<string, unknown> | null);
      },
      { message: `stored "${key}" should satisfy: ${what}`, timeout, intervals: [300] },
    )
    .toBe(true)
    .catch((error: Error) => {
      throw new Error(`${error.message}\nlast stored ${key}: ${JSON.stringify(last)}`, { cause: error });
    });
}

/**
 * Merge `patch` into a per-user store while the app is not running, so no
 * pending debounced write of the app can overwrite it: like login() in
 * lib/session.ts, this loads a blank same-origin page served by a route, writes
 * IndexedDB there and leaves the page on it. Navigate back to the app afterwards;
 * it hydrates the patched value (state/index.tsx hydrate -> store.clean).
 * Call it at least 1.5 s after the app last changed this store.
 */
export async function patchStoredWhileAppClosed(
  page: Page,
  key: StoreKey,
  patch: Record<string, unknown>,
): Promise<void> {
  const blank = "**/__e2e__/blank";
  await page.route(blank, (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>e2e</title>" }),
  );
  try {
    await page.goto("/__e2e__/blank");
    await page.evaluate(
      async ({ storeKey, values }) => {
        const auth = JSON.parse(localStorage.getItem("auth") ?? "null") as { session?: { userId?: string } } | null;
        const userId = auth?.session?.userId;
        if (!userId) throw new Error("no signed-in session in localStorage auth");
        const storeName = `@${userId}`;
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open("localforage");
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        try {
          if (!db.objectStoreNames.contains(storeName)) {
            throw new Error(`IndexedDB localforage has no object store ${storeName}`);
          }
          await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(storeName, "readwrite");
            const store = tx.objectStore(storeName);
            const get = store.get(storeKey);
            get.onsuccess = () => {
              const current = (get.result as Record<string, unknown> | undefined) ?? {};
              store.put({ ...current, ...values }, storeKey);
            };
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error ?? new Error("transaction aborted"));
          });
        } finally {
          db.close();
        }
      },
      { storeKey: key, values: patch },
    );
  } finally {
    await page.unroute(blank);
  }
}
