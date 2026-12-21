import type { BaseLayer } from "@/types/map";
import type { topoCountryAt, MapRegion } from "@/lib/geo/regions";
import { usesNordicTopo } from "@/lib/map/sources";
import { availableBaseLayer } from "@/lib/map/styles";

/**
 * Single source of truth for the selectable base maps, shared by the sidebar
 * LayerSelector and the on-map MapControls so the two never drift apart
 * (previously MapControls was missing DTK25 — the default layer — leaving no
 * radio selected when the app loaded).
 */
export interface BaseLayerOption {
  value: BaseLayer;
  label: string;
  /** True for "skaermkort", which exposes an extra vector style picker. */
  hasStyles?: boolean;
  /** Listed but not selectable here (the orienteering map outside its coverage). */
  disabled?: boolean;
  /** Short line under the label explaining why it is disabled. */
  hint?: string;
}

const ALL_BASE_LAYERS: BaseLayerOption[] = [
  { value: "skaermkort", label: "Skærmkort", hasStyles: true },
  { value: "dtk25", label: "Topografisk kort 1:25.000" },
  { value: "ortofoto", label: "Ortofoto (luftfoto)" },
  { value: "osm", label: "OpenStreetMap" },
  { value: "historisk_hoeje", label: "Høje Målebordsblade (1842–1899)" },
  { value: "historisk_lave", label: "Lave Målebordsblade (1901–1971)" },
  { value: "none", label: "Intet basiskort" },
];

/** The base maps that work right now (Skærmkort is hidden while it is down, see styles.ts). */
export const BASE_LAYERS: BaseLayerOption[] = ALL_BASE_LAYERS.filter((l) => availableBaseLayer(l.value) === l.value);

/**
 * Outside Denmark every Danish base map becomes the same Nordic topo map, so
 * the pickers offer it once, under this label, next to OpenStreetMap and
 * "Intet basiskort". Choosing it picks DTK25, which is also what the map
 * returns to in Denmark.
 */
export const NORDIC_TOPO_OPTION: BaseLayerOption = { value: "dtk25", label: "Topografisk kort" };

const MAPANT_OPTION: BaseLayerOption = { value: "mapant", label: "Orienteringskort (MapAnt Finland)" };

const pilot: BaseLayerOption = { value: "okort", label: "Orienteringskort (beta)" };

/**
 * Where the orienteering map stands for the map centre: covered, not covered,
 * coverage still loading, or the archive metadata could not be read.
 */
export type OkortStatus = "available" | "outside" | "loading" | "failed";

export const OKORT_HINTS: Record<Exclude<OkortStatus, "available">, string> = {
  outside: "Ikke her endnu. Zoom ud for at se dækningen.",
  loading: "Henter dækning…",
  failed: "Dækningen kunne ikke hentes. Prøv igen senere.",
};

/**
 * The base maps a picker offers in this region. In Denmark the orienteering
 * map is always listed, so people can find it; outside its coverage it is
 * disabled with a hint.
 */
export function baseLayerOptions(region: MapRegion, country?: ReturnType<typeof topoCountryAt>, okort: OkortStatus = "loading"): BaseLayerOption[] {
  if (region !== "nordic") {
    const option = okort === "available" ? pilot : { ...pilot, disabled: true, hint: OKORT_HINTS[okort] };
    return [...BASE_LAYERS.slice(0, 2), option, ...BASE_LAYERS.slice(2)];
  }
  return [NORDIC_TOPO_OPTION, ...(country === "fi" ? [MAPANT_OPTION] : []), ...BASE_LAYERS.filter((l) => !usesNordicTopo(l.value, region))];
}

/** Whether `option` is the chosen one: in the Nordic region, any Danish map counts as the topo map. */
export function isBaseLayerSelected(option: BaseLayerOption, baseLayer: BaseLayer, region: MapRegion, country?: ReturnType<typeof topoCountryAt>): boolean {
  if (baseLayer === "mapant") return option.value === (country === "fi" ? "mapant" : "dtk25");
  if (option === NORDIC_TOPO_OPTION) return usesNordicTopo(baseLayer, region);
  return option.value === baseLayer;
}

/** Label of the map actually shown for `baseLayer` in this region. */
export function baseLayerLabel(baseLayer: BaseLayer, region: MapRegion, country?: ReturnType<typeof topoCountryAt>): string {
  if (baseLayer === "mapant" && country === "fi") return MAPANT_OPTION.label;
  if (baseLayer === "mapant" && region === "dk") return baseLayerLabel("dtk25", region);
  if (usesNordicTopo(baseLayer, region)) return NORDIC_TOPO_OPTION.label;
  if (baseLayer === "okort") return pilot.label;
  return ALL_BASE_LAYERS.find((l) => l.value === baseLayer)?.label ?? baseLayer;
}
