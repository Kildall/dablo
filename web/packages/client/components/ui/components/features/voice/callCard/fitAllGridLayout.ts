/**
 * Layout of a grid showing every participant tile at once
 */
export interface FitAllGrid {
  columns: number;
  rows: number;
  tileWidth: number;
  tileHeight: number;
  /** Tiles are too short for the name overlay */
  hideOverlay: boolean;
  /** Tiles are small enough to need compact styling */
  compact: boolean;
}

const OVERLAY_HEIGHT_THRESHOLD = 120;
const COMPACT_WIDTH_THRESHOLD = 100;
const COMPACT_HEIGHT_THRESHOLD = 80;
const MAX_TILE_WIDTH = 480;
const gap = 8;
const padding = 8;

/**
 * Find the 16:9 tile size and column count that fit `count` tiles into a
 * `width` by `height` box with the largest tiles, keeping `padding` around
 * the grid and `gap` between tiles
 *
 * @returns null if there is nothing to lay out
 */
export function computeFitAllGrid(
  width: number,
  height: number,
  count: number,
): FitAllGrid | null {
  const availWidth = width - padding * 2;
  const availHeight = height - padding * 2;
  if (availWidth <= 0 || availHeight <= 0 || count <= 0) return null;

  let best: Omit<FitAllGrid, "hideOverlay" | "compact"> | null = null;

  for (let columns = 1; columns <= count; columns++) {
    const rows = Math.ceil(count / columns);

    let tileWidth = Math.min(
      (availWidth - (columns - 1) * gap) / columns,
      MAX_TILE_WIDTH,
    );
    let tileHeight = (tileWidth * 9) / 16;

    // Too tall: shrink the tiles until every row fits
    if (rows * tileHeight + (rows - 1) * gap > availHeight) {
      tileHeight = (availHeight - (rows - 1) * gap) / rows;
      tileWidth = (tileHeight * 16) / 9;
    }

    if (tileHeight <= 0) continue;

    // On equal area (tiles capped at their maximum width) prefer fewer rows
    const area = tileWidth * tileHeight;
    const bestArea = best ? best.tileWidth * best.tileHeight : 0;
    if (!best || area > bestArea || (area === bestArea && rows < best.rows)) {
      best = { columns, rows, tileWidth, tileHeight };
    }
  }

  if (!best) return null;

  return {
    ...best,
    hideOverlay: best.tileHeight < OVERLAY_HEIGHT_THRESHOLD,
    compact:
      best.tileWidth < COMPACT_WIDTH_THRESHOLD ||
      best.tileHeight < COMPACT_HEIGHT_THRESHOLD ||
      availHeight < OVERLAY_HEIGHT_THRESHOLD,
  };
}
