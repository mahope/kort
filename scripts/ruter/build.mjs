// Build the route catalogue: GeoFA (Denmark) and OpenStreetMap (abroad) to
// static files for topokortet.dk and the phone app. See docs/ruter.md.
//
//   node scripts/ruter/build.mjs [--countries dk,de,se] [--cached] [--no-tiles]
//   (--countries is for test runs: its manifest and tiles hold only those countries)
//
// WORK (default ~/dev/ruter-work) holds osm/<cc>.opl.gz from osm-extract.sh and
// the GeoFA cache; OUT (default $WORK/out) gets the files to upload:
//
//   manifest.json                     countries, counts, credits, format version
//   ruter.pmtiles                     route lines for all zooms (layer "ruter")
//   <cc>/index.json.gz                search index (model.mjs buildIndex)
//   <cc>/r/<id>.geojson, <id>.gpx     each route with full geometry
//   <cc>/hashes.json                  change detection between runs
//   stats.json, changes.json          counts per country and kind; what changed
//
// DEM (optional) is a GDAL raster for climb in DEM_COUNTRIES (default dk), see elevation.mjs.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile, rename, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { fetchGeofa, geofaRoutes, geofaCredit } from "./geofa.mjs";
import { readOpl, osmRoutes, OSM_CREDIT } from "./osm.mjs";
import { routeElevation, gdalHeights } from "./elevation.mjs";
import {
  FORMAT_VERSION, KINDS, NETWORKS, buildIndex, routeFeature, routeGpx, simplifyLine, routeProperties,
} from "./model.mjs";

export const COUNTRY_NAMES = {
  dk: "Danmark", de: "Tyskland", se: "Sverige", no: "Norge", fi: "Finland", nl: "Holland",
  ch: "Schweiz", at: "Østrig", it: "Italien", fr: "Frankrig", es: "Spanien", gb: "Storbritannien",
};
/** Order of the OSM countries; the first country holding a cross-border route complete keeps it. */
export const OSM_COUNTRIES = ["de", "se", "no", "fi", "nl", "ch", "at", "it", "fr", "es", "gb"];

/** Tolerance (m) for the detail geometry in route files and GPX. */
const DETAIL_TOLERANCE_M = 2;
/** Tolerance (m) for the tile input; tippecanoe simplifies further per zoom. */
const TILE_TOLERANCE_M = 5;
/** First zoom a route shows at, by network. */
export const MINZOOM = { international: 3, national: 5, regional: 7, local: 9 };

/**
 * tippecanoe feature filter (-j) that applies MINZOOM by the `net` attribute.
 * A per-feature "tippecanoe": { minzoom } is not used: tippecanoe 2.49 then
 * keeps only one feature per tile.
 */
export function zoomFilter() {
  const rules = NETWORKS.map((net, i) => ["all", ["==", "net", i], [">=", "$zoom", MINZOOM[net]]]);
  return JSON.stringify({ ruter: ["any", ...rules] });
}

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

/**
 * Decide which country keeps a relation found in several extracts: the one
 * with the longest assembled line. Other copies stay only when that copy is
 * incomplete and theirs is a real section (at least 20 km), so a long
 * international route keeps its part in each country.
 * `seen` maps relation id to [{ country, lengthKm, complete }]. Returns Set of "cc/id".
 */
export function crossBorderKeep(seen) {
  const keep = new Set();
  for (const [id, copies] of seen) {
    const sorted = [...copies].sort((a, b) => b.lengthKm - a.lengthKm || OSM_COUNTRIES.indexOf(a.country) - OSM_COUNTRIES.indexOf(b.country));
    const best = sorted[0];
    keep.add(`${best.country}/${id}`);
    if (!best.complete) for (const c of sorted.slice(1)) if (c.lengthKm >= 20) keep.add(`${c.country}/${id}`);
  }
  return keep;
}

/** Content hash of a route (everything but updatedAt), for change detection. */
export function routeHash(route) {
  const rest = { ...route };
  delete rest.updatedAt;
  return createHash("sha1").update(JSON.stringify(rest)).digest("hex").slice(0, 16);
}

/**
 * Compare a country's routes with the previous run. Keeps the previous
 * updatedAt of unchanged routes (OSM has no per-route date in the extract)
 * and returns { added, changed, removed, hashes }.
 */
export function diffRoutes(routes, previous, today) {
  const hashes = {};
  let added = 0, changed = 0;
  for (const r of routes) {
    const h = routeHash(r);
    const prev = previous[r.id];
    if (!prev) added++;
    else if (prev[0] !== h) changed++;
    if (r.source !== "GeoFA") r.updatedAt = prev && prev[0] === h ? prev[1] : today;
    hashes[r.id] = [h, r.updatedAt];
  }
  const removed = Object.keys(previous).filter((id) => !(id in hashes));
  return { added, changed, removed, hashes };
}

