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
 * With `notifications`, `window.Notification` is replaced by a stub whose
 * permission is already granted, so the client's first click after load turns the
 * desktop-notifications setting to "allowed" (components/client/
 * NotificationsController.ts, initNotifications) without a browser prompt. The
 * frame flash and the OS notification both need that setting
 * (shouldAlertDesktop in components/client/friendNotifications.ts). Each
 * notification is recorded as `{ fn: "Notification", args: [title] }`.
 *
 * Install before any page of the context loads.
 */
export async function installFakeNative(
  context: BrowserContext,
  opts: { notifications?: boolean } = {},
): Promise<void> {
  await context.addInitScript((notifications) => {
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

    if (notifications) {
      class FakeNotification {
        static permission = "granted";
        static requestPermission = async () => "granted";
        constructor(title: string) {
          calls.push({ fn: "Notification", args: [title] });
        }
        addEventListener() {}
        removeEventListener() {}
        close() {}
      }
      w.Notification = FakeNotification;
    }
  }, opts.notifications === true);
}

export type NativeCall = { fn: string; args: unknown[] };
