import type { SheetPosition } from "@/stores/uiStore";

// Heights live in CSS (globals.css: --sheet-min/mid/max) so the first server
// render already has the final layout; these mirror them for JS.
// 108px fit exactly the drag handle + "Download PDF" footer; the print
// summary line added above that button needs the extra room.
export const SNAP_MIN_PX = 136;
const SNAP_MID_FRAC = 0.4;
const SNAP_MAX_FRAC = 0.6;

/** True when the settings are a bottom sheet (below md), not a sidebar. */
export function isSheetLayout(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && !window.matchMedia("(min-width: 768px)").matches;
}

/** Height in px the sheet covers at a snap position (0 when it is a sidebar). */
export function sheetHeightPx(position: SheetPosition, viewportHeight: number): number {
  const touchMin = typeof document === "undefined" ? 0 :
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--sheet-touch-min")) || 0;
  const min = Math.max(SNAP_MIN_PX, touchMin);
  if (position === "min") return min;
  const fraction = position === "mid" ? SNAP_MID_FRAC : SNAP_MAX_FRAC;
  return Math.max(min + openSheetSpace(position), Math.round(viewportHeight * fraction));
}

// Leave room for a full touch target and the scroll area's bottom padding.
export function openSheetSpace(position: Exclude<SheetPosition, "min">): number {
  return position === "mid" ? 44 + 16 : 2 * 44 + 16;
}
