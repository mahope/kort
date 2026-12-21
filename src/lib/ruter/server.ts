import { gunzipSync } from "node:zlib";
import {
  indexUrl, isCountryCode, isGzip, manifestUrl, parseIndex, parseRouteFeature, routeFileUrl,
  type RouteDetail, type RouteManifest, type RouteSummary,
} from "./catalogue";

/** The catalogue changes weekly; pages and the sitemap re-read it once a day. */
export const RUTER_REVALIDATE_S = 86400;

async function get(url: string): Promise<Response | null> {
  const res = await fetch(url, { next: { revalidate: RUTER_REVALIDATE_S } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Rutekataloget svarede ${res.status}`);
  return res;
}

export async function fetchManifest(): Promise<RouteManifest | null> {
  const res = await get(manifestUrl());
  return res ? ((await res.json()) as RouteManifest) : null;
}

export async function fetchCountryIndex(country: string): Promise<RouteSummary[] | null> {
  if (!isCountryCode(country)) return null;
  const res = await get(indexUrl(country));
  if (!res) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  const text = isGzip(bytes) ? gunzipSync(bytes).toString("utf8") : new TextDecoder().decode(bytes);
  return parseIndex(JSON.parse(text));
}

export async function fetchRouteDetail(country: string, id: string): Promise<RouteDetail | null> {
  const res = await get(routeFileUrl(country, id, "geojson"));
  return res ? parseRouteFeature(country, (await res.json()) as GeoJSON.Feature) : null;
}
