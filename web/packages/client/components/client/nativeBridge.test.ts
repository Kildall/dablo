import { afterEach, expect, test, vi } from "vitest";

import {
  flashDesktopFrame,
  pushSupported,
  setDesktopBadge,
} from "./nativeBridge";

afterEach(() => vi.unstubAllGlobals());

test("no native bridge: both calls are silent no-ops", () => {
  vi.stubGlobal("window", {});
  expect(() => {
    setDesktopBadge(3);
    flashDesktopFrame(true);
  }).not.toThrow();
});

test("desktop without flashFrame still gets the badge", () => {
  const setBadgeCount = vi.fn();
  vi.stubGlobal("window", { native: { setBadgeCount } });
  setDesktopBadge(4);
  flashDesktopFrame(true);
  expect(setBadgeCount).toHaveBeenCalledWith(4);
});

test("flashFrame receives start and stop", () => {
  const flashFrame = vi.fn();
  vi.stubGlobal("window", { native: { flashFrame } });
  flashDesktopFrame(true);
  flashDesktopFrame(false);
  expect(flashFrame.mock.calls).toEqual([[true], [false]]);
});

test("push is supported in a browser", () => {
  vi.stubGlobal("window", {});
  expect(pushSupported()).toBe(true);
});

test("push is not supported inside the desktop shell", () => {
  vi.stubGlobal("window", { native: {} });
  expect(pushSupported()).toBe(false);
});
