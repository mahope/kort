import type { BaseLayer } from "@/types/map";
import type { MapRegion } from "@/lib/geo/regions";

/**
 * "Luftfoto under kortet": the orthophoto drawn under a semi-transparent base
 * map, e.g. the orienteering map at 60 % over the aerial photo. The value
 * kept in the store is the base map's opacity (0-1); null means off.
 */

/** Base maps that can be laid over the orthophoto: the Danish raster maps. */
const UNDERLAY_BASES: readonly BaseLayer[] = ["okort", "dtk25", "historisk_hoeje", "historisk_lave", "osm"];

/** Whether the orthophoto can go under this base map here (Danish data, so not in the Nordic region). */
export function underlayApplies(baseLayer: BaseLayer, region: MapRegion): boolean {
  return region === "dk" && UNDERLAY_BASES.includes(baseLayer);
}

/** The opacity the base map is drawn with: 1 unless the orthophoto is under it. */
export function baseOpacity(underlay: number | null, baseLayer: BaseLayer, region: MapRegion): number {
  return underlay !== null && underlayApplies(baseLayer, region) ? underlay : 1;
}

/** The one-tap combo: orienteering map at 60 % over the orthophoto. */
export const OKORT_OVER_PHOTO = { baseLayer: "okort", opacity: 0.6 } as const;

/** The base map's opacity when the orthophoto is switched on under it. */
export const DEFAULT_UNDERLAY_OPACITY = 0.6;
