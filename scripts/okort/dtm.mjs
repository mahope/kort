// Inputs for the DTM fallback run: DHM Terræn tiles and block-sized GeoDanmark WFS (see README).
//
//   node dtm.mjs --catalog        list Terræn tiles for the GRID's extent  -> $WORK/dtm-catalog.json
//   node dtm.mjs --tiles          download the GRID's tiles                  -> $WORK/dtm/<n>_<e>.tif
//   (DTM_DATASET=Overflade: the surface model to dsm-catalog.json and dsm/ instead, for dsm.mjs)
//   node dtm.mjs --laz            convert tiles to ground-only LAZ (no net)  -> $WORK/data/<n>_<e>.laz
//   node dtm.mjs --wfs <id>...    WFS for whole blocks from BLOCKS, split    -> $WORK/wfs/<id>/<n>_<e>.<layer>.json
//   node dtm.mjs --block <id>     BLOCKS entry re-planned with the LAZ sizes (stdout, for block.mjs)
//
// --catalog, --tiles and --wfs call Datafordeler and obey fetch.mjs (night window, two in flight,
// calls per minute, MB/s). Exit code 3 means the key was refused, 4 that the window closed.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { exitFor, get, pool, readJson, save, stats } from "./fetch.mjs";
import { cells, root } from "./grid.mjs";

const FILES = "https://api.datafordeler.dk/FileDownloads/v1.0/";
const WFS = "https://wfs.datafordeler.dk/GEODKV/GEODKV_WFS/1.0.0/WFS";
const DATASET = process.env.DTM_DATASET || "Terraen";
// Terræn goes to dtm/, any other DHM raster (Overflade, the surface model for dsm.mjs) to dsm/.
export const tileDir = dataset => dataset === "Terraen" ? "dtm" : "dsm";
const KIND = tileDir(DATASET);
export const LAYERS = ["vejmidte", "bygning", "soe", "vandloebsmidte", "hegn"];
const catalogPath = root + "/" + KIND + "-catalog.json";
const id = ([e, n]) => n + "_" + e;

/** Tile key from a Terræn file name such as DTM_1km_6294_550.tif, or null. */
export function tileKey(fileName) {
  const match = /_1km_(\d{4})_(\d{3})\.tif$/i.exec(fileName);
  return match ? match[1] + "_" + match[2] : null;
}

async function catalog() {
  const xs = cells.map(c => c[0]), ys = cells.map(c => c[1]);
  const box = { MinX: Math.min(...xs) * 1000 + 1, MinY: Math.min(...ys) * 1000 + 1, MaxX: Math.max(...xs) * 1000 + 999, MaxY: Math.max(...ys) * 1000 + 999 };
  const tiles = existsSync(catalogPath) ? JSON.parse(await readFile(catalogPath, "utf8")) : {};
  const skipped = new Set();
  for (let page = 1; ; page++) {
    const result = await get(FILES + "GetAvailableRasterFileDownloads",
      { Version: 1, DataSetName: DATASET, ...box, PageNumber: page }, readJson, { label: "raster catalogue" });
    const list = result.availableFileDownloads, meta = result.paginationMetadata;
    if (!Array.isArray(list) || !meta) throw Error("Unexpected catalogue shape: " + Object.keys(result).join(","));
    for (const file of list) {
      const key = tileKey(file.fileName);
      if (!key) skipped.add(String(file.fileName).replace(/[^\w.-]/g, "").slice(0, 80));
      else tiles[key] = { id: file.id, fileName: file.fileName, bytes: file.fileSizeInBytes };
    }
    console.log("catalogue page", page, "/", meta.totalPages, Object.keys(tiles).length, "tiles");
    if (page >= meta.totalPages) break;
  }
  if (skipped.size) console.error("Not 1 km GeoTIFF names, ignored:", [...skipped].slice(0, 5).join(" "), skipped.size);
  // An unknown DataSetName answers with an empty list, not an error.
  if (!Object.keys(tiles).length) throw Error("No 1 km tiles in the catalogue for " + DATASET);
  await writeFile(catalogPath + ".part", JSON.stringify(tiles));
  await rename(catalogPath + ".part", catalogPath);
}

/** TIFF or BigTIFF signature and, when the catalogue knows it, the exact size. */
export async function validTiff(path, bytes) {
  let handle;
  try {
    handle = await open(path);
    const { buffer } = await handle.read(Buffer.alloc(4));
    const sig = buffer.toString("hex");
    if (!["49492a00", "4d4d002a", "49492b00", "4d4d002b"].includes(sig)) return false;
    return !bytes || (await handle.stat()).size === bytes;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  } finally {
    await handle?.close();
  }
}

