// Vegetation from the surface model: DHM Overflade (DSM) minus Terræn (DTM) is the height of trees,
// bushes and buildings above the ground (see README, "Vegetation from the surface model").
//
//   node dsm.mjs --laz        synthetic point cloud per sheet          -> $WORK/data/<n>_<e>.laz
//   node dsm.mjs --raster     canopy classes per sheet (PNG, 0.8 m)    -> $WORK/veg/<n>_<e>.png
//
// Inputs: $WORK/dtm/<n>_<e>.tif and $WORK/dsm/<n>_<e>.tif (dtm.mjs --tiles with DTM_DATASET=Terraen and
// =Overflade), GeoDanmark buildings from dtm.mjs --wfs ($WORK/wfs/<block>/<n>_<e>.bygning.json or
// $WORK/data/<n>_<e>.bygning.json). No network.
//
// --laz writes, per STEP (default 0.8 m) cell, one ground point (class 2) at the mean DTM height and,
// where the canopy is at least MIN_HEIGHT (default 0.5 m) and the cell is not a building, a first
// return at the highest DSM height (class 3, 4 or 5 by height). Karttapullautin's own rules then see
// open land (only ground and low hits: yellow), 1-3.4 m vegetation (its green zones) and tall canopy
// (only "high" hits: white). The file is LAS 1.2 point format 1; with PDAL set (as for dtm.mjs) it is
// compressed to LAZ, otherwise it stays uncompressed under the .laz name, which 2.16.1 reads as well.
import { execFile } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

/** Canopy classes for the direct raster and the statistics. */
export const NODATA = 0, OPEN = 1, LOW = 2, FOREST = 3;
/** Open below 0.5 m, low vegetation up to 3 m, forest above (task thresholds, not field-calibrated). */
export const THRESHOLDS = { low: 0.5, forest: 3 };
// DHM marks sea and holes with a large negative value.
const valid = z => Number.isFinite(z) && z > -50 && z < 400;

export function canopyClass(height, t = THRESHOLDS) {
  if (!Number.isFinite(height)) return NODATA;
  return height < t.low ? OPEN : height < t.forest ? LOW : FOREST;
}

// ---- GeoTIFF georeferencing -------------------------------------------------------------------

const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8, 17: 8, 18: 8 };

/** Width, height, pixel size and top-left corner from the first IFD of a classic or BigTIFF header. */
export function tiffGeo(buffer) {
  const little = buffer.toString("latin1", 0, 2) === "II";
  if (!little && buffer.toString("latin1", 0, 2) !== "MM") throw Error("Not a TIFF");
  const u16 = o => little ? buffer.readUInt16LE(o) : buffer.readUInt16BE(o);
  const u32 = o => little ? buffer.readUInt32LE(o) : buffer.readUInt32BE(o);
  const u64 = o => Number(little ? buffer.readBigUInt64LE(o) : buffer.readBigUInt64BE(o));
  const f64 = o => little ? buffer.readDoubleLE(o) : buffer.readDoubleBE(o);
  const big = u16(2) === 43;
  if (!big && u16(2) !== 42) throw Error("Not a TIFF");
  const ifd = big ? u64(8) : u32(4);
  if (ifd + (big ? 8 : 2) > buffer.length) throw Error("TIFF header longer than the bytes read");
  const count = big ? u64(ifd) : u16(ifd);
  const entry = big ? 20 : 12, first = ifd + (big ? 8 : 2), inline = big ? 8 : 4;
  const tags = {};
  for (let i = 0; i < count; i++) {
    const at = first + i * entry;
    if (at + entry > buffer.length) throw Error("TIFF header longer than the bytes read");
    const tag = u16(at), type = u16(at + 2), n = big ? u64(at + 4) : u32(at + 4);
    const size = (TYPE_SIZE[type] || 1) * n;
    const data = size <= inline ? at + (big ? 12 : 8) : big ? u64(at + 12) : u32(at + 8);
    if (data + Math.min(size, 64 * (TYPE_SIZE[type] || 1)) > buffer.length) throw Error("TIFF header longer than the bytes read");
    if (data + size > buffer.length) throw Error("TIFF header longer than the bytes read");
    const read = k => type === 3 ? u16(data + 2 * k) : type === 4 ? u32(data + 4 * k) : type === 16 ? u64(data + 8 * k) : type === 12 ? f64(data + 8 * k) : NaN;
    tags[tag] = Array.from({ length: Math.min(n, 64) }, (_, k) => read(k));
  }
  const width = tags[256]?.[0], height = tags[257]?.[0], scale = tags[33550], tie = tags[33922];
  if (!width || !height || !scale || !tie) throw Error("GeoTIFF lacks size, pixel scale or tie point");
  if (tie[0] !== 0 || tie[1] !== 0) throw Error("Tie point is not the top-left pixel");
  // GTRasterTypeGeoKey 1025 = 2 (PixelIsPoint) shifts the corner by half a pixel; keys are in tag 34735.
  const keys = tags[34735] || [];
  let point = false;
  for (let k = 4; k + 3 < keys.length; k += 4) if (keys[k] === 1025 && keys[k + 1] === 0) point = keys[k + 3] === 2;
  const half = point ? 0.5 : 0;
  return { width, height, dx: scale[0], dy: scale[1], left: tie[3] - half * scale[0], top: tie[4] + half * scale[1] };
}

