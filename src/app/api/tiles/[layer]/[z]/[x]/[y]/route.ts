import type { NextRequest } from "next/server";
import { clientKey } from "@/lib/api/clientKey";
import { createRateLimiter } from "@/lib/stednavne/rateLimit";
import { tileIntersects, type TileCoord } from "@/lib/tiles/bbox";
import {
  DENMARK_TILE_BOUNDS,
  NORDIC_BOUNDS,
  isNordicLayer,
  isTileRouteLayer,
  TILE_ROUTE_FORMATS,
  TILE_ROUTE_MAX_ZOOM,
  type TileFormat,
} from "@/lib/tiles/routeLayers";
import { nordicTileUrl, swedishAuthorization } from "@/lib/tiles/nordic";
import { tileCacheControl, tileMimeType, upstreamTileUrl } from "@/lib/tiles/upstream";

// Tiles for the Danish raster layers. The Datafordeler API key is added here,
// on the server (DATAFORDELER_API_KEY, runtime env), and never reaches the
// client. Not an open proxy: only the layers in routeLayers.ts, one 256 px
// EPSG:3857 tile at a time, inside Denmark, no query string. Without a key the
// route serves the same tiles from Dataforsyningen with the public token.
export const runtime = "nodejs";

// A 300 dpi A4 print is 88-352 tiles per layer, and saving an area offline
// runs 6 requests in parallel; one IP can be a whole scout group behind NAT.
const limiter = createRateLimiter({ limit: 3000, windowMs: 60_000 });

const UPSTREAM_TIMEOUT_MS = 20_000;
/** The biggest tiles (historic maps, PNG) are about 200 KB. */
const MAX_TILE_BYTES = 4 * 1024 * 1024;

const INT = /^(0|[1-9]\d{0,6})$/;
const Y_WITH_FORMAT = /^(0|[1-9]\d{0,6})\.(png|jpg)$/;

function fail(status: number, message: string, extra: Record<string, string> = {}): Response {
  return new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}

/**
 * Next wraps the global fetch and records the full request URL (here with the
 * key) as `http.url` and in the span name of its OpenTelemetry spans. Use the
 * fetch it wrapped, so no tracing exporter ever sees the key.
 */
function uninstrumentedFetch(): typeof fetch {
  const f = globalThis.fetch as typeof fetch & { _nextOriginalFetch?: typeof fetch };
  return f._nextOriginalFetch ?? f;
}

/** The whole body, or null as soon as it passes `max` bytes (then the rest is never read). */
async function readCapped(stream: ReadableStream<Uint8Array> | null, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!stream) return new Uint8Array(0);
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    body.set(c, offset);
    offset += c.byteLength;
  }
  return body;
}

// Shared across screen and PDF requests in this server process. Hand the slot
// directly to the oldest waiter and hold it until the body has been consumed.
const waiting: (() => void)[] = [];
let available = 3;
let nextMapAntStart = 0;

// The provider asks for delays even when individual tiles return quickly.
async function paceMapAnt() {
  const now = Date.now();
  const start = Math.max(now, nextMapAntStart);
  nextMapAntStart = start + 350;
  if (start > now) await new Promise((resolve) => setTimeout(resolve, start - now));
}
async function acquire() {
  if (available > 0) available--;
  else await new Promise<void>((resolve) => waiting.push(resolve));
}

function release() {
  const next = waiting.shift();
  if (next) next();
  else available++;
}

// A refused key (401/403) is not retried for a while: hammering a public service with a key it
// has closed is what gets an account shut down. Per layer (a key can lack one dataset), per process.
const REFUSED_PAUSE_MS = 15 * 60_000;
const refusedUntil = new Map<string, number>();

type Params = { layer: string; z: string; x: string; y: string };

