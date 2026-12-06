import type { BrowserContext } from "@playwright/test";

/**
 * Pretend to be the dablo desktop shell. The web client talks to it through
 * `window.native` (components/client/nativeBridge.ts:1-22: setBadgeCount and
 * flashFrame, both optional) and `window.desktopConfig`. Calls that matter to
 * the scenarios are recorded in `window.__nativeCalls` as
 * `{ fn: "setBadgeCount" | "flashFrame", args: unknown[] }`.
 *
 * `document.hasFocus` is forced to false so the client behaves as if the window
 * were in the background (friend request flash, OS notification gate:
 * components/client/FriendNotificationsWorker.tsx:44-53,66).
 *
 * Install before any page of the context loads.
 */
export async function installFakeNative(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const calls: { fn: string; args: unknown[] }[] = [];
    const w = window as unknown as Record<string, unknown>;
    w.__nativeCalls = calls;

    const noop = () => {};
    w.native = {
      versions: {
        node: () => "e2e",
        electron: () => "e2e",
        chrome: () => "e2e",
        desktop: () => "e2e",
      },
      minimise: noop,
      maximise: noop,
      close: noop,
      onceScreenPicker: noop,
      screenPickerCallback: noop,
      setBadgeCount: (n: number) => {
        calls.push({ fn: "setBadgeCount", args: [n] });
      },
      flashFrame: (flash?: boolean) => {
        calls.push({ fn: "flashFrame", args: [flash] });
      },
    };
    w.desktopConfig = {
      get: () => ({ customFrame: false, windowState: { isMaximised: false } }),
      set: noop,
      getAutostart: async () => false,
      setAutostart: async (value: boolean) => value,
    };
    document.hasFocus = () => false;
  });
}

export type NativeCall = { fn: string; args: unknown[] };