async function tiles() {
  const known = JSON.parse(await readFile(catalogPath, "utf8"));
  await mkdir(root + "/" + KIND, { recursive: true });
  const todo = [];
  for (const cell of cells) {
    const tile = known[id(cell)];
    // Sea-only cells have no Terræn tile; the renderer treats them like a missing neighbour.
    if (tile && !(await validTiff(root + "/" + KIND + "/" + id(cell) + ".tif", tile.bytes))) todo.push([cell, tile]);
  }
  console.log(todo.length, "tiles to fetch,", (todo.reduce((s, [, t]) => s + (t.bytes || 0), 0) / 1e9).toFixed(2), "GB");
  await pool(todo, async ([cell, tile]) => {
    const path = root + "/" + KIND + "/" + id(cell) + ".tif";
    await get(FILES + "GetRasterFile", { Id: tile.id }, r => save(r, path, p => validTiff(p, tile.bytes)), { label: "tile " + id(cell) });
    console.log("tile", id(cell));
  });
}

// GeoTIFF -> LAZ with every cell centre as a single-return ground point (class 2), so the unmodified
// Karttapullautin batch reads it. PDAL may be a wrapper such as a container that mounts WORK.
async function pointCount(path) {
  const handle = await open(path);
  try {
    const { buffer } = await handle.read(Buffer.alloc(4), 0, 4, 107); // LAS 1.2 legacy point count
    return buffer.readUInt32LE(0);
  } finally {
    await handle.close();
  }
}

async function laz() {
  const pdal = (process.env.PDAL || "pdal").split(" ");
  await mkdir(root + "/data", { recursive: true });
  // An all-sea tile leaves <id>.empty, so a rerun does not convert it again.
  const done = cell => [".laz", ".empty"].some(ext => existsSync(root + "/data/" + id(cell) + ext));
  const queue = cells.filter(cell => existsSync(root + "/dtm/" + id(cell) + ".tif") && !done(cell))[Symbol.iterator]();
  // Local CPU only, so LAZ_JOBS is free to tune (default 1).
  const jobs = Number(process.env.LAZ_JOBS || 1);
  if (!Number.isInteger(jobs) || jobs < 1) throw Error("Invalid LAZ_JOBS");
  await Promise.all(Array.from({ length: jobs }, async () => {
    for (const cell of queue) await convert(pdal, cell);
  }));
}

async function convert(pdal, cell) {
  const tif = root + "/dtm/" + id(cell) + ".tif", out = root + "/data/" + id(cell) + ".laz";
  const pipeline = [
    { type: "readers.gdal", filename: tif, header: "Z" },
    // Nodata (sea, outside the survey) is a large negative number in DHM.
    { type: "filters.range", limits: "Z[-50:400]" },
    // Keep the LAS bounds inside the sheet, as for the point cloud.
    { type: "filters.crop", bounds: `([${cell[0] * 1000},${cell[0] * 1000 + 999.99}],[${cell[1] * 1000},${cell[1] * 1000 + 999.99}])` },
    { type: "filters.assign", value: ["Classification = 2", "ReturnNumber = 1", "NumberOfReturns = 1"] },
    { type: "writers.las", filename: out + ".part.laz", compression: true, minor_version: 2, dataformat_id: 1,
      scale_x: 0.01, scale_y: 0.01, scale_z: 0.01, offset_x: cell[0] * 1000, offset_y: cell[1] * 1000, offset_z: 0 },
  ];
  const spec = out + ".pipeline.json";
  await writeFile(spec, JSON.stringify({ pipeline }));
  try {
    await promisify(execFile)(pdal[0], [...pdal.slice(1), "pipeline", spec], { maxBuffer: 1 << 24 });
    // An all-sea tile: no points (PDAL may skip the file entirely), nothing to render from.
    if (!existsSync(out + ".part.laz") || (await pointCount(out + ".part.laz")) === 0) {
      await rm(out + ".part.laz", { force: true });
      await writeFile(root + "/data/" + id(cell) + ".empty", "");
      console.log("empty", id(cell));
      return;
    }
    await rename(out + ".part.laz", out);
  } finally {
    await rm(spec, { force: true });
  }
  console.log("laz", id(cell));
}

const intersects = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
function envelope(geometry) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const walk = c => {
    if (typeof c[0] === "number") {
      box[0] = Math.min(box[0], c[0]); box[1] = Math.min(box[1], c[1]);
      box[2] = Math.max(box[2], c[0]); box[3] = Math.max(box[3], c[1]);
    } else c.forEach(walk);
  };
  walk(geometry.coordinates);
  return box;
}

