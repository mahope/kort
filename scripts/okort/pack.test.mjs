// @vitest-environment node
import { test, expect, beforeAll, afterAll } from "vitest";
import { mkdir, mkdtemp, readFile, writeFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { PMTiles, TileType, tileIdToZxy } from "pmtiles";
import sharp from "sharp";

const run = promisify(execFile);
// One sheet in Rold Skov: most of its tiles at every zoom are edge tiles, transparent outside the cell.
const cell = [550, 6294];
// SHA-256 of the PNG archive pack.mjs wrote for this fixture before TILE_FORMAT existed.
const PNG_ARCHIVE = "cf7411c97d52cbf6231cb5a0ffb08a81ff848b7de105d42a27fa47bda2c51dc0";

/** A deterministic 2400² sheet with flat areas, gradients and thin lines, like a rendered o-map. */
function sheet() {
  const size = 2400, data = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const p = 3 * (y * size + x);
      let rgb = (x >> 7) % 3 === 0 ? [255, 221, 154] : (y >> 6) % 4 === 0 ? [139, 205, 117] : [255, 255, 255];
      if ((x + 2 * y) % 97 < 3) rgb = [0, 0, 0];
      if (Math.abs(((x * x + y * y) >> 9) % 64 - 32) < 2) rgb = [186, 85, 35];
      if ((x - 1200) ** 2 + (y - 900) ** 2 < 300 ** 2) rgb = [0, 160 + (x % 40), 255 - (y % 50)];
      data.set(rgb, p);
    }
  return sharp(data, { raw: { width: size, height: size, channels: 3 } }).png().toBuffer();
}

let base, png;
async function pack(name, env = {}) {
  const work = base + "/" + name;
  await mkdir(work + "/sheets/" + cell[1] + "_" + cell[0], { recursive: true });
  await writeFile(work + "/sheets/" + cell[1] + "_" + cell[0] + "/map.png", png);
  await writeFile(work + "/grid.json", JSON.stringify([cell]));
  const options = { env: { ...process.env, WORK: work, GRID: work + "/grid.json", JOBS: "2", TILE_FORMAT: "", ...env } };
  await run(process.execPath, [import.meta.dirname + "/pack.mjs", "--crs", "EPSG:25832"], options);
  const { stdout } = await run(process.execPath, [import.meta.dirname + "/verify.mjs"], options);
  return { work, path: work + "/okort-pilot.pmtiles", verified: stdout };
}

function reader(path) {
  return new PMTiles({
    getKey: () => path,
    async getBytes(offset, length) {
      const data = (await readFile(path)).subarray(offset, offset + length);
      return { data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) };
    },
  });
}

/** Every tile of an archive as { id: bytes }, walking all zooms inside the header bounds. */
async function tiles(path) {
  const archive = reader(path), header = await archive.getHeader(), out = new Map();
  for (let z = header.minZoom; z <= header.maxZoom; z++) {
    const n = 2 ** z;
    const x0 = Math.floor(((header.minLon + 180) / 360) * n), x1 = Math.floor(((header.maxLon + 180) / 360) * n);
    const y = lat => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
    for (let x = x0; x <= x1; x++)
      for (let t = y(header.maxLat); t <= y(header.minLat); t++) {
        const tile = await archive.getZxy(z, x, t);
        if (tile) out.set(z + "/" + x + "/" + t, Buffer.from(tile.data));
      }
  }
  return { header, metadata: await archive.getMetadata(), tiles: out };
}

beforeAll(async () => {
  base = await mkdtemp(tmpdir() + "/okort-pack-");
  png = await sheet();
}, 60_000);
afterAll(async () => {
  if (base) await rm(base, { recursive: true });
});

test("TILE_FORMAT=png packs byte-identically to the PNG-only packer", async () => {
  const { path, verified } = await pack("png");
  expect(createHash("sha256").update(await readFile(path)).digest("hex")).toBe(PNG_ARCHIVE);
  expect(verified).toMatch(/Verified \d+ tiles against staging/);
}, 120_000);
