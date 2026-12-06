/**
 * Layout section holding whether the voice panel (the call above the chat)
 * is shown; visible by default
 */
export const VOICE_PANEL_SECTION = "VOICE_PANEL";

/**
 * Layout section holding whether the text chat below the call is shown;
 * visible by default
 */
export const TEXT_PANEL_SECTION = "TEXT_PANEL";

/**
 * Layout panel size holding the share of the call in the split view
 */
export const SPLIT_RATIO_ID = "VOICE_TEXT_DIVIDER";

/**
 * Share of the split view given to the call until the user moves the divider
 */
export const DEFAULT_SPLIT_RATIO = 0.4;

/**
 * Smallest height of the call pane, in pixels
 */
export const MIN_TOP_PX = 130;

/**
 * Smallest height of the chat pane, in pixels
 */
export const MIN_BOTTOM_PX = 120;

/**
 * Keep a split ratio within what leaves both panes at least their minimum
 * height; if the container cannot fit both, the top pane gets its minimum
 */
export function clampRatio(
  ratio: number,
  containerPx: number,
  minTopPx: number,
  minBottomPx: number,
): number {
  if (!(containerPx > 0)) return ratio;

  const min = Math.min(1, minTopPx / containerPx);
  const max = 1 - minBottomPx / containerPx;
  if (max < min) return min;

  return Math.min(max, Math.max(min, ratio));
}

/**
 * Split ratio for a pointer at `clientY` over a container
 */
export function ratioFromPointer(
  clientY: number,
  rect: { top: number; height: number },
  minTopPx: number,
  minBottomPx: number,
): number {
  if (!(rect.height > 0)) return DEFAULT_SPLIT_RATIO;

  return clampRatio(
    (clientY - rect.top) / rect.height,
    rect.height,
    minTopPx,
    minBottomPx,
  );
}

/**
 * Whether a panel may be hidden: one of the two always stays visible
 */
export function canHidePanel(
  panel: "voice" | "text",
  visible: { voice: boolean; text: boolean },
): boolean {
  return panel === "voice" ? visible.text : visible.voice;
}
