// GeoFA rows and OpenStreetMap features -> one small schema per feature:
//   { id, kind, name?, description?, source, url?, updatedAt, season?, geometry }
// (see docs/friluftsliv.md). Pure functions, tested with fixtures.
import { clean } from "../geofa/client.mjs";
import { osmKind } from "./kinds.mjs";

/** Coordinates are rounded to 5 decimals (about 1 m), plenty for a symbol on a map. */
const DECIMALS = 5;
const MAX_DESCRIPTION = 160;

export function roundCoords(c) {
  if (typeof c[0] === "number") return c.map((v) => Math.round(v * 10 ** DECIMALS) / 10 ** DECIMALS);
  return c.map(roundCoords);
}

/**
 * A GeoFA MultiPoint with one point becomes a Point; polygons stay (Multi)Polygon.
 * Empty or missing geometry gives null.
 */
export function tidyGeometry(g) {
  if (!g || !Array.isArray(g.coordinates) || !g.coordinates.length) return null;
  if (g.type === "MultiPoint" && g.coordinates.length === 1) return { type: "Point", coordinates: roundCoords(g.coordinates[0]) };
  if (g.type === "MultiPolygon" && g.coordinates.length === 1) return { type: "Polygon", coordinates: roundCoords(g.coordinates[0]) };
  return { type: g.type, coordinates: roundCoords(g.coordinates) };
}

/**
 * A short description without contact details: e-mail addresses, phone numbers
 * and web addresses are removed (the link has its own field), whitespace is
 * collapsed and the text is cut at a word near MAX_DESCRIPTION characters.
 */
export function shortDescription(text) {
  let s = clean(text);
  if (!s) return undefined;
  s = s
    .replace(/\S+@\S+\.\S+/g, "")
    .replace(/https?:\/\/\S+|www\.\S+/gi, "")
    .replace(/(?:\+45[\s-]?|(?<![\d+]))\d{2}[\s-]?\d{2}[\s-]?\d{2}[\s-]?\d{2}(?!\d)/g, "")
    .replace(/\b(tlf|telefon|mail|e-mail|kontakt)\.?:?\s*(?=[,.;]|$)/gi, "")
    .replace(/\s+([,.;:])/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[,.;:\s]+|[,;:\s]+$/g, "");
  if (!s) return undefined;
  if (s.length <= MAX_DESCRIPTION) return s;
  const cut = s.slice(0, MAX_DESCRIPTION);
  const space = cut.lastIndexOf(" ");
  return (space > MAX_DESCRIPTION * 0.6 ? cut.slice(0, space) : cut).replace(/[,.;:\s]+$/, "") + "…";
}

