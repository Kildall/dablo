import { afterEach, describe, expect, test, vi } from "vitest";

import {
  applyEncodingToParameters,
  applyScreenShareEncoding,
} from "./senderEncoding";
import { fakeScreenShareSender } from "./testing/fakeLivekit";

/**
 * Send parameters of a share published at 720p 30 fps: "q" at half size,
 * then the full-size "h"
 */
const published = (hActive = true) => ({
  encodings: [
    {
      rid: "q",
      active: true,
      scaleResolutionDownBy: 2,
      maxBitrate: 500_000,
      maxFramerate: 30,
    },
    {
      rid: "h",
      active: hActive,
      scaleResolutionDownBy: 1,
      maxBitrate: 2_000_000,
      maxFramerate: 30,
    },
  ],
});

describe("applyEncodingToParameters", () => {
  test("sets the full-size layer and leaves the smaller one to livekit", () => {
    const parameters = published();
    const encoding = { maxBitrate: 8_000_000, maxFramerate: 60 };

    expect(applyEncodingToParameters(parameters, encoding, false)).toBe(true);
    expect(parameters.encodings[1]).toEqual({
      rid: "h",
      active: true,
      scaleResolutionDownBy: 1,
      maxBitrate: 8_000_000,
      maxFramerate: 60,
    });
    expect(parameters.encodings[0]).toEqual(published().encodings[0]);
  });

  test("a frame-rate-only change reaches the full-size layer", () => {
    const parameters = published();
    const encoding = { maxBitrate: 2_000_000, maxFramerate: 15 };

    expect(applyEncodingToParameters(parameters, encoding, false)).toBe(true);
    expect(parameters.encodings[1].maxFramerate).toBe(15);
  });

  test("also sets a full-size layer dynacast has paused", () => {
    const parameters = published(false);
    const encoding = { maxBitrate: 12_000_000, maxFramerate: 60 };

    expect(applyEncodingToParameters(parameters, encoding, false)).toBe(true);
    expect(parameters.encodings[1]).toMatchObject({
      active: false,
      maxBitrate: 12_000_000,
      maxFramerate: 60,
    });
  });

  test("leaves a paused layer alone on Firefox", () => {
    const parameters = published(false);
    const encoding = { maxBitrate: 12_000_000, maxFramerate: 60 };

    expect(applyEncodingToParameters(parameters, encoding, true)).toBe(false);
    expect(parameters).toEqual(published(false));
  });

  test("sets a single encoding", () => {
    const parameters = { encodings: [{ maxBitrate: 2_000_000 }] };
    const encoding = { maxBitrate: 3_000_000, maxFramerate: 60 };

    expect(applyEncodingToParameters(parameters, encoding, false)).toBe(true);
    expect(parameters.encodings).toEqual([encoding]);
  });

  test("reports no change when the layer already has the encoding", () => {
    const parameters = published();
    const encoding = { maxBitrate: 2_000_000, maxFramerate: 30 };

    expect(applyEncodingToParameters(parameters, encoding, false)).toBe(false);
    expect(parameters).toEqual(published());
  });

  test("does nothing without encodings", () => {
    const encoding = { maxBitrate: 2_000_000, maxFramerate: 30 };
    const empty = { encodings: [] };

    expect(applyEncodingToParameters(empty, encoding, false)).toBe(false);
    expect(applyEncodingToParameters({}, encoding, false)).toBe(false);
  });
});

describe("applyScreenShareEncoding", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("sets the sender's full-size layer", async () => {
    const sender = fakeScreenShareSender();
    const track = { sender: sender as never };
    const encoding = { maxBitrate: 20_000_000, maxFramerate: 60 };

    expect(await applyScreenShareEncoding(track, encoding)).toBe(true);
    expect(sender.setParameters).toHaveBeenCalledTimes(1);
    expect(sender.encodings()[1]).toMatchObject(encoding);
  });

  test("leaves a sender that already has the encoding alone", async () => {
    const sender = fakeScreenShareSender();
    const track = { sender: sender as never };
    const encoding = { maxBitrate: 2_000_000, maxFramerate: 30 };

    expect(await applyScreenShareEncoding(track, encoding)).toBe(false);
    expect(sender.setParameters).not.toHaveBeenCalled();
  });

  test("tolerates a track without a sender", async () => {
    const encoding = { maxBitrate: 2_000_000, maxFramerate: 30 };

    expect(await applyScreenShareEncoding({}, encoding)).toBe(false);
  });

  test("logs a sender refusing the parameters instead of throwing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const sender = fakeScreenShareSender();
    sender.setParameters.mockRejectedValueOnce(new Error("refused"));
    const track = { sender: sender as never };
    const encoding = { maxBitrate: 20_000_000, maxFramerate: 60 };

    expect(await applyScreenShareEncoding(track, encoding)).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