/** Read a 1 km tile as Float32Array (row 0 north) and check that it covers exactly that kilometre. */
export async function readTile(path, [e, n]) {
  // Read the whole tile (about 25 MB): non-COG writers may put the IFD and GeoKeys after the strips.
  const file = await readFile(path);
  const geo = tiffGeo(file);
  const near = (a, b) => Math.abs(a - b) < 1e-3;
  if (!near(geo.left, e * 1000) || !near(geo.top, n * 1000 + 1000) || !near(geo.dx * geo.width, 1000) || !near(geo.dy * geo.height, 1000))
    throw Error(`${path} does not cover ${n}_${e}: ${JSON.stringify(geo)}`);
  const { default: sharp } = await import("sharp");
  const { data, info } = await sharp(file, { limitInputPixels: false, unlimited: true }).extractChannel(0).raw({ depth: "float" }).toBuffer({ resolveWithObject: true });
  if (info.width !== geo.width || info.height !== geo.height || info.channels !== 1) throw Error(path + " is not a single-band raster");
  return { z: new Float32Array(data.buffer, data.byteOffset, info.width * info.height), size: info.width, res: geo.dx };
}

// ---- Building mask ----------------------------------------------------------------------------

function rings(geometry) {
  if (geometry.type === "Polygon") return geometry.coordinates;
  if (geometry.type === "MultiPolygon") return geometry.coordinates.flat();
  return [];
}

/**
 * Raster mask (1 = building) over a size x size grid of res metres with its top-left corner at
 * (left, top), filled at pixel centres (even-odd, so courtyards stay open) and grown by pad metres,
 * because the DSM's roof edges spill a little beyond the GeoDanmark footprint.
 */
export function buildingMask(features, left, top, size, res, pad = 1.2) {
  const mask = new Uint8Array(size * size);
  for (const { geometry } of features) {
    const all = rings(geometry);
    if (!all.length) continue;
    let y0 = Infinity, y1 = -Infinity;
    for (const ring of all) for (const [, y] of ring) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const r0 = Math.max(0, Math.floor((top - y1) / res)), r1 = Math.min(size - 1, Math.ceil((top - y0) / res));
    for (let r = r0; r <= r1; r++) {
      const y = top - (r + 0.5) * res, xs = [];
      for (const ring of all)
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [xa, ya] = ring[i], [xb, yb] = ring[j];
          if ((ya > y) !== (yb > y)) xs.push(xa + (y - ya) / (yb - ya) * (xb - xa));
        }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil((xs[k] - left) / res - 0.5)), c1 = Math.min(size - 1, Math.floor((xs[k + 1] - left) / res - 0.5));
        for (let c = c0; c <= c1; c++) mask[r * size + c] = 1;
      }
    }
  }
  return dilate(mask, size, Math.round(pad / res));
}

