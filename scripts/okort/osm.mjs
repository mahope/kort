// OpenStreetMap paths per sheet, for the paths GeoDanmark lacks (mostly small forest paths).
// node osm.mjs <paths.geojson> <block id>...  ->  $WORK/wfs/<block>/<north>_<east>.osm.json
//
// The input is GDAL GeoJSON (one feature per line; GeoJSONSeq is always WGS 84) in EPSG:25832 with a highway property, for example from the Geofabrik
// Denmark extract (README). Data © OpenStreetMap contributors, ODbL: the credit must show on the
// map and in the PDF wherever sheets rendered with these files are used.
import { createReadStream } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
import { root } from "./grid.mjs";

export const KINDS = new Set(["path", "footway", "bridleway", "track", "steps"]);

export function envelope(coordinates) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const walk = c => {
    if (typeof c[0] === "number") {
      box[0] = Math.min(box[0], c[0]); box[1] = Math.min(box[1], c[1]);
      box[2] = Math.max(box[2], c[0]); box[3] = Math.max(box[3], c[1]);
    } else c.forEach(walk);
  };
  walk(coordinates);
  return box;
}

/** Sheet keys "<north>_<east>" whose box plus a 5 m bleed meets the envelope. */
export function sheetsFor([x0, y0, x1, y1]) {
  const keys = [];
  for (let n = Math.floor((y0 - 5) / 1000); n <= Math.floor((y1 + 5) / 1000); n++)
    for (let e = Math.floor((x0 - 5) / 1000); e <= Math.floor((x1 + 5) / 1000); e++) keys.push(n + "_" + e);
  return keys;
}

if (process.argv[1] === import.meta.filename) {
  const [input, ...ids] = process.argv.slice(2);
  const blocks = JSON.parse(await readFile(resolve(process.env.BLOCKS), "utf8"));
  const owner = new Map();
  for (const block of blocks.filter(b => ids.includes(b.id)))
    for (const [e, n] of block.sheets) owner.set(n + "_" + e, block.id);
  if (!owner.size) throw Error("No sheets for the given blocks");
  const out = new Map([...owner.keys()].map(k => [k, []]));
  for await (const raw of createInterface({ input: createReadStream(input) })) {
    // GDAL's GeoJSON writer puts one feature per line, followed by a comma.
    const line = raw.trim().replace(/,$/, "");
    if (!line.startsWith('{ "type": "Feature"') && !line.startsWith('{"type":"Feature"')) continue;
    const { geometry, properties } = JSON.parse(line);
    if (!KINDS.has(properties?.highway) || !["LineString", "MultiLineString"].includes(geometry?.type)) continue;
    for (const key of sheetsFor(envelope(geometry.coordinates)))
      out.get(key)?.push({ geometry, kind: properties.highway });
  }
  for (const [key, features] of out) {
    const dir = root + "/wfs/" + owner.get(key);
    await mkdir(dir, { recursive: true });
    await writeFile(dir + "/" + key + ".osm.json", JSON.stringify(features));
  }
  console.log(out.size, "sheets,", [...out.values()].reduce((s, f) => s + f.length, 0), "features");
}
