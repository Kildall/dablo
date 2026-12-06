export type ImageLike = {
  isEmpty(): boolean;
  getAspectRatio(): number;
  resize(o: { width?: number; height?: number }): ImageLike;
  toDataURL(): string;
};

export type PickerSource = {
  idx: number;
  name: string;
  isFullScreen: boolean;
  image?: string;
  thumbnail?: string;
};

/** Thumbnail size to request from desktopCapturer.getSources. */
export const THUMBNAIL_SIZE = { width: 320, height: 180 } as const;

const WIDE = { width: 256 };
const TALL = { height: 256 };

export function toPickerSources(
  sources: {
    id: string;
    name: string;
    appIcon?: ImageLike | null;
    thumbnail?: ImageLike | null;
  }[],
): PickerSource[] {
  return sources.map((source, idx) => {
    const thumb =
      source.thumbnail && !source.thumbnail.isEmpty()
        ? source.thumbnail.toDataURL()
        : undefined;
    const icon = source.appIcon;
    const size = icon && icon.getAspectRatio() > 1 ? WIDE : TALL;
    const image = icon ? icon.resize(size).toDataURL() : thumb;
    const out: PickerSource = {
      idx,
      name: source.name,
      isFullScreen: source.id.startsWith("screen"),
    };
    if (image !== undefined) out.image = image;
    if (thumb !== undefined) out.thumbnail = thumb;
    return out;
  });
}

/** Validate the renderer's pick; null when it is not a source index. */
export function resolvePick(
  idx: unknown,
  audio: unknown,
  count: number,
): { idx: number; audio: boolean } | null {
  if (typeof idx !== "number" || !Number.isInteger(idx)) return null;
  if (idx < 0 || idx >= count) return null;
  return { idx, audio: audio === true };
}