/** Grow a square 0/1 mask by r pixels (square structuring element, separable). */
export function dilate(mask, size, r) {
  if (r <= 0) return mask;
  const pass = (src, horizontal) => {
    const out = new Uint8Array(src.length);
    for (let a = 0; a < size; a++) {
      let run = -Infinity; // distance-limited sweep both ways
      for (let b = 0; b < size; b++) { const i = horizontal ? a * size + b : b * size + a; if (src[i]) run = b; if (b - run <= r) out[i] = 1; }
      run = Infinity;
      for (let b = size - 1; b >= 0; b--) { const i = horizontal ? a * size + b : b * size + a; if (src[i]) run = b; if (run - b <= r) out[i] = 1; }
    }
    return out;
  };
  return pass(pass(mask, true), false);
}

// ---- Canopy cells -----------------------------------------------------------------------------

/**
 * Aggregate 0.4 m DTM/DSM pixels into cells of `factor` x `factor` pixels: ground is the mean DTM,
 * surface the highest DSM, canopy their difference (0 on buildings, NaN where the DTM has no data).
 */
export function canopyCells(dtm, dsm, mask, size, factor) {
  const n = Math.floor(size / factor);
  const ground = new Float32Array(n * n), canopy = new Float32Array(n * n);
  for (let cy = 0; cy < n; cy++)
    for (let cx = 0; cx < n; cx++) {
      let sum = 0, count = 0, top = -Infinity, built = false;
      for (let y = cy * factor; y < (cy + 1) * factor; y++)
        for (let x = cx * factor; x < (cx + 1) * factor; x++) {
          const i = y * size + x;
          if (valid(dtm[i])) { sum += dtm[i]; count++; }
          if (valid(dsm[i])) top = Math.max(top, dsm[i]);
          if (mask?.[i]) built = true;
        }
      const c = cy * n + cx;
      ground[c] = count ? sum / count : NaN;
      // Water and holes in the DSM, and every building, count as bare ground.
      canopy[c] = !count ? NaN : built || top === -Infinity ? 0 : Math.max(0, top - ground[c]);
    }
  return { ground, canopy, n };
}

/** Majority filter (radius r) over canopy classes; NODATA never wins and stays NODATA. */
export function smoothClasses(classes, n, r = 2) {
  const out = new Uint8Array(classes.length);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      if (classes[i] === NODATA) continue;
      const counts = [0, 0, 0, 0];
      for (let v = Math.max(0, y - r); v <= Math.min(n - 1, y + r); v++)
        for (let u = Math.max(0, x - r); u <= Math.min(n - 1, x + r); u++) counts[classes[v * n + u]]++;
      let best = classes[i];
      for (const k of [OPEN, LOW, FOREST]) if (counts[k] > counts[best]) best = k;
      out[i] = best;
    }
  return out;
}

// ---- Synthetic point cloud --------------------------------------------------------------------

/** ASPRS class for a vegetation return by height above ground: low 3, medium 4, high 5. */
export const vegetationClass = h => h < 2 ? 3 : h < 5 ? 4 : 5;

/**
 * Points for one sheet: { x, y, z: Float64Array, cls, ret: Uint8Array } where ret packs the LAS
 * return byte (return number | number of returns << 3). Cell centres, row 0 north.
 */
export function syntheticPoints({ ground, canopy, n }, left, top, step, minHeight = THRESHOLDS.low) {
  let total = 0;
  for (let c = 0; c < n * n; c++) if (Number.isFinite(ground[c])) total += canopy[c] >= minHeight ? 2 : 1;
  const x = new Float64Array(total), y = new Float64Array(total), z = new Float64Array(total);
  const cls = new Uint8Array(total), ret = new Uint8Array(total);
  let p = 0;
  for (let cy = 0; cy < n; cy++)
    for (let cx = 0; cx < n; cx++) {
      const c = cy * n + cx;
      if (!Number.isFinite(ground[c])) continue;
      const px = left + (cx + 0.5) * step, py = top - (cy + 0.5) * step;
      if (canopy[c] >= minHeight) {
        // First of two returns at the canopy top, then the ground as the last return.
        x[p] = px; y[p] = py; z[p] = ground[c] + canopy[c]; cls[p] = vegetationClass(canopy[c]); ret[p++] = 1 | (2 << 3);
        x[p] = px; y[p] = py; z[p] = ground[c]; cls[p] = 2; ret[p++] = 2 | (2 << 3);
      } else {
        x[p] = px; y[p] = py; z[p] = ground[c]; cls[p] = 2; ret[p++] = 1 | (1 << 3);
      }
    }
  return { x, y, z, cls, ret, count: total };
}

