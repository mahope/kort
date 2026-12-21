// Synthetic 3 x 3 km test area for the surface-model vegetation (README, "Vegetation from the surface
// model"): DTM and DSM GeoTIFFs plus GeoDanmark-shaped buildings, so the whole chain
// (dsm.mjs --laz, render.mjs) can run without downloading anything.
//
//   WORK=<dir> node dsm-fixture.mjs      -> $WORK/dtm, $WORK/dsm, $WORK/data/*.json, $WORK/grid.json
//
// The centre sheet 6000_600 holds, west to east, a field, a mature forest (18 m), scrub (2 m), a young
// plantation (4.5 m, under the 8 m roof of zone3) and a 9 m building; the eight neighbours are field
// with a forest strip, so the centre renders with real neighbours.
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

/**
 * Uncompressed little-endian float32 GeoTIFF (one strip, PixelIsArea) for a size x size grid. With
 * ifdLast the pixels come first and the IFD and GeoKeys after them, as non-COG writers often do.
 */
export function geoTiff(z, size, left, top, res, { ifdLast = false } = {}) {
  const entries = [];
  const extra = [];
  let extraAt = 8 + 2 + 16 * 12 + 4; // header, entry count, room for 16 entries, next-IFD offset
  const add = (tag, type, values) => {
    const width = { 3: 2, 4: 4, 12: 8 }[type], bytes = values.length * width;
    if (bytes <= 4) entries.push({ tag, type, count: values.length, values });
    else { entries.push({ tag, type, count: values.length, offset: extraAt, values }); extra.push({ at: extraAt, type, values }); extraAt += bytes; }
  };
  const pixels = size * size * 4;
  add(256, 4, [size]); add(257, 4, [size]); add(258, 3, [32]); add(259, 3, [1]); add(262, 3, [1]);
  add(273, 4, [0]); // strip offset, patched below
  add(277, 3, [1]); add(278, 4, [size]); add(279, 4, [pixels]); add(284, 3, [1]); add(339, 3, [3]);
  add(33550, 12, [res, res, 0]);
  add(33922, 12, [0, 0, 0, left, top, 0]);
  // GeoKeyDirectory: version 1.1.0, 2 keys: model type projected, raster type PixelIsArea; EPSG 25832.
  add(34735, 3, [1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, 25832]);
  const dataAt = extraAt;
  const buf = Buffer.alloc(dataAt + pixels);
  buf.write("II", 0, "latin1"); buf.writeUInt16LE(42, 2); buf.writeUInt32LE(8, 4);
  buf.writeUInt16LE(entries.length, 8);
  entries.sort((a, b) => a.tag - b.tag).forEach((e, i) => {
    const at = 10 + i * 12;
    buf.writeUInt16LE(e.tag, at); buf.writeUInt16LE(e.type, at + 2); buf.writeUInt32LE(e.count, at + 4);
    if (e.tag === 273) buf.writeUInt32LE(dataAt, at + 8);
    else if (e.offset !== undefined) buf.writeUInt32LE(e.offset, at + 8);
    else e.values.forEach((v, k) => e.type === 3 ? buf.writeUInt16LE(v, at + 8 + 2 * k) : buf.writeUInt32LE(v, at + 8));
  });
  buf.writeUInt32LE(0, 10 + entries.length * 12);
  for (const { at, type, values } of extra)
    values.forEach((v, k) => type === 12 ? buf.writeDoubleLE(v, at + 8 * k) : type === 3 ? buf.writeUInt16LE(v, at + 2 * k) : buf.writeUInt32LE(v, at + 4 * k));
  Buffer.from(z.buffer, z.byteOffset, pixels).copy(buf, dataAt);
  if (!ifdLast) return buf;
  // Move the pixels to offset 8 and shift every pointer into the header region by their length.
  const moved = Buffer.concat([buf.subarray(0, 8), buf.subarray(dataAt), buf.subarray(8, dataAt)]);
  moved.writeUInt32LE(8 + pixels, 4);
  entries.forEach((e, i) => {
    const at = 8 + pixels + 2 + i * 12;
    if (e.tag === 273) moved.writeUInt32LE(8, at + 8);
    else if (e.offset !== undefined) moved.writeUInt32LE(e.offset + pixels, at + 8);
  });
  return moved;
}

const RES = 0.4, SIZE = 2500;
// Gentle hills so contours appear; x, y in metres (EPSG:25832).
const ground = (x, y) => 40 + 6 * Math.sin(x / 260) * Math.cos(y / 310) + 0.004 * (x - 600000);
const building = { x0: 600820, x1: 600860, y0: 6000480, y1: 6000520 };

function canopy(x, y, centre) {
  // Rough canopy: stable pseudo-random gaps so the forest is not a flat lid.
  const noise = ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 + 1) % 1;
  if (!centre) return y % 1000 > 400 && y % 1000 < 600 ? 16 + 4 * noise : 0.1 * noise;
  const ex = x - 600000;
  if (x >= building.x0 && x <= building.x1 && y >= building.y0 && y <= building.y1) return 9;
  if (ex < 200) return 0.2 * noise;              // field
  if (ex < 450) return noise < 0.08 ? 0.5 : 18;  // mature forest with a few gaps
  if (ex < 600) return 1.4 + 1.2 * noise;        // scrub
  if (ex < 800) return 3.6 + 1.6 * noise;        // young plantation
  return 0.2 * noise;                             // field around the building
}

export async function fixture(root) {
  await mkdir(root + "/dtm", { recursive: true });
  await mkdir(root + "/dsm", { recursive: true });
  await mkdir(root + "/data", { recursive: true });
  const grid = [];
  for (let e = 599; e <= 601; e++)
    for (let n = 5999; n <= 6001; n++) {
      grid.push([e, n]);
      const dtm = new Float32Array(SIZE * SIZE), dsm = new Float32Array(SIZE * SIZE);
      for (let r = 0; r < SIZE; r++)
        for (let c = 0; c < SIZE; c++) {
          const x = e * 1000 + (c + 0.5) * RES, y = n * 1000 + 1000 - (r + 0.5) * RES, g = ground(x, y);
          dtm[r * SIZE + c] = g;
          dsm[r * SIZE + c] = g + canopy(x, y, e === 600 && n === 6000);
        }
      const key = n + "_" + e;
      await writeFile(root + "/dtm/" + key + ".tif", geoTiff(dtm, SIZE, e * 1000, n * 1000 + 1000, RES));
      await writeFile(root + "/dsm/" + key + ".tif", geoTiff(dsm, SIZE, e * 1000, n * 1000 + 1000, RES));
      const { x0, x1, y0, y1 } = building;
      const houses = e === 600 && n === 6000 ? [{ geometry: { type: "Polygon", coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] } }] : [];
      // The renderer needs every WFS layer beside the LAZ; only buildings carry anything here.
      for (const layer of ["vejmidte", "soe", "vandloebsmidte", "hegn"]) await writeFile(root + "/data/" + key + "." + layer + ".json", "[]");
      await writeFile(root + "/data/" + key + ".bygning.json", JSON.stringify(houses));
    }
  await writeFile(root + "/grid.json", JSON.stringify(grid));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.WORK) throw Error("Set WORK to an empty directory");
  await fixture(process.env.WORK);
}
