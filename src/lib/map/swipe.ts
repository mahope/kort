import type { BaseLayer } from "@/types/map";

/**
 * Then/now swipe: a second base map drawn over the left part of the map,
 * up to a draggable vertical divider. The right side is the normal base map,
 * which is also what the PDF prints.
 *
 * It is one MapLibre map, not two synced ones: the left map is an extra
 * raster layer just above the base map, clipped with a WebGL scissor box.
 * One WebGL context, one camera (no sync lag or feedback loops), and
 * overlays, drawings and the print frame stay on top across both halves.
 * Moving the divider only redraws tiles already on the GPU.
 */

/** Base maps that can be the left side: the raster ones that need no coverage lookup. */
export const SWIPE_LEFT_LAYERS = ["historisk_hoeje", "historisk_lave", "dtk25", "ortofoto", "osm"] as const satisfies readonly BaseLayer[];
export type SwipeLeftLayer = (typeof SWIPE_LEFT_LAYERS)[number];

export function isSwipeLeftLayer(layer: string): layer is SwipeLeftLayer {
  return (SWIPE_LEFT_LAYERS as readonly string[]).includes(layer);
}

export interface SwipeState {
  left: SwipeLeftLayer;
  /** Divider position in percent of the map width, 0 (all right map) to 100 (all left map). */
  position: number;
}

export const DEFAULT_SWIPE: SwipeState = { left: "historisk_hoeje", position: 50 };

/** Arrow keys move the divider this many percent; with Shift (and PageUp/PageDown) the larger step. */
export const SWIPE_STEP = 2;
export const SWIPE_BIG_STEP = 10;

export function clampPosition(position: number): number {
  if (!Number.isFinite(position)) return DEFAULT_SWIPE.position;
  return Math.min(100, Math.max(0, position));
}

/** Divider position (percent) for a pointer at `clientX` over a map whose box starts at `left` and is `width` wide. */
export function positionFromPointer(clientX: number, left: number, width: number): number {
  if (!(width > 0)) return DEFAULT_SWIPE.position;
  return clampPosition(((clientX - left) / width) * 100);
}

/** New position after a key press, or null when the key does not move the divider. */
export function positionAfterKey(position: number, key: string, shift = false): number | null {
  const step = shift ? SWIPE_BIG_STEP : SWIPE_STEP;
  switch (key) {
    case "ArrowLeft":
    case "ArrowDown":
      return clampPosition(position - step);
    case "ArrowRight":
    case "ArrowUp":
      return clampPosition(position + step);
    case "PageDown":
      return clampPosition(position - SWIPE_BIG_STEP);
    case "PageUp":
      return clampPosition(position + SWIPE_BIG_STEP);
    case "Home":
      return 0;
    case "End":
      return 100;
    default:
      return null;
  }
}

/**
 * The scissor box (drawing-buffer pixels, origin bottom left, as gl.scissor
 * takes it) that keeps the left map left of the divider. `bufferWidth` and
 * `bufferHeight` are the canvas drawing buffer, so device pixel ratio is
 * already in them.
 */
export function scissorBox(position: number, bufferWidth: number, bufferHeight: number): [number, number, number, number] {
  const width = Math.round((clampPosition(position) / 100) * Math.max(0, bufferWidth));
  return [0, 0, width, Math.max(0, bufferHeight)];
}

/** Rounded for links: whole percent is finer than anyone can drag. */
export function roundPosition(position: number): number {
  return Math.round(clampPosition(position));
}
