// GeoFA route lines (Facilitet linje, fkg.t_5802_fac_li) to the route model.
import { fetchAll } from "../geofa/client.mjs";
import { finishRoute, plainText } from "./model.mjs";

export const GEOFA_TABLE = "fkg.t_5802_fac_li";
export const GEOFA_TERMS_URL = "https://www.geodanmark.dk/home/vejledninger/vilkaar-for-data-anvendelse/";
export const GEOFA_INFO_URL = "https://www.geodanmark.dk/home/vejledninger/geofa/";

/** GeoFA "rute_ty_k" codes we publish, and the kind they map to. Skiing, cars, diving and "other" are left out. */
export const GEOFA_KINDS = {
  5: "hiking", // Vandrerute
  11: "hiking", // Rekreativ sti
  2: "running", // Løberute
  6: "running", // Motionsrute
  3: "cycle", // Cykelrute
  4: "mtb", // Mountainbikerute
  8: "riding", // Riderute
  9: "paddle", // Sejlrute (kano og kajak)
};

/** GeoFA "kategori_k": 1 local, 2 regional, 3 national. Anything else counts as local. */
const NETWORK = { 1: "local", 2: "regional", 3: "national" };

/** Status codes that are published: 3 "Gældende / Vedtaget" and 0 "Ukendt". Drafts, proposals and cancelled routes are not. */
export const GEOFA_STATUSES = [0, 3];

/** The columns we read. Never bruger_id or kontak_ved (personal data). */
export const GEOFA_COLUMNS = [
  "objekt_id", "systid_fra", "cvr_navn", "statuskode", "rute_ty_k", "navn", "kategori_k",
  "rundtur", "beskrivels", "link",
];

const httpUrl = (v) => (typeof v === "string" && /^https?:\/\/\S+$/i.test(v.trim()) ? v.trim() : null);

/** One GeoFA row (GeoJSON feature in WGS 84) to the route model, or null if it is not published. */
export function geofaRoute(feature) {
  const p = feature.properties ?? {};
  const kind = GEOFA_KINDS[p.rute_ty_k];
  if (!kind || !GEOFA_STATUSES.includes(p.statuskode ?? 0) || !p.objekt_id) return null;
  const g = feature.geometry;
  if (!g) return null;
  const lines = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
  const name = typeof p.navn === "string" ? p.navn.replace(/\s+/g, " ").trim() : "";
  return finishRoute({
    id: `geofa-${String(p.objekt_id).toLowerCase()}`,
    name,
    kind,
    network: NETWORK[p.kategori_k] ?? "local",
    country: "dk",
    lines,
    loop: typeof p.rundtur === "boolean" ? p.rundtur : undefined,
    source: "GeoFA",
    sourceUrl: GEOFA_INFO_URL,
    owner: typeof p.cvr_navn === "string" ? p.cvr_navn.trim() : null,
    description: plainText(p.beskrivels),
    link: httpUrl(p.link),
    updatedAt: typeof p.systid_fra === "string" ? p.systid_fra.slice(0, 10) : null,
  });
}

/**
 * Keep the newest version of each objekt_id (GeoFA can return a few
 * duplicates), then transform. Returns { routes, skipped }.
 */
export function geofaRoutes(features) {
  const newest = new Map();
  for (const f of features) {
    const id = f.properties?.objekt_id;
    if (!id) continue;
    const prev = newest.get(id);
    if (!prev || String(f.properties.systid_fra) > String(prev.properties.systid_fra)) newest.set(id, f);
  }
  const routes = [];
  let skipped = 0;
  for (const f of newest.values()) {
    const r = geofaRoute(f);
    if (r) routes.push(r);
    else skipped++;
  }
  return { routes, skipped };
}

/** Fetch every published route line from GeoFA (merged into as few lines as possible). */
export async function fetchGeofa(onPage) {
  const kinds = Object.keys(GEOFA_KINDS).join(",");
  return fetchAll({
    table: GEOFA_TABLE,
    columns: GEOFA_COLUMNS,
    geometry: "ST_LineMerge(geometri)",
    where: `rute_ty_k IN (${kinds}) AND (statuskode IS NULL OR statuskode IN (${GEOFA_STATUSES.join(",")}))`,
    onPage,
  });
}

/** The credit for one GeoFA route (route file, GPX, PDF). */
export function geofaCredit(owner) {
  return `Rute: GeoFA, @geodanmark${owner ? `, ${owner}` : ""}, CC BY 4.0 (${GEOFA_TERMS_URL})`;
}
