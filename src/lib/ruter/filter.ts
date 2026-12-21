import type { RouteKind, RouteSummary } from "./catalogue";

export type LengthBand = "all" | "short" | "medium" | "long" | "xlong";
export type ClimbBand = "all" | "flat" | "hilly" | "steep";

export interface RouteFilters {
  query: string;
  kind: RouteKind | "all";
  length: LengthBand;
  loopOnly: boolean;
  climb: ClimbBand;
  /** "view": countries around the map view; otherwise one country code. */
  country: string;
}

export const DEFAULT_FILTERS: RouteFilters = { query: "", kind: "hiking", length: "all", loopOnly: false, climb: "all", country: "view" };

export const LENGTH_BANDS: Record<Exclude<LengthBand, "all">, [number, number]> = {
  short: [0, 5],
  medium: [5, 15],
  long: [15, 30],
  xlong: [30, Infinity],
};

/** Total climb (m). Routes without climb data never match a climb filter. */
export const CLIMB_BANDS: Record<Exclude<ClimbBand, "all">, [number, number]> = {
  flat: [0, 100],
  hilly: [100, 500],
  steep: [500, Infinity],
};

const TRANSLIT: Record<string, string> = { æ: "ae", ø: "oe", å: "aa", ä: "ae", ö: "oe", ü: "ue", ß: "ss" };

/** Lower case without accents, with Danish and German letters spelled out (as the slugs). */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[æøåäöüß]/g, (ch) => TRANSLIT[ch])
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Distance in km from a point to a route's bounding box (0 inside it). */
export function distanceToBboxKm(lng: number, lat: number, bbox: [number, number, number, number]): number {
  const x = Math.min(Math.max(lng, bbox[0]), bbox[2]);
  const y = Math.min(Math.max(lat, bbox[1]), bbox[3]);
  const rad = Math.PI / 180;
  const dLat = (y - lat) * rad;
  const dLng = (x - lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat * rad) * Math.cos(y * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface RouteHit extends RouteSummary {
  distanceKm: number;
}

/**
 * Filter and sort routes. Without a search text the nearest routes to `center`
 * come first; with one, names that start with it, then names and owners that
 * contain every word, each group by distance.
 */
export function filterRoutes(
  routes: RouteSummary[],
  filters: RouteFilters,
  center: [number, number],
  limit = 50
): { hits: RouteHit[]; total: number } {
  const words = normalize(filters.query).split(" ").filter(Boolean);
  const q = words.join(" ");
  const len = filters.length === "all" ? null : LENGTH_BANDS[filters.length];
  const climbBand = filters.climb === "all" ? null : CLIMB_BANDS[filters.climb];
  const scored: { hit: RouteHit; rank: number }[] = [];
  for (const r of routes) {
    if (filters.kind !== "all" && r.kind !== filters.kind) continue;
    if (filters.country !== "view" && r.country !== filters.country) continue;
    if (filters.loopOnly && !r.loop) continue;
    if (len && (r.lengthKm < len[0] || r.lengthKm >= len[1])) continue;
    if (climbBand && (r.ascentM == null || r.ascentM < climbBand[0] || r.ascentM >= climbBand[1])) continue;
    let rank = 0;
    if (words.length) {
      const name = normalize(r.name);
      const hay = `${name} ${r.owner ? normalize(r.owner) : ""}`;
      if (!words.every((w) => hay.includes(w))) continue;
      rank = name.startsWith(q) ? 0 : name.includes(q) ? 1 : 2;
    }
    scored.push({ hit: { ...r, distanceKm: distanceToBboxKm(center[0], center[1], r.bbox) }, rank });
  }
  scored.sort((a, b) => a.rank - b.rank || a.hit.distanceKm - b.hit.distanceKm || a.hit.name.localeCompare(b.hit.name, "da"));
  return { hits: scored.slice(0, limit).map((s) => s.hit), total: scored.length };
}

/** Countries whose route extent lies within `marginDeg` of a point. */
export function countriesNear(
  countries: Record<string, { bbox: [number, number, number, number] }>,
  lng: number,
  lat: number,
  marginDeg = 1
): string[] {
  return Object.entries(countries)
    .filter(([, c]) => lng >= c.bbox[0] - marginDeg && lng <= c.bbox[2] + marginDeg && lat >= c.bbox[1] - marginDeg && lat <= c.bbox[3] + marginDeg)
    .map(([cc]) => cc);
}

/** "12,3 km" with a Danish decimal comma; whole km from 100 km. */
export function formatKm(km: number): string {
  return km >= 100 ? `${Math.round(km).toLocaleString("da-DK")} km` : `${km.toLocaleString("da-DK", { maximumFractionDigits: 1 })} km`;
}