/** Only http(s) links survive. */
export function safeUrl(value) {
  const s = clean(value);
  if (!s) return undefined;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * GeoFA's season: "Sæsonåbent" (saeson_k 2) with start and end as dates in year
 * 0001, e.g. 0001-05-01 and 0001-09-30. Returned as "05-01/09-30" (the days it is
 * open); undefined when the facility is open all year or the dates are missing.
 */
export function geofaSeason(row) {
  if (row.saeson_k !== 2) return undefined;
  const md = (d) => /^\d{4}-(\d{2}-\d{2})/.exec(String(d ?? ""))?.[1];
  const from = md(row.saeson_st);
  const to = md(row.saeson_sl);
  return from && to ? `${from}/${to}` : undefined;
}

/** The registering authority; GeoFA has rows where it is the text "Nan". */
function authority(value) {
  const s = clean(value);
  return s && !/^(nan|null|none|undefined)$/i.test(s) ? s : undefined;
}

/** One GeoFA row (point or area table) as a feature of `kind`. */
export function fromGeofa(row, kind) {
  const geometry = tidyGeometry(row.geometri);
  if (!geometry) return null;
  const properties = {
    id: `geofa:${row.objekt_id}`,
    kind,
    name: clean(row.navn),
    description: shortDescription(row.beskrivels),
    source: authority(row.cvr_navn) ? `GeoFA, ${authority(row.cvr_navn)}` : "GeoFA",
    url: safeUrl(row.link),
    updatedAt: String(row.systid_fra ?? "").slice(0, 10) || undefined,
    season: geofaSeason(row),
  };
  return { type: "Feature", geometry, properties: dropUndefined(properties) };
}

const CLOSED_ACCESS = new Set(["private", "no", "customers", "residents", "permit", "members"]);

const MILITARY_NAMES = {
  range: "Skydeterræn",
  danger_area: "Fareområde (skydning)",
  training_area: "Øvelsesterræn",
};

/**
 * One OpenStreetMap feature (GDAL GeoJSON from the Geofabrik extract, tags as
 * properties, `osm_id`/`osm_way_id` as id) as a feature, or null when no kind
 * wants it.
 */
export function fromOsm(feature, updatedAt) {
  const tags = feature.properties ?? {};
  const kind = osmKind(tags);
  if (!kind) return null;
  // Facilities the public may not use (private gardens, campsite guests only) are left out.
  if (kind.id !== "militaer" && CLOSED_ACCESS.has(tags.access)) return null;
  const geometry = tidyGeometry(feature.geometry);
  if (!geometry) return null;
  const osmId = tags.osm_id ? `node/${tags.osm_id}` : tags.osm_way_id ? `way/${tags.osm_way_id}` : tags.osm_rel_id ? `relation/${tags.osm_rel_id}` : undefined;
  let name = clean(tags.name);
  let description = shortDescription(tags.description);
  if (kind.id === "militaer") {
    const what = MILITARY_NAMES[tags.military];
    if (what && !name) name = what;
    else if (what && name && !name.toLowerCase().includes(what.toLowerCase().slice(0, 5))) description ??= what;
  }
  const properties = {
    id: osmId ? `osm:${osmId}` : undefined,
    kind: kind.id,
    name,
    description,
    source: "OpenStreetMap",
    url: safeUrl(tags.website) ?? (osmId ? `https://www.openstreetmap.org/${osmId}` : undefined),
    updatedAt,
  };
  return { type: "Feature", geometry, properties: dropUndefined(properties) };
}

function dropUndefined(o) {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
}

/** A representative [lng, lat]: the point itself, or the average of the largest outer ring. */
export function anchor(geometry) {
  switch (geometry.type) {
    case "Point":
      return geometry.coordinates;
    case "MultiPoint":
      return geometry.coordinates[0];
    case "Polygon":
      return ringMean(geometry.coordinates[0]);
    case "MultiPolygon": {
      const largest = geometry.coordinates.reduce((a, b) => (Math.abs(ringArea(b[0])) > Math.abs(ringArea(a[0])) ? b : a));
      return ringMean(largest[0]);
    }
    default:
      return null;
  }
}

function ringMean(ring) {
  const pts = ring.length > 1 ? ring.slice(0, -1) : ring;
  const sum = pts.reduce((s, [x, y]) => [s[0] + x, s[1] + y], [0, 0]);
  return [sum[0] / pts.length, sum[1] / pts.length];
}

/** Shoelace area in square degrees (sign only matters for comparisons). */
function ringArea(ring) {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return a / 2;
}

/** Area of a (Multi)Polygon in square metres (equirectangular, fine at Danish latitudes). */
export function areaM2(geometry) {
  const polys = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
  let total = 0;
  for (const poly of polys) {
    const lat = (ringMean(poly[0])[1] * Math.PI) / 180;
    const k = 111320 * 111320 * Math.cos(lat);
    poly.forEach((ring, i) => (total += (i === 0 ? 1 : -1) * Math.abs(ringArea(ring)) * k));
  }
  return total;
}

/** Metres between two [lng, lat] points (equirectangular). */
export function distanceM([x1, y1], [x2, y2]) {
  const lat = (((y1 + y2) / 2) * Math.PI) / 180;
  const dx = (x2 - x1) * 111320 * Math.cos(lat);
  const dy = (y2 - y1) * 110574;
  return Math.hypot(dx, dy);
}

/**
 * Official first: keep every GeoFA feature and add an OSM feature only when no
 * GeoFA feature of the same kind lies within `metres` of it. Grid-indexed, so
 * Denmark's ten thousand points take milliseconds.
 */
export function mergeWithOsm(official, osm, metres) {
  const cell = 0.01; // about 1.1 km north-south, 0.6 km east-west in Denmark
  const key = (x, y) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
  const grid = new Map();
  for (const f of official) {
    const p = anchor(f.geometry);
    if (!p) continue;
    const k = key(p[0], p[1]);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(p);
  }
  const reach = Math.ceil(metres / 600);
  const added = [];
  for (const f of osm) {
    const p = anchor(f.geometry);
    if (!p) continue;
    const cx = Math.floor(p[0] / cell);
    const cy = Math.floor(p[1] / cell);
    let duplicate = false;
    for (let dx = -reach; dx <= reach && !duplicate; dx++)
      for (let dy = -reach; dy <= reach && !duplicate; dy++)
        duplicate = (grid.get(`${cx + dx},${cy + dy}`) ?? []).some((q) => distanceM(p, q) <= metres);
    if (!duplicate) added.push(f);
  }
  return { features: [...official, ...added], added: added.length, dropped: osm.length - added.length };
}
