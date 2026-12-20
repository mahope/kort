import sharp from "sharp";
import { zxyToTileId, tileIdToZxy, TileType } from "pmtiles";
import { mkdir, readFile, rename, open, stat, writeFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { forwardTm, inverseTm, WGS84 } from "../../src/lib/geo/tm.ts";
import { root, cells } from "./grid.mjs";

if (process.argv[2] !== "--crs" || process.argv[3] !== "EPSG:25832") throw Error("Expected --crs EPSG:25832");
const params = { lon0: 9, k0: 0.9996, falseEasting: 500000, falseNorthing: 0, ellipsoid: WGS84 };
const max = 17,
  min = 8,
  n = 2 ** max;
const dir = root + "/xyz";
await mkdir(dir, { recursive: true });
const sheets = new Set(cells.map(String));
// DTM_CELLS: JSON [east, north] pairs whose sheets came from the terrain model alone ("uden vegetation").
// The app labels them; a later point-cloud sheet for the same cell simply leaves the list.
const dtmCells = process.env.DTM_CELLS ? JSON.parse(await readFile(process.env.DTM_CELLS, "utf8")) : [];
if (!Array.isArray(dtmCells) || dtmCells.some(c => !Array.isArray(c) || c.length !== 2 || !c.every(Number.isInteger) || !sheets.has(String(c))))
  throw Error("DTM_CELLS must list [east, north] integer cells of the grid");
const cache = new Map();
let ids = new Set();
const ordered = [];
const bounds = [180, 90, -180, -90];
const shard = id => dir + "/" + Math.floor(id / 4096);
const file = id => shard(id) + "/" + id + ".png";

// A resumed pyramid must have exactly the same sources, including along joins.
const hash = createHash("sha256").update("okort-xyz-v2");
for (const [e, n] of cells) {
  const path = root + "/sheets/" + n + "_" + e + "/map.png";
  const bytes = await readFile(path);
  const meta = await sharp(bytes).metadata();
  if (meta.format !== "png" || meta.width !== 2400 || meta.height !== 2400 || meta.space !== "srgb")
    throw Error("Invalid sheet " + path);
  hash.update(JSON.stringify([e, n, bytes.length])).update(bytes);
}
if (dtmCells.length) hash.update(JSON.stringify(dtmCells));
const digest = hash.digest("hex");
if ((await readdir(dir)).length) {
  if (!existsSync(dir + "/sources") || await readFile(dir + "/sources", "utf8") !== digest)
    throw Error("Stale xyz staging area, use a fresh WORK");
} else await writeFile(dir + "/sources", digest);
for (const [e, h] of cells) {
  const corners = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ].map(([i, j]) => {
    const { lat, lng } = inverseTm((e + i) * 1000, (h + j) * 1000, params);
    bounds[0] = Math.min(bounds[0], lng);
    bounds[1] = Math.min(bounds[1], lat);
    bounds[2] = Math.max(bounds[2], lng);
    bounds[3] = Math.max(bounds[3], lat);
    return [
      Math.floor((n * (lng + 180)) / 360),
      Math.floor((n * (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI)) / 2),
    ];
  });
  const xs = corners.map((c) => c[0]),
    ys = corners.map((c) => c[1]);
  for (let x = Math.min(...xs); x <= Math.max(...xs); x++)
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) ids.add(zxyToTileId(max, x, y));
}

