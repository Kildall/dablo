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

/** Wrap `fn` so that only its first call runs; later calls do nothing. */
export function once<A extends unknown[]>(
  fn: (...args: A) => void,
): (...args: A) => void {
  let called = false;
  return (...args) => {
    if (called) return;
    called = true;
    fn(...args);
  };
}

/** A pick held by a PickSlot. */
export type HeldPick = {
  /** Whether the pick is still the one waiting for an answer. */
  isHeld(): boolean;
  /** Take the pick out of the slot without cancelling it (it is answered). */
  release(): void;
};

/**
 * The one screen share request waiting for the page's pick
 *
 * Holding a pick first cancels the one held before it; `cancel` cancels the
 * held pick, if any. A pick is out of the slot before its cancel runs.
 */
export class PickSlot {
  #held: { cancel: () => void } | null = null;

  hold(cancel: () => void): HeldPick {
    const pick = { cancel };
    this.cancel();
    this.#held = pick;
    return {
      isHeld: () => this.#held === pick,
      release: () => {
        if (this.#held === pick) this.#held = null;
      },
    };
  }

  cancel(): void {
    const pick = this.#held;
    this.#held = null;
    pick?.cancel();
  }
}