// One request per layer and block; a box the server will not return in full is split in four.
async function features(layer, box, depth = 0) {
  const data = await get(WFS, {
    service: "WFS", version: "2.0.0", request: "GetFeature", typeNames: "geodkv_v001:" + layer + "_current",
    bbox: [...box, "EPSG:25832"].join(","), srsName: "EPSG:25832", outputFormat: "application/json",
  }, readJson, { label: layer });
  const matched = Number(data.numberMatched ?? data.totalFeatures);
  // Without a usable count a split would never end; fail instead.
  if (!Number.isSafeInteger(matched) || !Array.isArray(data.features)) throw Error("No feature count from WFS for " + layer);
  if (matched === data.features.length) return data.features;
  if (depth >= 6) throw Error("Partial WFS response for " + layer);
  const [x0, y0, x1, y1] = box, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const parts = [];
  for (const quarter of [[x0, y0, mx, my], [mx, y0, x1, my], [x0, my, mx, y1], [mx, my, x1, y1]])
    parts.push(...await features(layer, quarter, depth + 1));
  const seen = new Set();
  return parts.filter(f => f.id == null || (!seen.has(f.id) && seen.add(f.id)));
}

async function wfs(ids) {
  const blocks = JSON.parse(await readFile(resolve(process.env.BLOCKS), "utf8"));
  const wanted = blocks.filter(b => ids.includes(b.id));
  if (wanted.length !== ids.length) throw Error("Unknown block id");
  await pool(wanted, async block => {
    const dir = root + "/wfs/" + block.id;
    if (existsSync(dir + "/done")) return;
    await mkdir(dir, { recursive: true });
    const xs = block.sheets.map(c => c[0]), ys = block.sheets.map(c => c[1]);
    // The same 5 m bleed as download.mjs, around the block's target sheets.
    const box = [Math.min(...xs) * 1000 - 5, Math.min(...ys) * 1000 - 5, Math.max(...xs) * 1000 + 1005, Math.max(...ys) * 1000 + 1005];
    for (const layer of LAYERS) {
      if (existsSync(dir + "/" + layer + ".done")) continue;
      const all = (await features(layer, box))
        .filter(({ properties }) => layer !== "vandloebsmidte" || properties.synligVandloebsmidte === true)
        .map(({ geometry, properties }) => ({ geometry, path: properties.vejmidtetype === "Sti", box: envelope(geometry) }));
      for (const [e, n] of block.sheets) {
        const sheet = [e * 1000 - 5, n * 1000 - 5, e * 1000 + 1005, n * 1000 + 1005];
        const mine = all.filter(f => intersects(f.box, sheet)).map(({ geometry, path }) => ({ geometry, path }));
        await writeFile(dir + "/" + n + "_" + e + "." + layer + ".json", JSON.stringify(mine));
      }
      await writeFile(dir + "/" + layer + ".done", "");
    }
    await writeFile(dir + "/done", "");
    console.log("wfs", block.id);
  });
}

// The point-cloud block re-planned with the converted LAZ sizes, so block.mjs accepts the staged
// inputs as complete. Cells without a Terræn tile (open sea) drop out of the block and its ring.
async function block(blockId) {
  const blocks = JSON.parse(await readFile(resolve(process.env.BLOCKS), "utf8"));
  const original = blocks.find(b => b.id === blockId);
  if (!original) throw Error("Unknown block id");
  // SIZES may name a {"<north>_<east>": LAZ bytes} map (0 = no tile) when the files are elsewhere.
  const sizes = process.env.SIZES ? JSON.parse(await readFile(resolve(process.env.SIZES), "utf8")) : null;
  const sized = [];
  for (const [e, n] of [...original.sheets, ...original.ring]) {
    const path = root + "/data/" + n + "_" + e + ".laz";
    if (sizes && !(n + "_" + e in sizes)) throw Error("No size for " + n + "_" + e);
    const bytes = sizes ? sizes[n + "_" + e] : existsSync(path) && (await stat(path)).size;
    if (bytes) sized.push([e, n, bytes]);
  }
  const { plan } = await import("./blocks.mjs");
  const result = plan(sized, original.size).find(b => b.id === blockId);
  if (!result) throw Error("No DTM sheets in block " + blockId);
  // Only the original targets; a ring cell can be the only land in a neighbouring block.
  const targets = new Set(original.sheets.map(([e, n]) => e + "," + n));
  if (result.sheets.some(([e, n]) => !targets.has(e + "," + n))) throw Error("Unexpected target");
  console.log(JSON.stringify([result]));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, ...rest] = process.argv.slice(2);
  try {
    if (mode === "--catalog") await catalog();
    else if (mode === "--block") await block(rest[0]);
    else if (mode === "--tiles") await tiles();
    else if (mode === "--laz") await laz();
    else if (mode === "--wfs") await wfs(rest);
    else throw Error("Use --catalog, --tiles, --laz, --wfs <block id>... or --block <id>");
  } catch (error) {
    report();
    exitFor(error);
  }
  report();
}
function report() {
  console.error("requests", stats.requests, "MB", (stats.bytes / 1e6).toFixed(1), "throttled", stats.throttled, "failed", stats.failed);
}
