// Worker thread for pack.mjs: renders z17 tiles from the 1 km sheets.
// workerData: { root, dir, cells }. Messages in: { chunk, ids }; out: { chunk } or { chunk, error }.
import sharp from "sharp";
import { parentPort, workerData } from "node:worker_threads";
import { existsSync } from "node:fs";
import { rename } from "node:fs/promises";
import { tileIdToZxy } from "pmtiles";
import { forwardTm, WGS84 } from "../../src/lib/geo/tm.ts";

export const params = { lon0: 9, k0: 0.9996, falseEasting: 500000, falseNorthing: 0, ellipsoid: WGS84 };
export const max = 17;
const n = 2 ** max;

export function utm(x, y) {
  return forwardTm((Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI, (x * 360) / n - 180, params);
}

/** Keys "east,north" of the grid cells a z17 tile's UTM footprint can sample. */
export function tileCells(x, y, sheets) {
  const corners = [utm(x, y), utm(x + 1, y), utm(x, y + 1), utm(x + 1, y + 1)];
  const e0 = Math.floor(Math.min(...corners.map(c => c.easting)) / 1000), e1 = Math.floor(Math.max(...corners.map(c => c.easting)) / 1000);
  const n0 = Math.floor(Math.min(...corners.map(c => c.northing)) / 1000), n1 = Math.floor(Math.max(...corners.map(c => c.northing)) / 1000);
  const keys = [];
  for (let e = e0; e <= e1; e++) for (let h = n0; h <= n1; h++) if (sheets.has(e + "," + h)) keys.push(e + "," + h);
  return keys;
}

if (parentPort && workerData?.okortZ17) {
  const { root, dir } = workerData;
  const sheets = new Set(workerData.cells.map(String));
  const cache = new Map();
  const file = id => dir + "/" + Math.floor(id / 4096) + "/" + id + ".png";

  // At z17 one row spans about 167 m. Interpolate projected pixel centres
  // along that row, selecting the neighbouring sheet at each grid boundary.
  async function raster(x, y) {
    const pixels = Buffer.alloc(256 * 256 * 4);
    let current, data;
    for (let j = 0; j < 256; j++) {
      const v = y + (j + 0.5) / 256;
      const a = utm(x, v),
        b = utm(x + 1, v);
      for (let i = 0; i < 256; i++) {
        const t = (i + 0.5) / 256;
        const e = a.easting + (b.easting - a.easting) * t,
          h = a.northing + (b.northing - a.northing) * t;
        const col = Math.floor(e / 1000),
          row = Math.floor(h / 1000);
        const key = col + "," + row;
        if (key !== current) {
          current = key;
          if (!sheets.has(key)) data = null;
          else {
            if (!cache.has(key)) {
              if (cache.size >= 12) cache.delete(cache.keys().next().value);
              cache.set(
                key,
                await sharp(root + "/sheets/" + row + "_" + col + "/map.png")
                  .removeAlpha()
                  .raw()
                  .toBuffer(),
              );
            }
            data = cache.get(key);
          }
        }
        if (!data) continue;
        const u = Math.max(0, Math.min(2399, (e - col * 1000) * 2.4 - 0.5));
        const w = Math.max(0, Math.min(2399, ((row + 1) * 1000 - h) * 2.4 - 0.5));
        const p = 3 * (Math.floor(w) * 2400 + Math.floor(u)),
          q = p + (u < 2399 ? 3 : 0);
        const d = w < 2399 ? 7200 : 0,
          fx = u % 1,
          fy = w % 1,
          out = 4 * (j * 256 + i);
        for (let c = 0; c < 3; c++)
          pixels[out + c] = Math.round(
            (data[p + c] * (1 - fx) + data[q + c] * fx) * (1 - fy) +
              (data[p + d + c] * (1 - fx) + data[q + d + c] * fx) * fy,
          );
        pixels[out + 3] = 255;
      }
    }
    return sharp(pixels, { raw: { width: 256, height: 256, channels: 4 } });
  }

  parentPort.on("message", async ({ chunk, ids }) => {
    try {
      for (const id of ids) {
        // A resumed TILE_FORMAT=webp run may already have replaced the PNG by its encoded tile.
        if (existsSync(file(id)) || existsSync(file(id).slice(0, -4) + ".webp")) continue;
        const [, x, y] = tileIdToZxy(id);
        await (await raster(x, y)).png().toFile(file(id) + ".part");
        await rename(file(id) + ".part", file(id));
      }
      parentPort.postMessage({ chunk });
    } catch (error) {
      parentPort.postMessage({ chunk, error: String(error?.stack || error) });
    }
  });
}
