/**
 * The route catalogue's published files (scripts/ruter/build.mjs, docs/ruter.md):
 * manifest.json, <cc>/index.json.gz and <cc>/r/<id>.geojson under RUTER_BASE.
 * Shared by the map panel (browser) and the route pages (server).
 */

const RUTER_BASE = (process.env.NEXT_PUBLIC_RUTER_URL || "https://tiles.mahoje.dk/ruter").replace(/\/+$/, "");
export const RUTER_TILES_URL = `pmtiles://${RUTER_BASE}/ruter.pmtiles`;
/** Source layer in ruter.pmtiles. */
export const RUTER_TILES_LAYER = "ruter";
/** GeoDanmark's terms for GeoFA (CC BY 4.0, credit "@geodanmark" with a link here). */
export const GEOFA_TERMS_URL = "https://www.geodanmark.dk/home/vejledninger/vilkaar-for-data-anvendelse/";
/** Colour of the chosen route on the map, the route page and in the print. */
export const ROUTE_HIGHLIGHT = "#c2185b";
/** The format version this code reads. */
const RUTER_FORMAT = 1;

export const ROUTE_KINDS = ["hiking", "running", "cycle", "mtb", "riding", "paddle"] as const;
export type RouteKind = (typeof ROUTE_KINDS)[number];
const ROUTE_NETWORKS = ["international", "national", "regional", "local"] as const;
export type RouteNetwork = (typeof ROUTE_NETWORKS)[number];

export const KIND_LABELS: Record<RouteKind, string> = {
  hiking: "Vandring",
  running: "Løb",
  cycle: "Cykel",
  mtb: "MTB",
  riding: "Ridning",
  paddle: "Kano og kajak",
};

export const NETWORK_LABELS: Record<RouteNetwork, string> = {
  international: "International rute",
  national: "National rute",
  regional: "Regional rute",
  local: "Lokal rute",
};

export interface RouteSummary {
  /** "<country>/<id>", unique across countries. */
  key: string;
  country: string;
  id: string;
  slug: string;
  name: string;
  kind: RouteKind;
  network: RouteNetwork;
  lengthKm: number;
  ascentM: number | null;
  loop: boolean;
  /** Start point. */
  lng: number;
  lat: number;
  bbox: [number, number, number, number];
  owner: string | null;
}

export interface RouteDetail {
  key: string;
  id: string;
  slug: string;
  name: string;
  kind: RouteKind;
  network: RouteNetwork;
  country: string;
  lengthKm: number;
  ascentM: number | null;
  descentM: number | null;
  /** "dem" (terrain model), "osm" (the relation's ascent tag) or null. */
  elevationSource: "dem" | "osm" | null;
  loop: boolean;
  start: [number, number];
  bbox: [number, number, number, number];
  source: "GeoFA" | "OpenStreetMap";
  sourceUrl: string;
  owner: string | null;
  description: string | null;
  link: string | null;
  updatedAt: string | null;
  gaps: number;
  complete: boolean;
  credit: string;
  /** [km from start, metres] or null without elevation data. */
  profile: [number, number][] | null;
  geometry: GeoJSON.LineString | GeoJSON.MultiLineString;
}

interface RouteCountry {
  name: string;
  count: number;
  km: number;
  bbox: [number, number, number, number];
  index: string;
  source: string;
}

export interface RouteManifest {
  v: number;
  generated: string;
  countries: Record<string, RouteCountry>;
}

const COUNTRY_RE = /^[a-z]{2}$/;
const ID_RE = /^(geofa-[0-9a-f-]{36}|osm-r\d{1,12})$/;

/** "dk/geofa-…" to its parts, or null when it is not a valid route key. */
export function parseRouteKey(key: string): { country: string; id: string } | null {
  const [country, id, ...rest] = key.split("/");
  if (rest.length || !COUNTRY_RE.test(country ?? "") || !ID_RE.test(id ?? "")) return null;
  return { country, id };
}

