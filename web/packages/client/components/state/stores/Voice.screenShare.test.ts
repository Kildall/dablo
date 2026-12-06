import { describe, expect, test, vi } from "vitest";

import type { State } from "..";

import { type ScreenShareQualityName, type TypeVoice, Voice } from "./Voice";

/**
 * Build a store whose state holds what `clean` makes of the given partial
 * data, as it does after a reload
 */
function storeWith(input: Partial<TypeVoice>) {
  const cleaned = new Voice({} as State).clean(input);
  return new Voice({
    get: () => cleaned,
    set: vi.fn(),
  } as unknown as State);
}

describe("Voice store: per-user and per-share storage", () => {
  test("volume 0 stays 0", () => {
    expect(
      storeWith({ screenShareVolumes: { u: 0 } }).getScreenShareVolume("u"),
    ).toBe(0);
  });

  test("user volume 0 stays 0", () => {
    expect(storeWith({ userVolumes: { u: 0 } }).getUserVolume("u")).toBe(0);
  });

  test("a share nobody touched is audible", () => {
    expect(storeWith({}).getScreenShareMuted("u")).toBe(false);
  });

  test("an unmuted share is remembered after reload", () => {
    const reloaded = storeWith(
      JSON.parse(JSON.stringify({ screenShareMutes: { u: false } })),
    );
    expect(reloaded.getScreenShareMuted("u")).toBe(false);
    expect(
      new Voice({} as State).clean({ screenShareMutes: { u: false } })
        .screenShareMutes,
    ).toEqual({ u: false });
  });

  test("a muted share stays muted after reload", () => {
    const reloaded = storeWith(
      JSON.parse(JSON.stringify({ screenShareMutes: { u: true } })),
    );
    expect(reloaded.getScreenShareMuted("u")).toBe(true);
  });

  test("non-boolean mutes are dropped", () => {
    const mutes = { a: "yes", b: 1, c: null, d: true };
    const cleaned = new Voice({} as State).clean({
      screenShareMutes: mutes as unknown as Record<string, boolean>,
    });
    expect(cleaned.screenShareMutes).toEqual({ d: true });
  });
});

describe("Voice store: screen-share quality", () => {
  test("frame rate defaults to 30, keeps 60, drops 45", () => {
    const frameRate = (input: Partial<TypeVoice>) =>
      storeWith(input).screenShareFrameRate;

    expect(frameRate({})).toBe(30);
    expect(frameRate({ screenShareFrameRate: 60 })).toBe(60);
    expect(frameRate({ screenShareFrameRate: 45 as never })).toBe(30);
  });

  test("quality names include qhd and uhd after clean", () => {
    const quality = (name: ScreenShareQualityName) =>
      storeWith({ screenShareQuality: name }).screenShareQuality;

    expect(quality("qhd")).toBe("qhd");
    expect(quality("uhd")).toBe("uhd");
  });
});
