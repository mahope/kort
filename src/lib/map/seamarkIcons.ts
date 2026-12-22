import type { Map as MaplibreMap } from "maplibre-gl";
import { drawUdeIcon, UDE_ICON_PREFIX, UDE_ICON_RATIO } from "./udeIcons";

/**
 * Chart symbols for the Danish seamarks (IALA region A, after the paper chart
 * key INT 1): a red can for port, a green cone for starboard, black-yellow
 * pillars with two-cone topmarks for the cardinal marks, and so on. Fixed
 * beacons (stakes and withies) are a thin pole with the same topmark.
 *
 * MapLibre asks for an image the first time a tile needs it (the missing-image
 * resolver), so the screen map and the PDF map draw only the symbols they use.
 * Images are drawn at RATIO times their CSS size, which keeps them sharp when
 * the PDF scales them up for 300 dpi.
 */

export const SEAMARK_ICON_PREFIX = "sm-";
/** Symbol box in CSS pixels at screen size; the position is the bottom centre. */
const SEAMARK_ICON_SIZE = { width: 16, height: 22 };
const RATIO = 4;
/** CSS px between the charted position (the small circle) and the bottom of the image. */
export const SEAMARK_BASE_GAP = 1.5;

const SEAMARK_MARKS = [
  "port", "starboard", "north", "east", "south", "west", "danger", "safe", "special", "other", "light",
] as const;
export type SeamarkMark = (typeof SEAMARK_MARKS)[number];

const RED = "#c8323a";
const GREEN = "#14814b";
const YELLOW = "#f2c230";
const BLACK = "#1d2530";
const MAGENTA = "#b0247a";
const OUTLINE = "#1d2530";

/** Icon id for a mark, e.g. `sm-port` or `sm-port-b` for a beacon. `sm-flare` is the light on a lit buoy. */
export function seamarkIconId(mark: string, beacon = false): string {
  return `${SEAMARK_ICON_PREFIX}${mark}${beacon ? "-b" : ""}`;
}

export function parseSeamarkIconId(id: string): { mark: SeamarkMark | "flare"; beacon: boolean } | null {
  if (!id.startsWith(SEAMARK_ICON_PREFIX)) return null;
  const rest = id.slice(SEAMARK_ICON_PREFIX.length);
  if (rest === "flare") return { mark: "flare", beacon: false };
  const beacon = rest.endsWith("-b");
  const mark = beacon ? rest.slice(0, -2) : rest;
  return (SEAMARK_MARKS as readonly string[]).includes(mark) ? { mark: mark as SeamarkMark, beacon } : null;
}

type Ctx = CanvasRenderingContext2D;

function poly(ctx: Ctx, points: [number, number][], fill: string) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.stroke();
}

function ball(ctx: Ctx, x: number, y: number, r: number, fill: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.stroke();
}

/** Cone pointing up (`up`) or down, centred on x with its base/tip spanning y..y+h. */
function cone(ctx: Ctx, x: number, y: number, w: number, h: number, up: boolean, fill: string) {
  poly(ctx, up ? [[x - w / 2, y + h], [x + w / 2, y + h], [x, y]] : [[x - w / 2, y], [x + w / 2, y], [x, y + h]], fill);
}

/** Two-cone topmark of a cardinal mark, drawn from y downwards (about 7 px tall). */
function cardinalTopmark(ctx: Ctx, x: number, y: number, mark: "north" | "east" | "south" | "west") {
  const w = 5;
  const h = 3.2;
  const [top, bottom] = {
    north: [true, true],
    south: [false, false],
    east: [true, false],
    west: [false, true],
  }[mark];
  cone(ctx, x, y, w, h, top, BLACK);
  cone(ctx, x, y + h + 0.6, w, h, bottom, BLACK);
}

/** Pillar body painted in horizontal bands from top to bottom. */
function pillar(ctx: Ctx, x: number, y: number, w: number, h: number, bands: string[]) {
  const bh = h / bands.length;
  bands.forEach((fill, i) => {
    ctx.fillStyle = fill;
    ctx.fillRect(x - w / 2, y + i * bh, w, bh);
  });
  ctx.strokeRect(x - w / 2, y, w, h);
}

const CARDINAL_BANDS: Record<"north" | "east" | "south" | "west", string[]> = {
  north: [BLACK, YELLOW],
  south: [YELLOW, BLACK],
  east: [BLACK, YELLOW, BLACK],
  west: [YELLOW, BLACK, YELLOW],
};

function topmark(ctx: Ctx, mark: SeamarkMark, x: number, y: number) {
  switch (mark) {
    case "port":
      ctx.fillStyle = RED;
      ctx.fillRect(x - 2.5, y + 1, 5, 4.5);
      ctx.strokeRect(x - 2.5, y + 1, 5, 4.5);
      return;
    case "starboard":
      cone(ctx, x, y + 0.5, 5.5, 5, true, GREEN);
      return;
    case "north":
    case "east":
    case "south":
    case "west":
      cardinalTopmark(ctx, x, y, mark);
      return;
    case "danger":
      ball(ctx, x, y + 1.6, 1.5, BLACK);
      ball(ctx, x, y + 5, 1.5, BLACK);
      return;
    case "safe":
      ball(ctx, x, y + 3, 2, RED);
      return;
    case "special":
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x - 2.5, y + 0.5);
      ctx.lineTo(x + 2.5, y + 5.5);
      ctx.moveTo(x + 2.5, y + 0.5);
      ctx.lineTo(x - 2.5, y + 5.5);
      // A dark edge under the yellow, so the cross reads on a pale sea and on paper.
      ctx.lineCap = "round";
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.strokeStyle = YELLOW;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
      return;
    default:
      return;
  }
}