export async function GET(req: NextRequest, { params }: { params: Promise<Params> }): Promise<Response> {
  const { layer, z: zs, x: xs, y: yWithFormat } = await params;
  if (!isTileRouteLayer(layer) && !isNordicLayer(layer)) return fail(404, "Ukendt lag");
  // Nothing but the path decides the tile: no BBOX, size, format or host from the client.
  if (req.nextUrl.search !== "") return fail(400, "Ingen parametre tilladt");

  const ym = Y_WITH_FORMAT.exec(yWithFormat);
  if (!INT.test(zs) || !INT.test(xs) || !ym) return fail(400, "Ugyldig flise");
  const format = ym[2] as TileFormat;
  if (isTileRouteLayer(layer) ? !TILE_ROUTE_FORMATS[layer].includes(format) : format !== "png") return fail(400, "Formatet findes ikke for laget");
  const tile: TileCoord = { z: Number(zs), x: Number(xs), y: Number(ym[1]) };
  const n = 2 ** tile.z;
  if ((layer === "se" && tile.z > 17) || tile.z > TILE_ROUTE_MAX_ZOOM || tile.x >= n || tile.y >= n) return fail(400, "Ugyldig flise");
  if (!tileIntersects(tile, isTileRouteLayer(layer) ? DENMARK_TILE_BOUNDS : NORDIC_BOUNDS[layer])) return fail(404, "Flisen ligger uden for kortet");

  const rate = limiter.hit(clientKey(req));
  if (!rate.ok) return fail(429, "For mange forespørgsler", { "Retry-After": String(rate.retryAfterSeconds) });

  const apiKey = process.env.DATAFORDELER_API_KEY?.trim() || undefined;
  const source = !isTileRouteLayer(layer) ? layer : apiKey ? "datafordeler" : "dataforsyningen";
  const mime = tileMimeType(format);

  const pausedFor = (refusedUntil.get(layer) ?? 0) - Date.now();
  if (pausedFor > 0) return fail(503, "Kortlaget er midlertidigt utilgængeligt", { "Retry-After": String(Math.ceil(pausedFor / 1000)) });
  if (layer === "fi" && !process.env.NLS_API_KEY?.trim()) return fail(503, "NLS er ikke tilgængelig");
  const authorization = layer === "se" ? swedishAuthorization() : undefined;
  if (layer === "se" && !authorization) return fail(503, "Lantmäteriet er ikke tilgængelig");
  const limited = layer === "se" || layer === "fo" || layer === "mapant" || layer === "fi";
  if (limited && waiting.length >= 64) return fail(503, "Prøv igen senere");
  if (limited) await acquire();
  let body: Uint8Array<ArrayBuffer> | null;
  try {
    if (layer === "mapant") await paceMapAnt();
    if (req.signal.aborted) return fail(499, "Afbrudt");
    // A request that waited in the queue or for pacing may find the layer paused meanwhile.
    const pausedNow = (refusedUntil.get(layer) ?? 0) - Date.now();
    if (pausedNow > 0) return fail(503, "Kortlaget er midlertidigt utilgængeligt", { "Retry-After": String(Math.ceil(pausedNow / 1000)) });
    // The timeout covers the body too: a stall mid-tile lands in the catch.
    const url = isTileRouteLayer(layer) ? upstreamTileUrl(layer, tile, format, apiKey) : nordicTileUrl(layer, tile);
    const upstream = await uninstrumentedFetch()(url, {
      cache: "no-store",
      headers: authorization ? { Authorization: authorization } : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    const type = (upstream.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    // WMS servers answer errors with 200 + XML; only the expected image type passes.
    if (!upstream.ok || type !== mime) {
      console.warn(`tiles: ${layer} upstream ${source} answered ${upstream.status} ${type || "-"}`);
      await upstream.body?.cancel().catch(() => {});
      const refused = upstream.status === 401 || upstream.status === 403;
      if (refused) {
        refusedUntil.set(layer, Date.now() + REFUSED_PAUSE_MS);
        console.warn(`tiles: ${layer} upstream ${source} refused us, pausing the layer for ${REFUSED_PAUSE_MS / 60_000} min`);
      }
      // Throttling and refusals read as 503 here, so offline saving stops instead of pushing on.
      const status = upstream.status === 429 || upstream.status === 503 || refused ? 503 : 502;
      return fail(status, "Kortflisen kunne ikke hentes", refused ? { "Retry-After": String(REFUSED_PAUSE_MS / 1000) } : {});
    }

    const length = Number(upstream.headers.get("content-length") ?? 0);
    if (length > MAX_TILE_BYTES) {
      await upstream.body?.cancel().catch(() => {});
      return fail(502, "Kortflisen er for stor");
    }
    body = await readCapped(upstream.body, MAX_TILE_BYTES);
  } catch (err) {
    // Log the kind of failure only: the error can quote the URL, which holds the key.
    console.warn(`tiles: ${layer} upstream ${source} failed (${err instanceof Error ? err.name : "unknown"})`);
    return fail(504, "Kortflisen kunne ikke hentes");
  } finally {
    if (limited) release();
  }
  if (!body) return fail(502, "Kortflisen er for stor");

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": mime,
      "Content-Length": String(body.byteLength),
      "Cache-Control": layer === "se" ? "private, no-store" : isTileRouteLayer(layer) ? tileCacheControl(layer) : "public, max-age=86400, s-maxage=86400",
      "X-Content-Type-Options": "nosniff",
      // Which upstream answered (no URL, no key): handy when checking a deploy.
      "X-Tile-Source": source,
    },
  });
}
