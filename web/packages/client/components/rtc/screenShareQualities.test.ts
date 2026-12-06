import { describe, expect, test, vi } from "vitest";

import { ScreenSharePresets } from "livekit-client";

import { buildScreenShareQualities } from "./screenShareQualities";

vi.mock("livekit-client", async () => {
  const { livekitClientMock } = await import("./testing/fakeLivekit");
  return livekitClientMock;
});

describe("buildScreenShareQualities", () => {
  test.each<[[number, number], string[]]>([
    [[1280, 720], ["low"]],
    [
      [1920, 1080],
      ["low", "high", "text"],
    ],
    [
      [2560, 1440],
      ["low", "high", "qhd", "text"],
    ],
    [
      [3840, 2160],
      ["low", "high", "qhd", "uhd", "text"],
    ],
    [
      [0, 0],
      ["low", "high", "qhd", "uhd", "text"],
    ],
  ])("limit %j offers %j", (limit, names) => {
    const offered = Object.keys(buildScreenShareQualities(limit, 30));
    expect(offered.sort()).toEqual([...names].sort());
  });

  test("60 fps uses the table on every motion tier; text stays 5 fps", () => {
    const q = buildScreenShareQualities([0, 0], 60);

    expect(q.low!.encoding).toEqual({
      maxBitrate: 3_000_000,
      maxFramerate: 60,
    });
    expect(q.high!.encoding).toEqual({
      maxBitrate: 8_000_000,
      maxFramerate: 60,
    });
    expect(q.qhd!.encoding).toEqual({
      maxBitrate: 12_000_000,
      maxFramerate: 60,
    });
    expect(q.uhd!.encoding).toEqual({
      maxBitrate: 20_000_000,
      maxFramerate: 60,
    });

    expect(q.low!.resolution.frameRate).toBe(60);
    expect(q.uhd!.resolution.frameRate).toBe(60);
    expect(q.text!.resolution.frameRate).toBe(5);
    expect(q.text!.contentHint).toBe("text");
  });

  test("720p and 1080p at 15/30 fps use LiveKit's presets", () => {
    const at15 = buildScreenShareQualities([0, 0], 15);
    const at30 = buildScreenShareQualities([0, 0], 30);

    expect(at15.low!.encoding).toBe(ScreenSharePresets.h720fps15.encoding);
    expect(at30.low!.encoding).toBe(ScreenSharePresets.h720fps30.encoding);
    expect(at15.high!.encoding).toBe(ScreenSharePresets.h1080fps15.encoding);
    expect(at30.high!.encoding).toBe(ScreenSharePresets.h1080fps30.encoding);
  });

  test("does not mutate ScreenSharePresets", () => {
    const before = structuredClone(ScreenSharePresets.original.resolution);
    const encoding = structuredClone(ScreenSharePresets.original.encoding);

    buildScreenShareQualities([1920, 1080], 30);
    buildScreenShareQualities([3840, 2160], 60);

    expect(ScreenSharePresets.original.resolution).toEqual(before);
    expect(ScreenSharePresets.original.encoding).toEqual(encoding);
  });

  test("text matches the limit and its aspect ratio; 0 when unlimited", () => {
    const limited = buildScreenShareQualities([2560, 1440], 30).text!;
    const unlimited = buildScreenShareQualities([0, 0], 30).text!;
    const wide = buildScreenShareQualities([2560, 0], 30).text!;

    expect(limited.resolution).toEqual({
      width: 2560,
      height: 1440,
      frameRate: 5,
      aspectRatio: 2560 / 1440,
    });
    expect(unlimited.resolution).toEqual({
      width: 0,
      height: 0,
      frameRate: 5,
      aspectRatio: 0,
    });
    expect(wide.resolution.aspectRatio).toBe(0);
  });
});
