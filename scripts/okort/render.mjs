import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { homedir } from "node:os";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, rename, rm } from "node:fs/promises";
import sharp from "sharp";
import { eachCell, root } from "./grid.mjs";

const binary = process.env.PULLAUTA || homedir() + "/dev/tools/karttapullautin-2.16.1/target/release/pullauta";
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
await eachCell(async (x, y, id) => {
  const dir = root + "/sheets/" + id;
  const data = root + "/data/" + id;
  if (existsSync(dir + "/map.png")) return;
  await mkdir(dir, { recursive: true });
  await copyFile(new URL("pullauta.ini", import.meta.url), dir + "/pullauta.ini");
  if (!existsSync(dir + "/terrain.png")) {
    await promisify(execFile)(binary, [data + ".laz"], {
      cwd: dir,
      env: { ...process.env, RAYON_NUM_THREADS: "2" },
    });
    await rename(dir + "/pullautus_depr.png", dir + "/terrain.png");
    await rm(dir + "/temp", { recursive: true, force: true });
  }
  const [dx, , , dy, left, top] = (await readFile(dir + "/pullautus.pgw", "utf8")).trim().split(/\s+/).map(Number);
  if (!(dx > 0 && dy < 0 && Math.abs(left - x) < 5 && Math.abs(top - y - 1000) < 5)) throw Error("Check world file");
  const width = 2400;
  let svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="2400" viewBox="0 0 1000 1000" fill="none" fill-rule="evenodd" stroke-linejoin="round">';
  for (const [layer, style] of Object.entries(styles)) {
    const features = JSON.parse(await readFile(data + "." + layer + ".json", "utf8"));
    for (const { geometry, path } of features) {
      const d = lines(geometry)
        .map((line) => "M" + line.map(([e, n]) => (e - x).toFixed(2) + "," + (y + 1000 - n).toFixed(2)).join(" "))
        .join("");
      svg +=
        "<path " + (path ? 'stroke="#171717" stroke-width="1.5" stroke-dasharray="8 3"' : style) + ' d="' + d + '"/>';
    }
  }
  // DHM sheets cover the full kilometre. Align the raster to the exact grid.
  const terrain = sharp(dir + "/terrain.png");
  const size = await terrain.metadata();
  const col = Math.max(0, Math.round((x - left) / dx));
  const row = Math.max(0, Math.round((y + 1000 - top) / dy));
  await terrain
    .extract({
      left: col,
      top: row,
      width: Math.min(size.width - col, Math.round(1000 / dx)),
      height: Math.min(size.height - row, Math.round(-1000 / dy)),
    })
    .resize(width, width, { fit: "fill" })
    .composite([{ input: Buffer.from(svg + "</svg>") }])
    .png()
    .toFile(dir + "/map.tmp.png");
  await rename(dir + "/map.tmp.png", dir + "/map.png");
});
