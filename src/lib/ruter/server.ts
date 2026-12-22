import { gunzipSync } from "node:zlib";
import {
  indexUrl, isCountryCode, isGzip, manifestUrl, parseIndex, parseRouteFeature, routeFileUrl,
  type RouteDetail, type RouteManifest, type RouteSummary,
} from "./catalogue";

/** The catalogue changes weekly; pages and the sitemap re-read it once a day. */
const RUTER_REVALIDATE_S = 86400;

const ATTEMPTS = 3;

/** One file from the catalogue, or null when it does not exist. Network errors and 5xx are retried. */
export async function get(url: string, wait = (ms: number) => new Promise((r) => setTimeout(r, ms))): Promise<Response | null> {
  for (let attempt = 1; ; attempt++) {
    let res: Response;
    try {
      // A fresh signal per attempt: it bounds a hanging read, and it keeps Next's request
      // memoisation from handing a page the first attempt's failure again.
      res = await fetch(url, { next: { revalidate: RUTER_REVALIDATE_S }, signal: AbortSignal.timeout(10_000) });
    } catch (error) {
      if (attempt >= ATTEMPTS) throw error;
      await wait(500 * attempt);
      continue;
    }
    if (res.status === 404) return null;
    if (res.ok) return res;
    if (res.status < 500 || attempt >= ATTEMPTS) throw new Error(`Rutekataloget svarede ${res.status}`);
    await wait(500 * attempt);
  }
}

export async function fetchManifest(): Promise<RouteManifest | null> {
  const res = await get(manifestUrl());
  return res ? ((await res.json()) as RouteManifest) : null;
}

/**
 * A country's routes, or null when the manifest does not list the country.
 * A missing manifest or a listed index that is missing is an error, not "no routes".
 */
export async function fetchCountryIndex(country: string): Promise<RouteSummary[] | null> {
  if (!isCountryCode(country)) return null;
  const manifest = await fetchManifest();
  if (!manifest) throw new Error("Rutekataloget mangler manifest.json");
  if (!Object.hasOwn(manifest.countries, country)) return null;
  const res = await get(indexUrl(country, manifest.generated));
  if (!res) throw new Error(`Rutekataloget mangler indekset for ${country}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const text = isGzip(bytes) ? gunzipSync(bytes).toString("utf8") : new TextDecoder().decode(bytes);
  return parseIndex(JSON.parse(text));
}

export async function fetchRouteDetail(country: string, id: string): Promise<RouteDetail | null> {
  const res = await get(routeFileUrl(country, id, "geojson"));
  return res ? parseRouteFeature(country, (await res.json()) as GeoJSON.Feature) : null;
}
