import type { VideoEncoding } from "livekit-client";

export type ScreenShareResolution =
  | "720p"
  | "1080p"
  | "1440p"
  | "4k"
  | "source";

export type ScreenShareFrameRate = 5 | 15 | 30 | 60;

export const RESOLUTIONS: Record<
  Exclude<ScreenShareResolution, "source">,
  { width: number; height: number }
> = {
  "720p": { width: 1280, height: 720 },
  "1080p": { width: 1920, height: 1080 },
  "1440p": { width: 2560, height: 1440 },
  "4k": { width: 3840, height: 2160 },
};

export const RESOLUTION_ORDER: Exclude<ScreenShareResolution, "source">[] = [
  "720p",
  "1080p",
  "1440p",
  "4k",
];

export const BITRATES: Record<string, number> = {
  "720p_5": 500_000,
  "720p_15": 1_000_000,
  "720p_30": 1_500_000,
  "720p_60": 2_500_000,
  "1080p_5": 1_000_000,
  "1080p_15": 2_000_000,
  "1080p_30": 3_000_000,
  "1080p_60": 5_000_000,
  "1440p_5": 2_000_000,
  "1440p_15": 3_500_000,
  "1440p_30": 5_000_000,
  "1440p_60": 8_000_000,
  "4k_5": 4_000_000,
  "4k_15": 7_000_000,
  "4k_30": 10_000_000,
  "4k_60": 16_000_000,
  source_5: 2_000_000,
  source_15: 3_500_000,
  source_30: 5_000_000,
  source_60: 8_000_000,
};

/**
 * Returns resolutions available for the given native screen height,
 * filtered to those that do not exceed it, plus "source" appended at the end.
 */
export function getAvailableResolutions(
  nativeHeight: number,
): ScreenShareResolution[] {
  const fixed = RESOLUTION_ORDER.filter(
    (key) => RESOLUTIONS[key].height <= nativeHeight,
  );
  return [...fixed, "source"];
}

/**
 * Returns a LiveKit-compatible screen share preset for the given resolution and frame rate.
 */
export function getScreenSharePreset(
  resolution: ScreenShareResolution,
  frameRate: ScreenShareFrameRate,
): { encoding: VideoEncoding; width?: number; height?: number } {
  const key = `${resolution}_${frameRate}`;
  const maxBitrate = BITRATES[key];

  const encoding: VideoEncoding = {
    maxBitrate,
    maxFramerate: frameRate,
  };

  if (resolution === "source") {
    return { encoding };
  }

  const { width, height } = RESOLUTIONS[resolution];
  return { encoding, width, height };
}
