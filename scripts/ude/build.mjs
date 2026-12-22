// Build the outdoor ("ude") layers: GeoFA first, gaps filled from OpenStreetMap,
// one GeoJSON file per kind plus manifest.json. See docs/friluftsliv.md.
//
//   node scripts/ude/build.mjs <outdir> [--osm <workdir with osm-*.geojsonl>] [--only geofa]
//
// Without --osm (or with --only geofa) the OSM part of the previous build in
// <outdir> is reused, so the daily GeoFA refresh does not need the OSM extract.
import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { GEOFA_LICENCE, GEOFA_TERMS_URL } from "../geofa/client.mjs";
import { KIND_INFO_URL, SHOOTING_SCHEDULE_URL, UDE_KINDS } from "./kinds.mjs";
import { fetchGeofa } from "./geofa.mjs";
import { areaM2, fromOsm, mergeWithOsm } from "./normalise.mjs";

export const SCHEMA_VERSION = 1;
/** Forsvaret's barracks and depots smaller than this are left out; the layer is about terrain. */
const MIN_MILITARY_M2 = 10_000;

const OSM_FILES = ["osm-points.geojsonl", "osm-areas-as-points.geojsonl", "osm-areas.geojsonl"];

async function* readLines(path) {
  for await (const line of createInterface({ input: createReadStream(path) })) if (line.trim()) yield line;
}

/** OSM features per kind from the files osm.sh wrote. */
export async function readOsm(dir, updatedAt) {
  const out = {};
  for (const file of OSM_FILES) {
    const path = join(dir, file);
    if (!existsSync(path)) throw new Error(`Missing ${path}; run scripts/ude/osm.sh first`);
    for await (const line of readLines(path)) {
      const f = fromOsm(JSON.parse(line), updatedAt);
      if (!f) continue;
      const kind = UDE_KINDS.find((k) => k.id === f.properties.kind);
      const isArea = f.geometry.type.endsWith("Polygon");
      // Areas only where the kind draws areas; military only as areas of some size.
      if (isArea && !kind.keepAreas) continue;
      if (kind.id === "militaer" && (!isArea || areaM2(f.geometry) < MIN_MILITARY_M2)) continue;
      (out[kind.id] ??= []).push(f);
    }
  }
  // The same OSM object can come from two files (a node and a way are different ids, but not twice the same id).
  for (const id of Object.keys(out)) {
    const seen = new Set();
    out[id] = out[id].filter((f) => !seen.has(f.properties.id) && seen.add(f.properties.id));
  }
  return out;
}

/** Stable output: features sorted by id, so an unchanged source gives an unchanged file and hash. */
export function serialise(features) {
  const sorted = [...features].sort((a, b) => (a.properties.id < b.properties.id ? -1 : a.properties.id > b.properties.id ? 1 : 0));
  return JSON.stringify({ type: "FeatureCollection", features: sorted });
}

/** Merge GeoFA and OSM per kind. Kinds without an OSM matcher keep only GeoFA; military is OSM only. */
export function mergeKinds(geofa, osm) {
  const result = {};
  for (const kind of UDE_KINDS) {
    const official = geofa[kind.id] ?? [];
    const extra = osm[kind.id] ?? [];
    if (!kind.osm) result[kind.id] = { features: official, geofa: official.length, osm: 0 };
    else if (!kind.dedupeMetres) result[kind.id] = { features: [...official, ...extra], geofa: official.length, osm: extra.length };
    else {
      const merged = mergeWithOsm(official, extra, kind.dedupeMetres);
      result[kind.id] = { features: merged.features, geofa: official.length, osm: merged.added, osmDuplicates: merged.dropped };
    }
  }
  return result;
}