async function writeIfChanged(path, content) {
  try {
    const old = await readFile(path);
    if (Buffer.isBuffer(content) ? old.equals(content) : old.toString("utf8") === content) return false;
  } catch {}
  await writeFile(path + ".part", content);
  await rename(path + ".part", path);
  return true;
}

async function readJsonOr(path, fallback) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return fallback;
    throw err;
  }
}

async function geofaFeatures(work, cached) {
  const cache = join(work, "geofa.json");
  if (cached && existsSync(cache)) return JSON.parse(await readFile(cache, "utf8"));
  const features = await fetchGeofa((n) => process.stdout.write(`\rGeoFA: ${n} rows`));
  process.stdout.write("\n");
  await writeFile(cache, JSON.stringify(features));
  return features;
}

async function main() {
  const work = process.env.WORK || join(homedir(), "dev/ruter-work");
  const out = process.env.OUT || join(work, "out");
  const dem = process.env.DEM;
  const demCountries = (process.env.DEM_COUNTRIES || "dk").split(",");
  const demCredit = process.env.DEM_CREDIT || "Højde: Klimadatastyrelsen, Danmarks Højdemodel (DHM), CC BY 4.0";
  const available = OSM_COUNTRIES.filter((cc) => existsSync(join(work, "osm", `${cc}.opl.gz`)));
  const countries = (option("--countries")?.split(",") ?? ["dk", ...available]).filter((cc) => cc in COUNTRY_NAMES);
  if (option("--countries")) console.warn("Partial run: manifest.json and ruter.pmtiles only hold these countries. Do not upload this output.");
  const today = new Date().toISOString().slice(0, 10);
  const generated = new Date().toISOString();
  await mkdir(join(work, "tiles"), { recursive: true });
  await mkdir(out, { recursive: true });

  // Pass 1: which copy of a cross-border OSM relation each country keeps.
  const osmCountries = countries.filter((cc) => cc !== "dk");
  const seen = new Map();
  for (const cc of osmCountries) {
    const data = await readOpl(join(work, "osm", `${cc}.opl.gz`));
    for (const r of osmRoutes(data, cc, null)) {
      const list = seen.get(r.id) ?? [];
      list.push({ country: cc, lengthKm: r.lengthKm, complete: r.complete });
      seen.set(r.id, list);
    }
    console.log(`${cc}: ${data.relations.size} relations read`);
  }
  const keep = crossBorderKeep(seen);

  const stats = {}, changes = {}, manifestCountries = {};
  for (const cc of countries) {
    let routes, credit;
    if (cc === "dk") {
      const { routes: r, skipped } = geofaRoutes(await geofaFeatures(work, flag("--cached")));
      console.log(`dk: ${r.length} GeoFA routes, ${skipped} rows skipped`);
      routes = r;
      credit = (route) => geofaCredit(route.owner);
    } else {
      const data = await readOpl(join(work, "osm", `${cc}.opl.gz`));
      routes = osmRoutes(data, cc, null).filter((r) => keep.has(`${cc}/${r.id}`));
      credit = () => OSM_CREDIT;
    }
    for (const r of routes) r.lines = r.lines.map((l) => simplifyLine(l, DETAIL_TOLERANCE_M));

    const dir = join(out, cc);
    await mkdir(join(dir, "r"), { recursive: true });
    const previous = await readJsonOr(join(dir, "hashes.json"), {});
    const diff = diffRoutes(routes, previous, today);

    // Climb from the terrain model, only for new or changed routes; others keep last run's values.
    const profiles = new Map();
    if (dem && demCountries.includes(cc)) {
      let done = 0;
      for (const r of routes) {
        const old = previous[r.id]?.[0] === diff.hashes[r.id][0] ? await readJsonOr(join(dir, "r", `${r.id}.geojson`), null) : null;
        const elev = old?.properties?.profile
          ? { ascentM: old.properties.ascentM, descentM: old.properties.descentM, profile: old.properties.profile }
          : await routeElevation(r.lines, (pts) => gdalHeights(dem, pts));
        if (elev) {
          r.ascentM = elev.ascentM;
          r.descentM = elev.descentM;
          r.elevationSource = "dem";
          profiles.set(r.id, elev.profile);
        }
        if (++done % 200 === 0) process.stdout.write(`\r${cc}: climb ${done}/${routes.length}`);
      }
      process.stdout.write("\n");
    }

    let written = 0;
    const tileLines = [];
    for (const r of routes) {
      const c = credit(r) + (r.elevationSource === "dem" ? `. ${demCredit}` : "");
      if (await writeIfChanged(join(dir, "r", `${r.id}.geojson`), JSON.stringify(routeFeature(r, c, profiles.get(r.id))))) written++;
      await writeIfChanged(join(dir, "r", `${r.id}.gpx`), routeGpx(r, c));
      const lines = r.lines.map((l) => simplifyLine(l, TILE_TOLERANCE_M));
      tileLines.push(JSON.stringify({
        type: "Feature",
        properties: { id: `${cc}/${r.id}`, kind: KINDS.indexOf(r.kind), net: NETWORKS.indexOf(r.network) },
        geometry: lines.length === 1 ? { type: "LineString", coordinates: lines[0] } : { type: "MultiLineString", coordinates: lines },
      }));
    }
    for (const id of diff.removed) {
      await rm(join(dir, "r", `${id}.geojson`), { force: true });
      await rm(join(dir, "r", `${id}.gpx`), { force: true });
    }
    await writeFile(join(work, "tiles", `${cc}.geojsonl`), tileLines.join("\n") + "\n");
    const index = gzipSync(JSON.stringify(buildIndex(cc, routes.map(routeProperties), generated)), { level: 9 });
    await writeIfChanged(join(dir, "index.json.gz"), index);
    await writeFile(join(dir, "hashes.json"), JSON.stringify(diff.hashes));

    const perKind = {};
    for (const r of routes) {
      const k = (perKind[r.kind] ??= { count: 0, km: 0 });
      k.count++;
      k.km += r.lengthKm;
    }
    for (const k of Object.values(perKind)) k.km = Math.round(k.km);
    const km = Math.round(routes.reduce((s, r) => s + r.lengthKm, 0));
    stats[cc] = { count: routes.length, km, perKind, withClimb: routes.filter((r) => r.ascentM != null).length, withGaps: routes.filter((r) => r.gaps > 0).length, incomplete: routes.filter((r) => !r.complete).length };
    changes[cc] = { added: diff.added, changed: diff.changed, removed: diff.removed.length, filesWritten: written };
    const bbox = routes.reduce((b, r) => [Math.min(b[0], r.bbox[0]), Math.min(b[1], r.bbox[1]), Math.max(b[2], r.bbox[2]), Math.max(b[3], r.bbox[3])], [180, 90, -180, -90]);
    manifestCountries[cc] = {
      name: COUNTRY_NAMES[cc], count: routes.length, km, bbox: bbox.map((v) => Math.round(v * 1e3) / 1e3),
      index: `${cc}/index.json.gz`, indexBytes: index.length, source: cc === "dk" ? "GeoFA" : "OpenStreetMap",
    };
    console.log(`${cc}: ${routes.length} routes, ${km} km, +${diff.added} ~${diff.changed} -${diff.removed.length}`);
  }

  if (!flag("--no-tiles")) {
    const inputs = (await readdir(join(work, "tiles"))).filter((f) => f.endsWith(".geojsonl") && countries.includes(f.slice(0, 2))).map((f) => join(work, "tiles", f));
    execFileSync("tippecanoe", [
      // tippecanoe picks the format from the extension: keep .pmtiles last, or it writes MBTiles.
      "-o", join(out, "ruter.part.pmtiles"), "--force", "-l", "ruter", "-Z3", "-z13", "-P",
      "--drop-densest-as-needed", "--extend-zooms-if-still-dropping", "--quiet", "-j", zoomFilter(),
      "-n", "Ruter", "-A", "GeoFA (CC BY 4.0), © OpenStreetMap-bidragydere (ODbL)", ...inputs,
    ], { stdio: "inherit" });
    await rename(join(out, "ruter.part.pmtiles"), join(out, "ruter.pmtiles"));
  }

  const manifest = {
    v: FORMAT_VERSION, generated, tiles: "ruter.pmtiles", tilesLayer: "ruter", kinds: KINDS, networks: NETWORKS,
    countries: manifestCountries,
    credits: { GeoFA: geofaCredit(null), OpenStreetMap: OSM_CREDIT },
  };
  await writeFile(join(out, "manifest.json"), JSON.stringify(manifest, null, 1));
  await writeFile(join(out, "stats.json"), JSON.stringify(stats, null, 1));
  await writeFile(join(out, "changes.json"), JSON.stringify({ generated, ...changes }, null, 1));
  if (existsSync(join(out, "ruter.pmtiles"))) console.log(`ruter.pmtiles: ${((await stat(join(out, "ruter.pmtiles"))).size / 1e6).toFixed(1)} MB`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
