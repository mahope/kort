import {
  indexUrl, isGzip, manifestUrl, parseIndex, parseRouteFeature, parseRouteKey, routeFileUrl,
  type RouteDetail, type RouteManifest, type RouteSummary,
} from "./catalogue";

/** Browser loading of the catalogue, cached per page. A failed load is forgotten so the next try fetches again. */
const cache = new Map<string, Promise<unknown>>();

function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key) as Promise<T> | undefined;
  if (hit) return hit;
  const p = load().catch((err) => {
    cache.delete(key);
    throw err;
  });
  cache.set(key, p);
  return p;
}

async function getOk(url: string): Promise<Response> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

/** Text of a possibly gzipped body (the browser has already decoded it when the host sent Content-Encoding). */
async function gunzipText(bytes: Uint8Array): Promise<string> {
  if (!isGzip(bytes)) return new TextDecoder().decode(bytes);
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

export function loadManifest(): Promise<RouteManifest> {
  return cached("manifest", async () => (await getOk(manifestUrl())).json() as Promise<RouteManifest>);
}

export function loadCountry(country: string): Promise<RouteSummary[]> {
  return cached(`index:${country}`, async () => {
    const { generated } = await loadManifest();
    const bytes = new Uint8Array(await (await getOk(indexUrl(country, generated))).arrayBuffer());
    return parseIndex(JSON.parse(await gunzipText(bytes)));
  });
}

export function loadRoute(key: string): Promise<RouteDetail> {
  const parsed = parseRouteKey(key);
  if (!parsed) return Promise.reject(new Error("Ugyldig rute"));
  return cached(`route:${key}`, async () =>
    parseRouteFeature(parsed.country, (await (await getOk(routeFileUrl(parsed.country, parsed.id, "geojson"))).json()) as GeoJSON.Feature)
  );
}