/** Floating buoy body standing on the waterline at `base`. */
function buoyBody(ctx: Ctx, mark: SeamarkMark, x: number, base: number) {
  switch (mark) {
    case "port":
      poly(ctx, [[x - 3.5, base], [x + 3.5, base], [x + 3, base - 8], [x - 3, base - 8]], RED);
      return;
    case "starboard":
      poly(ctx, [[x - 4, base], [x + 4, base], [x, base - 9]], GREEN);
      return;
    case "north":
    case "east":
    case "south":
    case "west":
      pillar(ctx, x, base - 9, 4.5, 9, CARDINAL_BANDS[mark]);
      topmark(ctx, mark, x, base - 17);
      return;
    case "danger":
      pillar(ctx, x, base - 9, 4.5, 9, [BLACK, RED, BLACK]);
      topmark(ctx, mark, x, base - 16);
      return;
    case "safe": {
      ball(ctx, x, base - 4, 4, "#ffffff");
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, base - 4, 4, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = RED;
      ctx.fillRect(x - 4, base - 8, 2.7, 8);
      ctx.fillRect(x + 1.3, base - 8, 2.7, 8);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(x, base - 4, 4, 0, Math.PI * 2);
      ctx.stroke();
      topmark(ctx, mark, x, base - 14);
      return;
    }
    case "special":
      poly(ctx, [[x - 3.5, base], [x + 3.5, base], [x + 3, base - 7], [x - 3, base - 7]], YELLOW);
      topmark(ctx, mark, x, base - 14);
      return;
    default:
      ball(ctx, x, base - 3, 3, "#8a9bad");
  }
}

/** Fixed beacon: a pole with the mark's topmark (or a coloured top for unknown marks). */
function beaconBody(ctx: Ctx, mark: SeamarkMark, x: number, base: number) {
  const pole = {
    north: BLACK, east: BLACK, south: YELLOW, west: YELLOW, danger: BLACK, safe: RED, special: YELLOW,
    port: RED, starboard: GREEN, other: "#5d6b7a", light: MAGENTA,
  }[mark];
  ctx.save();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(x, base);
  ctx.lineTo(x, base - 12);
  ctx.stroke();
  ctx.strokeStyle = pole;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.restore();
  if (mark === "other") ball(ctx, x, base - 13, 1.8, "#8a9bad");
  else topmark(ctx, mark, x, base - 19);
}

/** Light flare: the magenta teardrop of paper charts, its point on (x, base). */
function flare(ctx: Ctx, x: number, base: number, length: number) {
  ctx.save();
  ctx.translate(x, base);
  ctx.rotate(Math.PI / 7);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(length * 0.38, -length * 0.45, length * 0.3, -length, 0, -length);
  ctx.bezierCurveTo(-length * 0.3, -length, -length * 0.38, -length * 0.45, 0, 0);
  ctx.fillStyle = MAGENTA;
  ctx.globalAlpha = 0.9;
  ctx.fill();
  ctx.restore();
}

/** Draws one symbol. Returns null where there is no 2D canvas (tests, workers). */
function drawSeamarkIcon(id: string): { width: number; height: number; data: Uint8ClampedArray } | null {
  const parsed = parseSeamarkIconId(id);
  if (!parsed || typeof document === "undefined") return null;
  const { width, height } = SEAMARK_ICON_SIZE;
  const canvas = document.createElement("canvas");
  canvas.width = width * RATIO;
  canvas.height = height * RATIO;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(RATIO, RATIO);
  ctx.lineWidth = 0.8;
  ctx.lineJoin = "round";
  ctx.strokeStyle = OUTLINE;
  const x = width / 2;
  const base = height - SEAMARK_BASE_GAP;
  const { mark, beacon } = parsed;
  if (mark === "flare") {
    flare(ctx, x, base, 11);
  } else if (mark === "light") {
    flare(ctx, x, base, 13);
    ball(ctx, x, base, 1.4, "#ffffff");
  } else {
    if (beacon) beaconBody(ctx, mark, x, base);
    else buoyBody(ctx, mark, x, base);
    // The small circle marks the charted position, as on paper charts.
    ball(ctx, x, base, 1.1, "#ffffff");
  }
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height: canvas.height, data: image.data };
}

/**
 * Lets `map` draw seamark symbols and the Friluftsliv icons (udeIcons.ts) when
 * a tile asks for them. A missing-image resolver (unlike a `styleimagemissing`
 * listener) answers the request that asked, and stays in place when a new style
 * drops the added images. A map has one resolver, so both icon sets share it.
 * Call it before the symbol layers load their data.
 */
export function attachMapIcons(map: MaplibreMap): void {
  map.setMissingStyleImageResolver((id) => {
    if (map.hasImage(id)) return;
    if (id.startsWith(SEAMARK_ICON_PREFIX)) {
      const image = drawSeamarkIcon(id);
      if (image) map.addImage(id, image, { pixelRatio: RATIO });
    } else if (id.startsWith(UDE_ICON_PREFIX)) {
      const image = drawUdeIcon(id);
      if (image) map.addImage(id, image, { pixelRatio: UDE_ICON_RATIO });
    }
  });
}
