import "./threads.mjs";
import sharp from "sharp";
import { zxyToTileId, tileIdToZxy, TileType } from "pmtiles";
import { mkdir, readFile, rename, open, stat, writeFile, readdir, rm, rmdir, statfs, unlink } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";
import { inverseTm } from "../../src/lib/geo/tm.ts";
import { root, cells } from "./grid.mjs";
import { toRuns } from "./cellruns.mjs";
import { max, params, tileCells } from "./z17.mjs";

if (process.argv[2] !== "--crs" || process.argv[3] !== "EPSG:25832") throw Error("Expected --crs EPSG:25832");
const min = 8,
  n = 2 ** max;
const dir = root + "/xyz";
await mkdir(dir, { recursive: true });
const sheets = new Set(cells.map(String));
// DTM_CELLS: JSON [east, north] pairs whose sheets came from the terrain model alone ("uden vegetation").
// The app labels them; a later point-cloud sheet for the same cell simply leaves the list.
const dtmCells = process.env.DTM_CELLS ? JSON.parse(await readFile(process.env.DTM_CELLS, "utf8")) : [];
if (!Array.isArray(dtmCells) || dtmCells.some(c => !Array.isArray(c) || c.length !== 2 || !c.every(Number.isInteger) || !sheets.has(String(c))))
  throw Error("DTM_CELLS must list [east, north] integer cells of the grid");
// MANIFEST: optional JSON object stored as `blocks` in the metadata (which source blocks went in).
const manifest = process.env.MANIFEST ? JSON.parse(await readFile(process.env.MANIFEST, "utf8")) : undefined;
// Incremental mode for a disk that cannot hold sheets, staging and archive at once:
// DELETE_SHEETS removes each sheet once its last z17 tile is staged, DELETE_STAGING removes
// each staged tile once it is in the archive (verify then checks the tiles digest file instead).
const deleteSheets = process.env.DELETE_SHEETS === "1",
  deleteStaging = process.env.DELETE_STAGING === "1";
// MIN_FREE_GB: abort before the volume drops below this much free space.
const minFree = Number(process.env.MIN_FREE_GB || 0) * 1e9;
if (!Number.isFinite(minFree) || minFree < 0) throw Error("Invalid MIN_FREE_GB");
const jobs = Number(process.env.JOBS || Math.max(1, Math.min(8, availableParallelism() - 2)));
if (!Number.isInteger(jobs) || jobs < 1) throw Error("Invalid JOBS");
// TILE_FORMAT: png (default, byte-identical to the pilot and earlier national archives) or webp
// (near-lossless, about half the size, every channel within a few levels of the PNG; see README).
const format = process.env.TILE_FORMAT || "png";
if (format !== "png" && format !== "webp") throw Error("TILE_FORMAT must be png or webp");
const webp = format === "webp";
// WEBP_EFFORT 0-6: 6 (default) is ~170 ms CPU per tile, 4 is ~100 ms for ~1 percentage point more size.
const effort = Number(process.env.WEBP_EFFORT ?? 6);
if (!Number.isInteger(effort) || effort < 0 || effort > 6) throw Error("WEBP_EFFORT must be an integer 0-6");
const WEBP = { nearLossless: true, quality: 60, effort };
let ids = new Set();
const ordered = [];
const bounds = [180, 90, -180, -90];
const shard = id => dir + "/" + Math.floor(id / 4096);
// The pyramid is always built from lossless PNG staging. With webp each staged PNG is then
// encoded once and replaced by out(id), so the error never compounds from zoom to zoom.
const file = id => shard(id) + "/" + id + ".png";
const out = webp ? id => shard(id) + "/" + id + ".webp" : file;

