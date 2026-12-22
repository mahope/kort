// Vegetation agreement between two renders of the same sheet (see README, "Vegetation from the surface model").
//
//   node vegscore.mjs <reference image> <candidate image> [cell px]
//
// Both images must cover the same area at the same size. Every pixel is classed by colour as white
// (forest that is easy to run), yellow (open land) or green (Karttapullautin's green shades and
// undergrowth); contours, roads, water and other symbols are ignored. The score is the share of
// pixels classed in both images that agree, at pixel level and by majority over square cells
// (default 12 px, 10 m at 1200 px per km), which forgives the dotted texture of the green.
import { pathToFileURL } from "node:url";

export const OTHER = 0, WHITE = 1, YELLOW = 2, GREEN = 3;
export const NAMES = ["other", "white", "yellow", "green"];

/** Vegetation class of one RGB pixel, tolerant of lossy WebP. */
export function vegClass(r, g, b) {
  if (r >= 235 && g >= 235 && b >= 235) return WHITE;
  // Karttapullautin's yellow is 255,219,166; the brown contour is far darker.
  if (r >= 235 && g >= 195 && g <= 238 && b >= 135 && b <= 200 && r - b >= 45) return YELLOW;
  // Green shades run from 200,254,200 to 0,180,0, undergrowth is 64,121,0; water is blue (b > g).
  if (g - r >= 25 && g - b >= 25) return GREEN;
  return OTHER;
}

/** Class per pixel of raw RGB(A) data. */
export function classify(data, channels) {
  const out = new Uint8Array(data.length / channels);
  for (let i = 0, p = 0; p < out.length; i += channels, p++) out[p] = vegClass(data[i], data[i + 1], data[i + 2]);
  return out;
}

/** Majority vegetation class per cell (ties: the lower class), OTHER when no pixel is classed. */
export function majority(classes, width, height, cell) {
  const w = Math.ceil(width / cell), h = Math.ceil(height / cell);
  const out = new Uint8Array(w * h);
  for (let cy = 0; cy < h; cy++)
    for (let cx = 0; cx < w; cx++) {
      const counts = [0, 0, 0, 0];
      for (let y = cy * cell; y < Math.min(height, (cy + 1) * cell); y++)
        for (let x = cx * cell; x < Math.min(width, (cx + 1) * cell); x++) counts[classes[y * width + x]]++;
      let best = OTHER;
      for (const k of [WHITE, YELLOW, GREEN]) if (counts[k] > counts[best] || (best === OTHER && counts[k] > 0)) best = k;
      out[cy * w + cx] = best;
    }
  return out;
}

/** Agreement of two class arrays: share of jointly classed pixels that match, class shares and a confusion matrix. */
export function agreement(reference, candidate) {
  if (reference.length !== candidate.length) throw Error("Images differ in size");
  const confusion = [WHITE, YELLOW, GREEN].map(() => [0, 0, 0]);
  let both = 0, same = 0;
  for (let i = 0; i < reference.length; i++) {
    const a = reference[i], b = candidate[i];
    if (!a || !b) continue;
    both++;
    if (a === b) same++;
    confusion[a - 1][b - 1]++;
  }
  const share = row => both ? row / both : 0;
  return {
    score: both ? same / both : 0,
    pixels: both,
    reference: Object.fromEntries([WHITE, YELLOW, GREEN].map(k => [NAMES[k], share(confusion[k - 1].reduce((s, v) => s + v, 0))])),
    candidate: Object.fromEntries([WHITE, YELLOW, GREEN].map(k => [NAMES[k], share(confusion.reduce((s, row) => s + row[k - 1], 0))])),
    // confusion[reference class][candidate class], white/yellow/green
    confusion,
  };
}

async function load(path) {
  const { default: sharp } = await import("sharp");
  const { data, info } = await sharp(path).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { classes: classify(data, info.channels), width: info.width, height: info.height };
}

/** Pixel and cell agreement of two image files. */
export async function compare(referencePath, candidatePath, cell = 12) {
  const a = await load(referencePath), b = await load(candidatePath);
  if (a.width !== b.width || a.height !== b.height) throw Error("Images differ in size");
  const round = o => JSON.parse(JSON.stringify(o, (k, v) => typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v));
  return round({
    pixel: agreement(a.classes, b.classes),
    cell: { size: cell, ...agreement(majority(a.classes, a.width, a.height, cell), majority(b.classes, b.width, b.height, cell)) },
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [reference, candidate, cell] = process.argv.slice(2);
  if (!reference || !candidate) throw Error("Use: node vegscore.mjs <reference> <candidate> [cell px]");
  console.log(JSON.stringify(await compare(reference, candidate, cell ? Number(cell) : 12)));
}
