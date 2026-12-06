import type { ScreenShareFrameRate } from "@revolt/state/stores/Voice";

/**
 * A capture source as the desktop app sends it on `screenPicker`
 * (desktop/src/native/screenPicker.ts)
 */
export type ScreenPickerSource = {
  idx: number;
  name: string;
  isFullScreen: boolean;
  /** App icon (windows), or the thumbnail (screens); a data URL */
  image?: string;
  /** Preview of the window or screen; a data URL */
  thumbnail?: string;
};

/**
 * Frame rates the picker offers, the same as the other screen share dialogs
 */
const FRAME_RATES: readonly ScreenShareFrameRate[] = [15, 30, 60];

/**
 * The preview to draw for a source: its thumbnail when the desktop app sent
 * a usable one (an image data URL), nothing otherwise so that the caller
 * falls back to the icon
 * @param source Capture source
 * @returns Image data URL or undefined
 */
export function pickerThumbnail(
  source: Pick<ScreenPickerSource, "thumbnail">,
): string | undefined {
  const thumbnail = source.thumbnail;
  if (typeof thumbnail !== "string") return undefined;
  // "data:image/png;base64," alone is an empty image
  if (!/^data:image\/[a-z0-9.+-]+;base64,.+/i.test(thumbnail)) return undefined;
  return thumbnail;
}

/**
 * Quality button label; motion qualities show the frame rate picked in the
 * dialog, "text" (source at 5 fps) keeps its own
 * @param quality Quality as offered to the dialog
 * @param frameRate Frame rate picked in the dialog
 * @returns Label
 */
export function pickerQualityLabel(
  quality: { name: string; fullName: string },
  frameRate: string | number,
): string {
  return quality.name === "text"
    ? quality.fullName
    : quality.fullName.replace(/\d+FPS$/, `${frameRate}FPS`);
}

/**
 * The frame rate to store from the dialog's control value
 * @param value Control value
 * @param fallback The saved frame rate
 * @returns A frame rate the tiers support
 */
export function pickerFrameRate(
  value: unknown,
  fallback: ScreenShareFrameRate,
): ScreenShareFrameRate {
  const frameRate = Number(value) as ScreenShareFrameRate;
  return FRAME_RATES.includes(frameRate) ? frameRate : fallback;
}