export function manifestFor(merged, files, { generatedAt, geofaDate, osmDate }) {
  return {
    schema: SCHEMA_VERSION,
    generatedAt,
    sources: {
      geofa: {
        name: "GeoFA (Geografiske Fagdata i GeoDanmark)",
        retrieved: geofaDate,
        licence: GEOFA_LICENCE,
        licenceUrl: GEOFA_TERMS_URL,
        credit: "© GeoDanmark (GeoFA), data fra den registrerende kommune eller Naturstyrelsen, CC BY 4.0",
      },
      osm: {
        name: "OpenStreetMap (Geofabrik-udtræk for Danmark)",
        retrieved: osmDate,
        licence: "ODbL 1.0",
        licenceUrl: "https://www.openstreetmap.org/copyright",
        credit: "© OpenStreetMap-bidragydere, ODbL",
      },
    },
    closures: {
      seasonal:
        "Features with `season` (\"MM-DD/MM-DD\", the days they are open) are closed outside it; compute it on the device for today's date.",
      hunting: "Statens skove lukkes ikke under jagt (Naturstyrelsen); der findes ingen åbne data om jagtdage.",
      shooting: `Forsvaret offentliggør skydetider som PDF pr. område, ikke som åbne data: ${SHOOTING_SCHEDULE_URL}`,
    },
    kinds: UDE_KINDS.map((k) => ({
      id: k.id,
      label: k.label,
      group: k.group,
      file: files[k.id].file,
      bytes: files[k.id].bytes,
      sha256: files[k.id].sha256,
      count: merged[k.id].features.length,
      counts: { geofa: merged[k.id].geofa, osm: merged[k.id].osm },
      ...(k.rule ? { rule: k.rule } : {}),
      ...(KIND_INFO_URL[k.id] ? { infoUrl: KIND_INFO_URL[k.id] } : {}),
    })),
  };
}

/** Write a file atomically (temp + rename), so a reader never sees half a file. */
async function writeAtomic(path, text) {
  await writeFile(path + ".tmp", text);
  await rename(path + ".tmp", path);
}

async function previousOsm(outDir) {
  const out = {};
  for (const kind of UDE_KINDS) {
    const path = join(outDir, `${kind.id}.geojson`);
    if (!existsSync(path)) continue;
    const fc = JSON.parse(await readFile(path, "utf8"));
    out[kind.id] = fc.features.filter((f) => f.properties.source === "OpenStreetMap");
  }
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const outDir = resolve(args[0] ?? "public/data/ude");
  const osmIdx = args.indexOf("--osm");
  const osmDir = osmIdx >= 0 ? resolve(args[osmIdx + 1]) : undefined;
  const geofaOnly = args.includes("--only") && args[args.indexOf("--only") + 1] === "geofa";
  await mkdir(outDir, { recursive: true });

  const today = new Date().toISOString().slice(0, 10);
  let osmDate;
  let osm;
  const previousManifest = existsSync(join(outDir, "manifest.json")) ? JSON.parse(await readFile(join(outDir, "manifest.json"), "utf8")) : undefined;
  if (osmDir && !geofaOnly) {
    osmDate = existsSync(join(osmDir, "osm-date.txt")) ? (await readFile(join(osmDir, "osm-date.txt"), "utf8")).trim() : today;
    osm = await readOsm(osmDir, osmDate);
  } else {
    // The daily run reuses the OSM part of the last full build; without one, Forsvaret's areas would go out empty.
    if (!previousManifest) throw new Error(`No previous build in ${outDir}: run with --osm first (refresh.sh weekly)`);
    osm = await previousOsm(outDir);
    osmDate = previousManifest?.sources?.osm?.retrieved;
  }

  const geofa = await fetchGeofa(UDE_KINDS);
  // An empty answer for a kind that had data is a broken source, not a real change: stop before overwriting.
  for (const k of UDE_KINDS) {
    const before = previousManifest?.kinds?.find((p) => p.id === k.id)?.counts?.geofa ?? 0;
    const now = geofa[k.id]?.length ?? 0;
    if (before > 20 && now < before * 0.5) throw new Error(`GeoFA ${k.id}: ${now} features, was ${before}; refusing to publish`);
  }
  const merged = mergeKinds(geofa, osm);

  const files = {};
  for (const kind of UDE_KINDS) {
    const text = serialise(merged[kind.id].features);
    const file = `${kind.id}.geojson`;
    await writeAtomic(join(outDir, file), text);
    files[kind.id] = { file, bytes: Buffer.byteLength(text), sha256: createHash("sha256").update(text).digest("hex") };
  }
  const manifest = manifestFor(merged, files, { generatedAt: new Date().toISOString(), geofaDate: today, osmDate });
  await writeAtomic(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  for (const k of manifest.kinds) console.log(`${k.id}\t${k.count}\t(GeoFA ${k.counts.geofa}, OSM ${k.counts.osm})\t${(k.bytes / 1024).toFixed(0)} KB`);
}

if (process.argv[1] === import.meta.filename) await main();