function utm(x, y) {
  return forwardTm((Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI, (x * 360) / n - 180, params);
}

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
let children;
for (let z = max; z >= min; z--) {
  const level = [...ids].sort((a, b) => a - b);
  const parents = new Set();
  let folder;
  console.log("z", z, level.length);
  for (const id of level) {
    ordered.push(id);
    if (folder !== shard(id)) {
      folder = shard(id);
      await mkdir(folder, { recursive: true });
    }
    const [, x, y] = tileIdToZxy(id);
    if (z > min) parents.add(zxyToTileId(z - 1, x >> 1, y >> 1));
    if (existsSync(file(id))) continue;
    let image;
    if (z === max) image = await raster(x, y);
    else {
      const parts = [];
      for (let i = 0; i < 4; i++) {
        const child = zxyToTileId(z + 1, x * 2 + (i % 2), y * 2 + (i >> 1));
        if (children.has(child)) parts.push({ input: file(child), left: 256 * (i % 2), top: 256 * (i >> 1) });
      }
      const mosaic = await sharp({ create: { width: 512, height: 512, channels: 4, background: "#0000" } })
        .composite(parts)
        .png()
        .toBuffer();
      image = sharp(mosaic).resize(256);
    }
    await image.png().toFile(file(id) + ".part");
    await rename(file(id) + ".part", file(id));
  }
  children = ids;
  ids = parents;
}

// PMTiles v3 columnar directories, contiguous tile data in Hilbert order.
function directory(entries) {
  const bytes = [];
  function put(v) {
    while (v >= 128) {
      bytes.push((v % 128) + 128);
      v = Math.floor(v / 128);
    }
    bytes.push(v);
  }
  put(entries.length);
  let last = 0;
  for (const entry of entries) {
    put(entry.id - last);
    last = entry.id;
  }
  for (const entry of entries) put(entry.run);
  for (const entry of entries) put(entry.length);
  entries.forEach((entry, i) => put(i === 0 ? entry.offset + 1 : 0));
  return gzipSync(Buffer.from(bytes));
}
ordered.sort((a, b) => a - b);
const leaves = [], pointers = [];
let leafSize = 0, size = 0;
for (let i = 0; i < ordered.length; i += 4096) {
  const entries = [];
  for (const id of ordered.slice(i, i + 4096)) {
    const length = (await stat(file(id))).size;
    entries.push({ id, run: 1, length, offset: size });
    size += length;
  }
  const leaf = directory(entries);
  leaves.push(leaf);
  pointers.push({ id: ordered[i], run: 0, length: leaf.length, offset: leafSize });
  leafSize += leaf.length;
}
const index = directory(pointers);
if (index.length + 127 > 16384) throw Error("Shard the grid into smaller regions");
const meta = gzipSync(
  JSON.stringify({
    name: "Orienteringskort (beta)",
    attribution: "DHM 2023 + GeoDanmark, Klimadatastyrelsen CC BY 4.0, Karttapullautin",
    cells,
    ...(dtmCells.length ? { dtmCells } : {}),
  }),
);
const header = Buffer.alloc(127);
header.write("PMTiles");
header[7] = 3;
const m = 127 + index.length,
  l = m + meta.length;
[127, index.length, m, meta.length, l, leafSize, l + leafSize, size, ordered.length, ordered.length, ordered.length].forEach((value, i) =>
  header.writeBigUInt64LE(BigInt(value), 8 + i * 8),
);
header.set([1, 2, 1, TileType.Png, min, max], 96);
bounds.forEach((value, i) => header.writeInt32LE(Math.round(value * 1e7), 102 + i * 4));
header[118] = 14;
const center = inverseTm((cells[0][0] + 0.5) * 1000, (cells[0][1] + 0.5) * 1000, params);
header.writeInt32LE(Math.round(center.lng * 1e7), 119);
header.writeInt32LE(Math.round(center.lat * 1e7), 123);
const dest = root + "/" + (process.env.ARCHIVE || "okort-pilot.pmtiles");
const output = await open(dest + ".part", "w");
try {
  for (const block of [header, index, meta, ...leaves]) await output.writeFile(block);
  for (const id of ordered) await output.writeFile(await readFile(file(id)));
  if ((await output.stat()).size !== l + leafSize + size) throw Error("Incomplete archive");
} finally {
  await output.close();
}
await rename(dest + ".part", dest);
console.log(dest, bounds, ordered.length, size);