const HEADER = 227, RECORD = 28;

/** LAS 1.2, point data format 1, no VLRs; scale 1 cm, offset at the sheet's south-west corner. */
export function lasBuffer(points, offset) {
  const { x, y, z, cls, ret, count } = points;
  const buf = Buffer.alloc(HEADER + RECORD * count);
  buf.write("LASF", 0, "latin1");
  buf.writeUInt8(1, 24); buf.writeUInt8(2, 25);
  buf.write("kort.mahoje.dk", 26, "latin1");
  buf.write("okort dsm.mjs", 58, "latin1");
  buf.writeUInt16LE(HEADER, 94);
  buf.writeUInt32LE(HEADER, 96);
  buf.writeUInt32LE(0, 100);
  buf.writeUInt8(1, 104);
  buf.writeUInt16LE(RECORD, 105);
  buf.writeUInt32LE(count, 107);
  const byReturn = [0, 0, 0, 0, 0];
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const scale = 0.01;
  for (let i = 0; i < count; i++) {
    const at = HEADER + i * RECORD;
    const X = Math.round((x[i] - offset[0]) / scale), Y = Math.round((y[i] - offset[1]) / scale), Z = Math.round((z[i] - offset[2]) / scale);
    buf.writeInt32LE(X, at); buf.writeInt32LE(Y, at + 4); buf.writeInt32LE(Z, at + 8);
    buf.writeUInt8(ret[i], at + 14);
    buf.writeUInt8(cls[i], at + 15);
    byReturn[(ret[i] & 7) - 1]++;
    const rx = offset[0] + X * scale, ry = offset[1] + Y * scale, rz = offset[2] + Z * scale;
    minX = Math.min(minX, rx); maxX = Math.max(maxX, rx); minY = Math.min(minY, ry); maxY = Math.max(maxY, ry); minZ = Math.min(minZ, rz); maxZ = Math.max(maxZ, rz);
  }
  byReturn.forEach((v, k) => buf.writeUInt32LE(v, 111 + 4 * k));
  [scale, scale, scale, ...offset].forEach((v, k) => buf.writeDoubleLE(v, 131 + 8 * k));
  if (!count) minX = minY = minZ = maxX = maxY = maxZ = 0;
  [maxX, minX, maxY, minY, maxZ, minZ].forEach((v, k) => buf.writeDoubleLE(v, 179 + 8 * k));
  return buf;
}

// ---- CLI --------------------------------------------------------------------------------------

/** GeoDanmark building features for a sheet, wherever dtm.mjs --wfs or block staging left them. */
export function buildingFile(root, key) {
  const direct = root + "/data/" + key + ".bygning.json";
  if (existsSync(direct)) return direct;
  if (!existsSync(root + "/wfs")) return null;
  for (const block of readdirSync(root + "/wfs")) {
    const path = root + "/wfs/" + block + "/" + key + ".bygning.json";
    if (existsSync(path)) return path;
  }
  return null;
}

/** Cells per side when STEP metres are aggregated from res-metre pixels; STEP must be a whole multiple. */
export function stepFactor(step, res) {
  const factor = Math.round(step / res);
  if (factor < 1 || Math.abs(factor * res - step) > 1e-6) throw Error(`STEP ${step} m is not a whole multiple of the ${res} m grid`);
  return factor;
}

