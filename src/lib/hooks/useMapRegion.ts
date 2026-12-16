"use client";

import { useMapStore } from "@/stores/mapStore";
import { countryAt, type CountryCode, mapRegionAt, type MapRegion } from "@/lib/geo/regions";

/** Danish or Nordic sources, from the map centre (where the print frame sits). */
export function useMapRegion(): MapRegion {
  return useMapStore((s) => mapRegionAt(s.viewState.longitude, s.viewState.latitude));
}

export function useMapCountry(): CountryCode {
  return useMapStore((s) => countryAt(s.viewState.longitude, s.viewState.latitude));
}
