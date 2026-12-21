// @vitest-environment node
import { test, expect, beforeAll, afterAll } from "vitest";
import { mkdir, mkdtemp, readFile, writeFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { PMTiles, TileType } from "pmtiles";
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
  const options = { env: { ...process.env, WORK: work, GRID: work + "/grid.json", JOBS: "4", TILE_FORMAT: "", ...env } };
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

const sha = async path => createHash("sha256").update(await readFile(path)).digest("hex");
let reference;

test("TILE_FORMAT=png packs byte-identically to the PNG-only packer", async () => {
  const { path, verified } = await pack("png");
  expect(await sha(path)).toBe(PNG_ARCHIVE);
  expect(verified).toMatch(/Verified \d+ tiles against staging/);
  reference = await tiles(path);
  expect(reference.header.tileType).toBe(TileType.Png);
  expect(reference.metadata.format).toBeUndefined();
}, 120_000);

test("TILE_FORMAT=webp packs every PNG tile near-losslessly and keeps transparency", async () => {
  const { work, path, verified } = await pack("webp", { TILE_FORMAT: "webp" });
  expect(verified).toMatch(/Verified \d+ tiles against staging/);
  const packed = await tiles(path);
  expect(packed.header.tileType).toBe(TileType.Webp);
  expect(packed.header).toMatchObject({ minZoom: 8, maxZoom: 17, numAddressedTiles: reference.header.numAddressedTiles });
  expect(packed.metadata).toMatchObject({ format: "webp", cellRuns: reference.metadata.cellRuns });
  expect([...packed.tiles.keys()]).toEqual([...reference.tiles.keys()]);
  expect(packed.tiles.size).toBe(reference.header.numAddressedTiles);
  // The staging holds only encoded tiles once pack is done.
  for (const folder of await readdir(work + "/xyz"))
    if (folder !== "sources") expect((await readdir(work + "/xyz/" + folder)).every(name => name.endsWith(".webp"))).toBe(true);

  let worst = 0, transparent = 0, partial = 0, changed = 0;
  for (const [key, bytes] of packed.tiles) {
    expect(bytes.toString("latin1", 8, 12)).toBe("WEBP");
    const a = await sharp(reference.tiles.get(key)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const b = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([b.info.width, b.info.height, b.info.channels]).toEqual([256, 256, 4]);
    for (let p = 0; p < a.data.length; p += 4) {
      const alpha = a.data[p + 3];
      // Outside the sheet the tile stays fully transparent, inside fully opaque.
      if (alpha === 0) transparent++;
      else if (alpha !== 255) partial++;
      if ((alpha === 0 || alpha === 255) && b.data[p + 3] !== alpha) changed++;
      // Colours compared premultiplied, as they are drawn.
      for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(a.data[p + c] * alpha - b.data[p + c] * b.data[p + 3]) / 255);
      worst = Math.max(worst, Math.abs(alpha - b.data[p + 3]));
    }
  }
  expect(transparent).toBeGreaterThan(0);
  expect(partial).toBeGreaterThan(0);
  expect(changed).toBe(0);
  expect(worst).toBeLessThanOrEqual(4);
}, 120_000);

test("a resumed or incremental WebP pack writes the same archive, and verify insists on the format", async () => {
  const staged = await sha(base + "/webp/okort-pilot.pmtiles");
  // Resume on the finished staging: nothing is rendered or encoded again.
  await pack("webp", { TILE_FORMAT: "webp" });
  expect(await sha(base + "/webp/okort-pilot.pmtiles")).toBe(staged);
  // Incremental mode: verify falls back to the digest file.
  const incremental = await pack("webp-incremental", { TILE_FORMAT: "webp", DELETE_SHEETS: "1", DELETE_STAGING: "1" });
  expect(incremental.verified).toMatch(/against .*\.tiles\.json/);
  expect(await sha(incremental.path)).toBe(staged);
  const options = { env: { ...process.env, WORK: base + "/webp", GRID: base + "/webp/grid.json", TILE_FORMAT: "png" } };
  await expect(run(process.execPath, [import.meta.dirname + "/verify.mjs"], options)).rejects.toThrow();
  await expect(run(process.execPath, [import.meta.dirname + "/verify.mjs"], { env: { ...options.env, WORK: base + "/png", GRID: base + "/png/grid.json", TILE_FORMAT: "webp" } })).rejects.toThrow();
}, 180_000);
