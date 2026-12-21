/**
 * Our own icons for the Friluftsliv layers: a white glyph on a coloured,
 * rounded square (lean-to, flame, tent, drop, WC, P, paw). A facility that is
 * closed today (out of season) gets the same glyph on grey with a red slash.
 *
 * Drawn on demand by the map's missing-image resolver (see mapIcons.ts), at
 * RATIO times their CSS size so they stay sharp in a 300 dpi PDF.
 */
import type { UdeKindId } from "@/lib/ude/kinds";

export const UDE_ICON_PREFIX = "ude-";
export const UDE_ICON_RATIO = 4;
/** CSS pixels at icon-size 1. */
export const UDE_ICON_SIZE = 20;

type Glyph = "leanto" | "flame" | "tent" | "drop" | "wc" | "p" | "paw";

const ICONS: Partial<Record<UdeKindId, { glyph: Glyph; color: string }>> = {
  shelter: { glyph: "leanto", color: "#2e6b3a" },
  baalplads: { glyph: "flame", color: "#c2491d" },
  lejrplads: { glyph: "tent", color: "#2e6b3a" },
  friteltning: { glyph: "tent", color: "#5d8c2a" },
  drikkevand: { glyph: "drop", color: "#1d6fb8" },
  toilet: { glyph: "wc", color: "#5b5f66" },
  parkering: { glyph: "p", color: "#1d4f91" },
  hundeskov: { glyph: "paw", color: "#8a5a2b" },
};

/** Area colours (fill and outline) for the kinds drawn as areas. */
export const UDE_AREA_COLORS: Partial<Record<UdeKindId, string>> = {
  statsnatur: "#2e7d32",
  militaer: "#b3261e",
  friteltning: "#5d8c2a",
  hundeskov: "#8a5a2b",
};

const CLOSED_GREY = "#8c8f94";
const CLOSED_RED = "#d0021b";

export function udeHasIcon(kind: UdeKindId): boolean {
  return kind in ICONS;
}

/** `ude-shelter` or `ude-shelter-closed`. */
export function udeIconId(kind: UdeKindId, closed = false): string {
  return `${UDE_ICON_PREFIX}${kind}${closed ? "-closed" : ""}`;
}

export function parseUdeIconId(id: string): { kind: UdeKindId; closed: boolean } | null {
  if (!id.startsWith(UDE_ICON_PREFIX)) return null;
  let rest = id.slice(UDE_ICON_PREFIX.length);
  const closed = rest.endsWith("-closed");
  if (closed) rest = rest.slice(0, -"-closed".length);
  return rest in ICONS ? { kind: rest as UdeKindId, closed } : null;
}

type Ctx = CanvasRenderingContext2D;

function roundedSquare(ctx: Ctx, s: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(r + 1, 1);
  ctx.arcTo(s - 1, 1, s - 1, s - 1, r);
  ctx.arcTo(s - 1, s - 1, 1, s - 1, r);
  ctx.arcTo(1, s - 1, 1, 1, r);
  ctx.arcTo(1, 1, s - 1, 1, r);
  ctx.closePath();
}

function glyph(ctx: Ctx, g: Glyph) {
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#ffffff";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  switch (g) {
    case "leanto": // a roof sloping to the ground, open at the front, on a ground line
      ctx.beginPath();
      ctx.moveTo(4, 15);
      ctx.lineTo(14.5, 5);
      ctx.lineTo(16, 5);
      ctx.lineTo(16, 15);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(3, 15.8);
      ctx.lineTo(17, 15.8);
      ctx.stroke();
      break;
    case "flame":
      ctx.beginPath();
      ctx.moveTo(10, 3.5);
      ctx.bezierCurveTo(13.5, 7, 15.5, 9.5, 14.5, 12.8);
      ctx.bezierCurveTo(13.8, 15.3, 11.8, 16.5, 10, 16.5);
      ctx.bezierCurveTo(8.2, 16.5, 6.2, 15.3, 5.5, 12.8);
      ctx.bezierCurveTo(4.9, 10.5, 6.2, 8.6, 7.6, 7.4);
      ctx.bezierCurveTo(7.6, 9.2, 8.4, 10.2, 9.3, 10.6);
      ctx.bezierCurveTo(9, 8.2, 9.3, 5.6, 10, 3.5);
      ctx.closePath();
      ctx.fill();
      break;
    case "tent":
      ctx.beginPath();
      ctx.moveTo(10, 4);
      ctx.lineTo(17, 16);
      ctx.lineTo(11.6, 16);
      ctx.lineTo(10, 11.5);
      ctx.lineTo(8.4, 16);
      ctx.lineTo(3, 16);
      ctx.closePath();
      ctx.fill();
      break;
    case "drop":
      ctx.beginPath();
      ctx.moveTo(10, 3.5);
      ctx.bezierCurveTo(12, 7, 15, 10, 15, 12.5);
      ctx.arc(10, 12.5, 5, 0, Math.PI, false);
      ctx.bezierCurveTo(5, 10, 8, 7, 10, 3.5);
      ctx.closePath();
      ctx.fill();
      break;
    case "wc":
      ctx.font = "bold 8.5px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("WC", 10, 10.5);
      break;
    case "p":
      ctx.font = "bold 13px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("P", 10, 10.8);
      break;
    case "paw":
      ctx.beginPath();
      ctx.ellipse(10, 12.6, 3.6, 3, 0, 0, 2 * Math.PI);
      ctx.fill();
      for (const [x, y] of [[5.4, 9], [8, 5.9], [12, 5.9], [14.6, 9]] as const) {
        ctx.beginPath();
        ctx.ellipse(x, y, 1.5, 1.9, 0, 0, 2 * Math.PI);
        ctx.fill();
      }
      break;
  }
}

/** The image for an icon id, or null when the id is not ours (or there is no canvas). */
export function drawUdeIcon(id: string): { width: number; height: number; data: Uint8ClampedArray } | null {
  const parsed = parseUdeIconId(id);
  if (!parsed || typeof document === "undefined") return null;
  const icon = ICONS[parsed.kind]!;
  const canvas = document.createElement("canvas");
  canvas.width = UDE_ICON_SIZE * UDE_ICON_RATIO;
  canvas.height = UDE_ICON_SIZE * UDE_ICON_RATIO;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(UDE_ICON_RATIO, UDE_ICON_RATIO);
  roundedSquare(ctx, UDE_ICON_SIZE, 4);
  ctx.fillStyle = parsed.closed ? CLOSED_GREY : icon.color;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  glyph(ctx, icon.glyph);
  if (parsed.closed) {
    ctx.strokeStyle = CLOSED_RED;
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(4, 4);
    ctx.lineTo(16, 16);
    ctx.stroke();
  }
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height: canvas.height, data: image.data };
}

/** The colour a kind is drawn in, for the swatch in the layer menu. */
export function udeSwatchColor(kind: UdeKindId): string {
  return ICONS[kind]?.color ?? UDE_AREA_COLORS[kind] ?? "#5b5f66";
}
