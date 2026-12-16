import type { OfflineArea } from "@/stores/offlineStore";
import { DATAFORSYNINGEN_TOKEN } from "@/lib/map/styles";
import { padBounds } from "@/lib/geo/bounds";
import { tileFromBBox3857 } from "@/lib/tiles/bbox";
import {
  expandTileUrl, layerTileUrl, lngLatToTile, offlineCacheKey,
  OFFLINE_MIN_ZOOM, OFFLINE_MAX_ZOOM, OFFLINE_PADDING,
} from "./tiles";

/**
 * Areas saved before the tile route hold their tiles under the Dataforsyningen URLs the
 * app used then (token-free keys). The Danish layers now come from our own tile
 * route, and the cadastre from `wms/forvaltning2`, so those keys are never
 * asked for again. These are the old templates, byte for byte, so the old keys
 * can be found and moved to the new ones (same tiles, checked 23 Nov 2026).
 */
const WMS =
  "service=WMS&version=1.1.1&request=GetMap&SRS=EPSG:3857&WIDTH=256&HEIGHT=256";
const DHM = `https://api.dataforsyningen.dk/dhm_DAF?${WMS}&STYLES=&TRANSPARENT=TRUE&FORMAT=image/png&token=${DATAFORSYNINGEN_TOKEN}`;

function wms(service: string, layers: string): string {
  return (
    `https://api.dataforsyningen.dk/${service}?${WMS}&LAYERS=${layers}&STYLES=default` +
    `&TRANSPARENT=TRUE&FORMAT=image/png&token=${DATAFORSYNINGEN_TOKEN}&BBOX={bbox-epsg-3857}`
  );
}

export const LEGACY_TILE_TEMPLATES: Record<string, string> = {
  ortofoto:
    `https://api.dataforsyningen.dk/orto_foraar_webm_DAF?service=WMTS&request=GetTile&version=1.0.0` +
    `&layer=orto_foraar_webm&style=default&TileMatrixSet=DFD_GoogleMapsCompatible` +
    `&TileMatrix={z}&TileRow={y}&TileCol={x}&format=image/jpeg&token=${DATAFORSYNINGEN_TOKEN}`,
  // Saved areas used the screen variant (JPEG).
  dtk25: wms("dtk_25_DAF", "DTK25").replace("TRANSPARENT=TRUE&FORMAT=image/png", "TRANSPARENT=FALSE&FORMAT=image/jpeg"),
  historisk_hoeje: wms("topo20_hoeje_maalebordsblade_DAF", "dtk_hoeje_maalebordsblade"),
  historisk_lave: wms("topo20_lave_maalebordsblade_DAF", "dtk_lave_maalebordsblade"),
  stednavne: wms("danske_stednavne_DAF", "danske_stednavne"),
  matrikel: wms("forvaltning2_udv", "Matrikelskel"),
  contours: `${DHM}&LAYERS=dhm_kurve_0_5_m&BBOX={bbox-epsg-3857}`,
  contours25: `${DHM}&LAYERS=dhm_kurve_traditionel&BBOX={bbox-epsg-3857}`,
  hillshade: `${DHM}&LAYERS=dhm_terraen_skyggekort&BBOX={bbox-epsg-3857}`,
};

type Area = Pick<OfflineArea, "bounds" | "layerIds">;

// Inspect saved keys, never the potentially much larger unbounded tile grid.
// Coordinates narrow the search. Only an exact template match permits deletion.
function* cachedLegacyTiles(area: Area, present: ReadonlySet<string>) {
  const bounds = padBounds(area.bounds, OFFLINE_PADDING);
  for (const key of present) {
    if (!key.startsWith("https://api.dataforsyningen.dk/")) continue;
    const params = new URL(key).searchParams;
    const bbox = params.get("BBOX");
    const tile = bbox ? tileFromBBox3857(bbox) : {
      z: Number(params.get("TileMatrix")),
      x: Number(params.get("TileCol")),
      y: Number(params.get("TileRow")),
    };
    const { z, x, y } = tile;
    if (!(z >= OFFLINE_MIN_ZOOM && z <= OFFLINE_MAX_ZOOM)) continue;
    const nw = lngLatToTile(bounds.west, bounds.north, z);
    const se = lngLatToTile(bounds.east, bounds.south, z);
    if (x < nw.x || x > se.x || y < nw.y || y > se.y) continue;
    for (const id of area.layerIds) {
      const template = LEGACY_TILE_TEMPLATES[id];
      if (template && offlineCacheKey(expandTileUrl(template, tile)) === key) {
        yield { key, current: layerTileUrl(id, tile) };
        break;
      }
    }
  }
}

/** Outside tiles have no current URL for the worker to map to their old key. */
export function legacyOutsideTileUrls(
  area: Area, present: ReadonlySet<string>, includeInside = false
): string[] {
  const urls: string[] = [];
  for (const { key, current } of cachedLegacyTiles(area, present)) {
    if (includeInside || !current) urls.push(key);
  }
  return urls;
}

type TileCache = Pick<Cache, "match" | "put" | "delete" | "keys">;

/**
 * Moves the tiles of saved areas from their old keys to the current ones.
 * Returns how many tiles moved. Every old key is checked against one listing
 * of the cache, so partial downloads move completely. Throws if the cache
 * refuses a write (quota): the old tiles stay, and the next load tries again.
 */
export async function migrateLegacyTileKeys(areas: OfflineArea[], cache: TileCache): Promise<number> {
  const present = new Set((await cache.keys()).map((r) => r.url));
  let moved = 0;
  for (const area of areas) {
    for (const { key, current } of cachedLegacyTiles(area, present)) {
      const saved = await cache.match(key);
      if (!saved) continue;
      if (current) {
        const newKey = offlineCacheKey(current);
        if (!(await cache.match(newKey))) await cache.put(newKey, saved);
        moved++;
      }
      await cache.delete(key);
      present.delete(key);
    }
  }
  return moved;
}
