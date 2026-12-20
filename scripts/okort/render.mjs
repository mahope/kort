import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { homedir } from "node:os";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { validSheet, world } from "./resume.mjs";
import sharp from "sharp";
import { cells, root } from "./grid.mjs";

const pilot = homedir() + "/dev/tools/karttapullautin-2.16.1/target/release/pullauta";
const binary = process.env.PULLAUTA || (existsSync(pilot) ? pilot : "pullauta");
const styles = {
  soe: 'fill="#55bcef" stroke="#0086cb" stroke-width="1.5"',
  vandloebsmidte: 'stroke="#0086cb" stroke-width="1.6"',
  hegn: 'stroke="#252525" stroke-width="1" stroke-dasharray="6 2 1 2"',
  vejmidte: 'stroke="#171717" stroke-width="2.1"',
  bygning: 'fill="#171717"',
};
function lines(geometry) {
  switch (geometry.type) {
    case "LineString":
      return [geometry.coordinates];
    case "MultiLineString":
    case "Polygon":
      return geometry.coordinates;
    case "MultiPolygon":
      return geometry.coordinates.flat();
    default:
      throw Error("Unexpected WFS geometry " + geometry.type);
  }
}
// A DTM has only ground points, which 2.16.1 counts as open land everywhere: no yellow, no green.
let ini = await readFile(new URL("pullauta.ini", import.meta.url), "utf8");
if (process.env.SOURCE === "dtm") {
  if (!/^yellowthresold=/m.test(ini)) throw Error("pullauta.ini lacks yellowthresold");
  ini = ini.replace(/^yellowthresold=.*$/m, "yellowthresold=9");
}
const scratch = resolve(root, ".okort-batch");
const groups = new Map();
for (const [e, n] of cells) {
  if (await validSheet(root + "/sheets/" + n + "_" + e, [e, n])) continue;
  const tile = Math.floor(n / 2) + "_" + Math.floor(e / 2);
  if (!groups.has(tile)) groups.set(tile, []);
  groups.get(tile).push([e, n]);
}

// A 2x2 group shares one extraction of its 4x4 neighbourhood.
for (const group of groups.values()) {
  const targets = new Set(group.map(([e, n]) => n + "_" + e));
  const inputs = new Set(targets);
  for (const [e, n] of group)
    for (let x = e - 1; x <= e + 1; x++)
      for (let y = n - 1; y <= n + 1; y++)
        if (existsSync(root + "/data/" + y + "_" + x + ".laz")) inputs.add(y + "_" + x);

  await rm(scratch, { recursive: true, force: true });
  await mkdir(scratch + "/in", { recursive: true });
  await mkdir(scratch + "/out");
  try {
    await writeFile(scratch + "/pullauta.ini", ini);
    for (const id of inputs) {
      await symlink(resolve(root, "data", id + ".laz"), scratch + "/in/" + id + ".laz");
      // 2.16.1 plan.rs builds dependencies before excluding existing outputs.
      if (!targets.has(id)) await writeFile(scratch + "/out/" + id + ".png", "");
    }
    await promisify(execFile)(binary, [], {
      cwd: scratch,
      env: { ...process.env, RAYON_NUM_THREADS: "2" },
    });
    for (const [e, n] of group) await compose(e * 1000, n * 1000, n + "_" + e);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

// Optional OpenStreetMap paths (osm.mjs, ODbL). GeoDanmark wins: OSM lines within 8 m of a
// GeoDanmark centre line are masked out, so the same path is never drawn twice with an offset.
async function osmPaths(file, toPath, roads) {
  if (!existsSync(file)) return "";
  const styleFor = { track: 'stroke-width="2.1" stroke-dasharray="12 3"' };
  let out = "";
  for (const { geometry, kind } of JSON.parse(await readFile(file, "utf8")))
    out += '<path stroke="#171717" ' + (styleFor[kind] || 'stroke-width="1.5" stroke-dasharray="8 3"') + ' d="' + toPath(geometry) + '"/>';
  if (!out) return "";
  return '<mask id="osm" maskUnits="userSpaceOnUse" x="-100" y="-100" width="1200" height="1200">' +
    '<rect x="-100" y="-100" width="1200" height="1200" fill="#fff"/>' +
    (roads ? '<path stroke="#000" stroke-width="16" stroke-linecap="round" d="' + roads + '"/>' : "") +
    '</mask><g mask="url(#osm)">' + out + "</g>";
}

async function compose(x, y, id) {
  const dir = root + "/sheets/" + id;
  const data = root + "/data/" + id;
  const base = scratch + "/out/" + id + "_depr";
  await mkdir(dir, { recursive: true });
  const [dx, , , dy, left, top] = (await readFile(base + ".pgw", "utf8")).trim().split(/\s+/).map(Number);
  if (!(dx > 0 && dy === -dx && left >= x - 1 && left < x + 1001 && top > y - 1 && top <= y + 1001))
    throw Error("Check world file for " + id);
  const width = 2400;
  let svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="2400" viewBox="0 0 1000 1000" fill="none" fill-rule="evenodd" stroke-linejoin="round">';
  const toPath = (geometry) => lines(geometry)
    .map((line) => "M" + line.map(([e, n]) => (e - x).toFixed(2) + "," + (y + 1000 - n).toFixed(2)).join(" "))
    .join("");
  let roads = "";
  for (const [layer, style] of Object.entries(styles)) {
    const features = JSON.parse(await readFile(data + "." + layer + ".json", "utf8"));
    for (const { geometry, path } of features) {
      const d = toPath(geometry);
      if (layer === "vejmidte") roads += d;
      svg +=
        "<path " + (path ? 'stroke="#171717" stroke-width="1.5" stroke-dasharray="8 3"' : style) + ' d="' + d + '"/>';
    }
  }
  svg += await osmPaths(data + ".osm.json", toPath, roads);
  // Batch crops to LAS header bounds (sometimes partial at the coast).
  // Exclude the two extra canvas pixels and preserve the ground scale.
  const terrain = sharp(base + ".png");
  const size = await terrain.metadata();
  const scale = width / 1000;
  const image = await terrain.extract({ left: 0, top: 0, width: size.width - 2, height: size.height - 2 })
    .resize(Math.max(1, Math.round((size.width - 2) * dx * scale)),
      Math.max(1, Math.round((size.height - 2) * dx * scale)), { fit: "fill" }).png().toBuffer();
  const col = Math.round((left - dx / 2 - x) * scale);
  const row = Math.round((y + 1000 - top - dx / 2) * scale);
  await sharp({ create: { width, height: width, channels: 3, background: "white" } })
    .composite([{ input: image, left: col, top: row }, { input: Buffer.from(svg + "</svg>") }])
    .png()
    .toFile(dir + "/map.tmp.png");
  await writeFile(dir + "/map.pgw", world(x, y));
  await rename(dir + "/map.tmp.png", dir + "/map.png");
  console.log("Rendered", id);
}
