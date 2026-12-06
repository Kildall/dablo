import {
  ScreenShareCaptureOptions,
  ScreenSharePresets,
  VideoEncoding,
} from "livekit-client";

import type {
  ScreenShareFrameRate,
  ScreenShareQualityName,
} from "@revolt/state/stores/Voice";

export type ScreenShareQuality = Required<
  Pick<ScreenShareCaptureOptions, "contentHint" | "resolution">
> & {
  name: ScreenShareQualityName;
  fullName: string;
  encoding: VideoEncoding;
};

type Qualities = Partial<Record<ScreenShareQualityName, ScreenShareQuality>>;

/**
 * Qualities that follow the chosen frame rate, in the order they are offered
 */
const MOTION_TIERS = [
  { name: "low", label: "720p", width: 1280, height: 720 },
  { name: "high", label: "1080p", width: 1920, height: 1080 },
  { name: "qhd", label: "1440p", width: 2560, height: 1440 },
  { name: "uhd", label: "4K", width: 3840, height: 2160 },
] as const;

type MotionTier = (typeof MOTION_TIERS)[number]["name"];

type Bitrates = Partial<Record<ScreenShareFrameRate, number>>;

/**
 * Max bitrate (bit/s) of each motion tier and frame rate that LiveKit has no
 * screen-share preset for
 */
export const SCREEN_SHARE_BITRATES: Record<MotionTier, Bitrates> = {
  low: { 60: 3_000_000 },
  high: { 60: 8_000_000 },
  qhd: { 15: 4_000_000, 30: 8_000_000, 60: 12_000_000 },
  uhd: { 15: 8_000_000, 30: 15_000_000, 60: 20_000_000 },
};

/**
 * Whether the server's video resolution limit allows the given size; 0 means
 * unlimited
 */
export function limitAllows(
  limit: [number, number],
  width: number,
  height: number,
): boolean {
  return (
    (limit[0] === 0 || limit[0] >= width) &&
    (limit[1] === 0 || limit[1] >= height)
  );
}

/**
 * Encoding of a motion tier: LiveKit's preset for 720p and 1080p at 15 or
 * 30 fps, otherwise the bitrate from the table
 */
function motionEncoding(
  name: MotionTier,
  frameRate: ScreenShareFrameRate,
): VideoEncoding {
  const presets: Partial<Record<string, { encoding: VideoEncoding }>> = {
    low15: ScreenSharePresets.h720fps15,
    low30: ScreenSharePresets.h720fps30,
    high15: ScreenSharePresets.h1080fps15,
    high30: ScreenSharePresets.h1080fps30,
  };

  const preset = presets[`${name}${frameRate}`];
  if (preset) return preset.encoding;

  return {
    maxBitrate: SCREEN_SHARE_BITRATES[name][frameRate]!,
    maxFramerate: frameRate,
  };
}

/**
 * Screen share qualities the server's limit allows. "low" is always offered;
 * "high" and "text" need 1080p, "qhd" 1440p and "uhd" 4K. Every quality but
 * "text" (source at 5 fps) uses the chosen frame rate.
 *
 * Every returned object is new: LiveKit's shared presets are never changed.
 *
 * @param limit The server's video resolution limit, 0 meaning unlimited
 * @param frameRate The frame rate of the motion qualities
 * @returns A partial record of ScreenShareQualityName to ScreenShareQuality
 */
export function buildScreenShareQualities(
  limit: [number, number],
  frameRate: ScreenShareFrameRate,
): Qualities {
  const qualities: Qualities = {};

  for (const tier of MOTION_TIERS) {
    const always = tier.name === "low";
    if (!always && !limitAllows(limit, tier.width, tier.height)) continue;

    qualities[tier.name] = {
      name: tier.name,
      resolution: { width: tier.width, height: tier.height, frameRate },
      fullName: `${tier.label} ${frameRate}FPS`,
      contentHint: "motion",
      encoding: motionEncoding(tier.name, frameRate),
    };
  }

  if (limitAllows(limit, 1920, 1080)) {
    const [width, height] = limit;
    qualities.text = {
      name: "text",
      resolution: {
        width,
        height,
        frameRate: 5,
        // only set when both sides are limited
        aspectRatio: width !== 0 && height !== 0 ? width / height : 0,
      },
      fullName: `Source 5FPS`,
      contentHint: "text",
      encoding: { ...ScreenSharePresets.original.encoding },
    };
  }

  return qualities;
}