// Worst-case bytes one 256-tile portion writes (z17 tiles stay well under 200 KB each).
const portion = 64e6;
// `pending` portions may still be written after the check, so they must fit above the floor too.
async function guard(pending = 0, bytes = 0) {
  if (!minFree) return;
  const s = await statfs(root);
  if (s.bavail * s.bsize - pending * portion - bytes < minFree) throw Error("Less than MIN_FREE_GB free under " + root);
}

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
// WebP staging holds encoded tiles that a PNG run, or other encoder settings, must not reuse.
if (webp) hash.update(JSON.stringify(WEBP));
const digest = hash.digest("hex");
if ((await readdir(dir)).length) {
  // Deleted sheets cannot be hashed again, so an incremental run always starts afresh.
  if (deleteSheets || deleteStaging) throw Error("DELETE_SHEETS/DELETE_STAGING need an empty xyz directory");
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

// z17 in worker threads, in Hilbert-ordered chunks so each worker's sheet cache stays warm.
// With DELETE_SHEETS a sheet goes once every chunk up to its last use has finished.
async function renderMax(level) {
  const size = 256, chunks = [];
  for (let i = 0; i < level.length; i += size) chunks.push(level.slice(i, i + size));
  const last = new Map();
  if (deleteSheets)
    chunks.forEach((chunk, c) => {
      for (const id of chunk) {
        const [, x, y] = tileIdToZxy(id);
        for (const key of tileCells(x, y, sheets)) last.set(key, c);
      }
    });
  const byChunk = new Map();
  for (const [key, c] of last) byChunk.set(c, (byChunk.get(c) ?? []).concat(key));
  const done = new Array(chunks.length).fill(false);
  let next = 0, frontier = 0, failure;
  // Before the first dispatch: every worker starts a portion at once.
  await guard(Math.min(jobs, chunks.length));
  const workers = Array.from({ length: Math.min(jobs, chunks.length) }, () =>
    new Worker(new URL("./z17.mjs", import.meta.url), { workerData: { okortZ17: true, root, dir, cells } }));
  try {
    await Promise.all(workers.map(worker => new Promise((resolve, reject) => {
      const feed = () => {
        if (failure || next >= chunks.length) return resolve();
        const chunk = next++;
        worker.postMessage({ chunk, ids: chunks[chunk] });
      };
      worker.on("error", reject);
      worker.on("message", async ({ chunk, error }) => {
        try {
          if (error) throw Error(error);
          done[chunk] = true;
          // Advance synchronously so two finishing workers never release the same sheets.
          const release = [];
          while (frontier < chunks.length && done[frontier]) release.push(...(byChunk.get(frontier++) ?? []));
          for (const key of release) {
            const [e, h] = key.split(",");
            await rm(root + "/sheets/" + h + "_" + e, { recursive: true });
          }
          if (chunk % 64 === 0) console.log("z", max, "chunk", chunk, "/", chunks.length);
          // The other workers' portions are still being written, plus the one about to start.
          await guard(workers.length);
          feed();
        } catch (e) {
          failure ??= e;
          reject(e);
        }
      });
      feed();
    })));
  } finally {
    await Promise.all(workers.map(w => w.terminate()));
  }
}

let children;
for (let z = max; z >= min; z--) {
  const level = [...ids].sort((a, b) => a - b);
  const parents = new Set();
  console.log("z", z, level.length);
  for (const id of level) {
    ordered.push(id);
    const [, x, y] = tileIdToZxy(id);
    if (z > min) parents.add(zxyToTileId(z - 1, x >> 1, y >> 1));
  }
  for (const folder of new Set(level.map(shard))) await mkdir(folder, { recursive: true });
  if (z === max) await renderMax(level);
  else {
    // Lower zooms are sharp work (libuv threads), so a promise pool is enough.
    // Check the disk every 256 tiles (about 20 MB at z16), not only per level: z16 alone writes
    // ~10 GB, and other queue jobs can fill the volume while it runs.
    const queue = level.values();
    let written = 0;
    await Promise.all(Array.from({ length: jobs }, async () => {
      for (const id of queue) {
        if (existsSync(file(id)) || existsSync(out(id))) continue;
        // The first tile checks too, reserving one portion per concurrent writer.
        if (written++ % 256 === 0) await guard(jobs);
        const [, x, y] = tileIdToZxy(id);
        const parts = [];
        for (let i = 0; i < 4; i++) {
          const child = zxyToTileId(z + 1, x * 2 + (i % 2), y * 2 + (i >> 1));
          if (children.has(child)) parts.push({ input: file(child), left: 256 * (i % 2), top: 256 * (i >> 1) });
        }
        const mosaic = await sharp({ create: { width: 512, height: 512, channels: 4, background: "#0000" } })
          .composite(parts)
          .png()
          .toBuffer();
        await sharp(mosaic).resize(256).png().toFile(file(id) + ".part");
        await rename(file(id) + ".part", file(id));
      }
    }));
    await guard();
  }
  children = ids;
  ids = parents;
}

// Encode every staged PNG once, after the whole pyramid has been built from them. A resumed run
// finds encoded tiles in place and only removes PNGs a crash left behind after the rename.
if (webp) {
  console.log("webp", ordered.length);
  const queue = ordered.values();
  let encoded = 0;
  await Promise.all(Array.from({ length: jobs }, async () => {
    for (const id of queue) {
      if (!existsSync(out(id))) {
        if (encoded++ % 256 === 0) await guard(jobs);
        await sharp(file(id)).webp(WEBP).toFile(out(id) + ".part");
        await rename(out(id) + ".part", out(id));
        if (encoded % 65536 === 0) console.log("webp", encoded, "/", ordered.length);
      }
      await rm(file(id), { force: true });
    }
  }));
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
    const length = (await stat(out(id))).size;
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
    // Runs per row, [east, north, count]: see cellruns.mjs. Readers also accept the pilot's `cells` pairs.
    cellRuns: toRuns(cells),
    ...(dtmCells.length ? { dtmCellRuns: toRuns(dtmCells) } : {}),
    ...(manifest ? { blocks: manifest } : {}),
    // MBTiles-style hint for tools that ignore the header's tile type. PNG metadata stays as it was.
    ...(webp ? { format: "webp" } : {}),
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
header.set([1, 2, 1, webp ? TileType.Webp : TileType.Png, min, max], 96);
bounds.forEach((value, i) => header.writeInt32LE(Math.round(value * 1e7), 102 + i * 4));
header[118] = 14;
const center = inverseTm((cells[0][0] + 0.5) * 1000, (cells[0][1] + 0.5) * 1000, params);
header.writeInt32LE(Math.round(center.lng * 1e7), 119);
header.writeInt32LE(Math.round(center.lat * 1e7), 123);
const dest = root + "/" + (process.env.ARCHIVE || "okort-pilot.pmtiles");
const output = await open(dest + ".part", "w");
// SHA-256 over all tile bytes in ID order: verify's reference once the staging is gone.
const tiles = createHash("sha256");
try {
  for (const block of [header, index, meta, ...leaves]) await output.writeFile(block);
  let copied = 0;
  for (const [i, id] of ordered.entries()) {
    // Without DELETE_STAGING the archive grows by the next batch before the next check: reserve twice
    // its likely size (the mean tile so far, or 64 KB before the first tile).
    if (i % 4096 === 0) await guard(0, deleteStaging ? 0 : 2 * 4096 * (i ? copied / i : 65536));
    const bytes = await readFile(out(id));
    await output.writeFile(bytes);
    copied += bytes.length;
    tiles.update(bytes);
    if (deleteStaging) {
      await unlink(out(id));
      if (i + 1 === ordered.length || shard(ordered[i + 1]) !== shard(id)) await rmdir(shard(id)).catch(() => {});
    }
  }
  if ((await output.stat()).size !== l + leafSize + size) throw Error("Incomplete archive");
} finally {
  await output.close();
}
await writeFile(dest + ".tiles.json", JSON.stringify({ tiles: ordered.length, sha256: tiles.digest("hex") }) + "\n");
await rename(dest + ".part", dest);
console.log(dest, bounds, ordered.length, size);