async function sheetCells(root, cell, step) {
  const [e, n] = cell, key = n + "_" + e;
  const dtm = await readTile(root + "/dtm/" + key + ".tif", cell);
  const dsm = await readTile(root + "/dsm/" + key + ".tif", cell);
  if (dtm.size !== dsm.size || dtm.res !== dsm.res) throw Error("DTM and DSM grids differ for " + key);
  const factor = stepFactor(step, dtm.res);
  const file = buildingFile(root, key);
  const mask = file ? buildingMask(JSON.parse(await readFile(file, "utf8")), e * 1000, n * 1000 + 1000, dtm.size, dtm.res) : null;
  return { ...canopyCells(dtm.z, dsm.z, mask, dtm.size, factor), res: dtm.res, masked: !!file };
}

function shares(canopy) {
  const counts = [0, 0, 0, 0];
  for (const h of canopy) counts[canopyClass(h)]++;
  const land = counts[1] + counts[2] + counts[3] || 1;
  return { open: +(counts[1] / land).toFixed(3), low: +(counts[2] / land).toFixed(3), forest: +(counts[3] / land).toFixed(3) };
}

async function laz(root, list) {
  const step = Number(process.env.STEP || 0.8), minHeight = Number(process.env.MIN_HEIGHT ?? THRESHOLDS.low);
  const pdal = process.env.PDAL ? process.env.PDAL.split(" ") : null;
  await mkdir(root + "/data", { recursive: true });
  for (const cell of list) {
    const [e, n] = cell, key = n + "_" + e, out = root + "/data/" + key + ".laz";
    if (existsSync(out) || existsSync(root + "/data/" + key + ".empty")) {
      // A .laz from dtm.mjs --laz (DTM only) would silently win here, so say which file is kept.
      console.log("skip", key, "already has", existsSync(out) ? out : key + ".empty", "(delete it to rebuild from the DSM)");
      continue;
    }
    const missing = ["dtm", "dsm"].filter(d => !existsSync(root + "/" + d + "/" + key + ".tif"));
    if (missing.length) { console.warn("WARN", key, "missing", missing.join(" and "), "tile: the sheet stays a hole"); continue; }
    const start = Date.now();
    const sheet = await sheetCells(root, cell, step);
    const points = syntheticPoints(sheet, e * 1000, n * 1000 + 1000, step, minHeight);
    if (!points.count) { await writeFile(root + "/data/" + key + ".empty", ""); continue; }
    const part = out + ".part.las";
    await writeFile(part, lasBuffer(points, [e * 1000, n * 1000, 0]));
    if (pdal) {
      await promisify(execFile)(pdal[0], [...pdal.slice(1), "translate", part, out + ".part.laz",
        "--writers.las.compression=true", "--writers.las.minor_version=2", "--writers.las.dataformat_id=1"]);
      await rm(part);
      await rename(out + ".part.laz", out);
    } else await rename(part, out);
    console.log("laz", key, points.count, "points", (Date.now() - start) / 1000 + " s", sheet.masked ? "" : "NO BUILDING MASK", JSON.stringify(shares(sheet.canopy)));
  }
}

/** Canopy classes as a palette PNG (0 nodata, 1 open, 2 low, 3 forest), smoothed, 0.8 m per pixel. */
async function raster(root, list) {
  const { default: sharp } = await import("sharp");
  await mkdir(root + "/veg", { recursive: true });
  for (const cell of list) {
    const [e, n] = cell, key = n + "_" + e;
    const missing = ["dtm", "dsm"].filter(d => !existsSync(root + "/" + d + "/" + key + ".tif"));
    if (missing.length) { console.warn("WARN", key, "missing", missing.join(" and "), "tile"); continue; }
    const sheet = await sheetCells(root, cell, 0.8);
    const classes = smoothClasses(Uint8Array.from(sheet.canopy, h => canopyClass(h)), sheet.n);
    await sharp(Buffer.from(classes), { raw: { width: sheet.n, height: sheet.n, channels: 1 } }).png().toFile(root + "/veg/" + key + ".png");
    console.log("raster", key, JSON.stringify(shares(sheet.canopy)));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { cells: grid, root } = await import("./grid.mjs");
  const mode = process.argv[2];
  if (mode === "--laz") await laz(root, grid);
  else if (mode === "--raster") await raster(root, grid);
  else throw Error("Use --laz or --raster");
}
