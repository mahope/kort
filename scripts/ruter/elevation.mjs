// Climb and elevation profile from a terrain model, sampled with GDAL.
//
// DEM names any raster GDAL can read with heights in metres: a VRT over DHM
// Terræn tiles, a GeoTIFF, or a /vsicurl/ URL. Without DEM the routes keep the
// climb their source gives (OSM's ascent tag) or none, and the index marks them.
// See docs/ruter.md ("Højde") for building a DHM VRT.
import { spawn } from "node:child_process";
import { climb, profileOf, samplePoints, lineLengthM } from "./model.mjs";

/** Sample spacing (m): every 25 m, but at most 4,000 samples on a long route. */
export function sampleStep(lines) {
  const total = lines.reduce((s, l) => s + lineLengthM(l), 0);
  return Math.max(25, total / 4000);
}

/**
 * Heights for [lng, lat] points from GDAL's gdallocationinfo (one process per
 * call, points on stdin). NaN where the model has no data (sea, nodata).
 */
export function gdalHeights(dem, points) {
  return new Promise((resolve, reject) => {
    const proc = spawn("gdallocationinfo", ["-valonly", "-wgs84", dem], { stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    proc.stdout.on("data", (d) => (out += d));
    proc.stderr.on("data", (d) => (err += d));
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code !== 0 && !out) return reject(Error(`gdallocationinfo exited ${code}: ${err.slice(0, 200)}`));
      const values = out.split("\n").slice(0, points.length).map((v) => (v.trim() === "" ? NaN : Number(v)));
      while (values.length < points.length) values.push(NaN);
      resolve(values.map((v) => (Number.isFinite(v) && v > -1000 && v < 9000 ? v : NaN)));
    });
    proc.stdin.end(points.map((p) => `${p.lng} ${p.lat}`).join("\n") + "\n");
  });
}

/**
 * Climb, descent and a profile for one route from `heights(points)`.
 * Returns null when fewer than 90 % of the samples have a height.
 */
export async function routeElevation(lines, heights) {
  const samples = samplePoints(lines, sampleStep(lines));
  if (samples.length < 2) return null;
  const elevations = await heights(samples);
  const valid = elevations.filter(Number.isFinite).length;
  if (valid < samples.length * 0.9) return null;
  return { ...climb(elevations), profile: profileOf(samples, elevations) };
}