export const isRouteId = (id: string) => ID_RE.test(id);
export const isCountryCode = (cc: string) => COUNTRY_RE.test(cc);

interface RawIndex {
  v: number;
  country: string;
  kinds: string[];
  networks: string[];
  fields: string[];
  owners: string[];
  routes: unknown[][];
}

/** The rows of one country's index.json as summaries. Unknown kinds and broken rows are skipped. */
export function parseIndex(raw: RawIndex): RouteSummary[] {
  if (raw?.v !== RUTER_FORMAT || !Array.isArray(raw.routes)) throw new Error("Unknown route index format");
  const at = (name: string) => raw.fields.indexOf(name);
  const f = {
    id: at("id"), slug: at("slug"), name: at("name"), kind: at("kind"), network: at("network"),
    lengthKm: at("lengthKm"), ascentM: at("ascentM"), loop: at("loop"), lng: at("lng"), lat: at("lat"),
    bbox: at("bbox"), owner: at("owner"),
  };
  const out: RouteSummary[] = [];
  for (const row of raw.routes) {
    const kind = raw.kinds[row[f.kind] as number] as RouteKind;
    const network = raw.networks[row[f.network] as number] as RouteNetwork;
    const id = row[f.id];
    if (!ROUTE_KINDS.includes(kind) || !ROUTE_NETWORKS.includes(network) || typeof id !== "string" || !isRouteId(id)) continue;
    const ownerIndex = row[f.owner] as number;
    out.push({
      key: `${raw.country}/${id}`,
      country: raw.country,
      id,
      slug: String(row[f.slug]),
      name: String(row[f.name]),
      kind,
      network,
      lengthKm: Number(row[f.lengthKm]),
      ascentM: typeof row[f.ascentM] === "number" ? (row[f.ascentM] as number) : null,
      loop: row[f.loop] === 1,
      lng: Number(row[f.lng]),
      lat: Number(row[f.lat]),
      bbox: row[f.bbox] as [number, number, number, number],
      owner: ownerIndex >= 0 ? (raw.owners[ownerIndex] ?? null) : null,
    });
  }
  return out;
}

/** A route file (one GeoJSON Feature) as a detail. */
export function parseRouteFeature(country: string, feature: GeoJSON.Feature): RouteDetail {
  const p = (feature.properties ?? {}) as Record<string, unknown>;
  if (p.v !== RUTER_FORMAT) throw new Error("Unknown route file format");
  const geometry = feature.geometry;
  if (geometry?.type !== "LineString" && geometry?.type !== "MultiLineString") throw new Error("Route without a line");
  return { ...(p as unknown as Omit<RouteDetail, "key" | "geometry">), key: `${country}/${String(p.id)}`, geometry };
}

/** True for gzip data (the index is stored gzipped; some hosts decode it on the way). */
export function isGzip(bytes: Uint8Array): boolean {
  return bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

export const routeFileUrl = (country: string, id: string, ext: "geojson" | "gpx") => `${RUTER_BASE}/${country}/r/${id}.${ext}`;
/**
 * A country's index, with the manifest's build time as version. The CDN keeps a 404 for a day, so an
 * index asked for before its upload would stay "missing" at the bare URL; each build gets its own URL.
 */
export const indexUrl = (country: string, generated: string) => `${RUTER_BASE}/${country}/index.json.gz?v=${encodeURIComponent(generated)}`;
export const manifestUrl = () => `${RUTER_BASE}/manifest.json`;

/** A route's credit without URLs in parentheses (PDF margin, panel, page footer; they link the terms themselves). */
export const printCredit = (credit: string) => credit.replace(/\s*\(https?:[^)]*\)/g, "").trim();

/** Path of a route's own page. */
export const routePagePath = (r: { country: string; slug: string }) => `/ruter/${r.country}/${r.slug}`;
/** Where our GPX download route serves a route's GPX as an attachment. */
export const gpxDownloadPath = (r: { country: string; id: string }) => `/api/ruter/${r.country}/${r.id}/gpx`;
