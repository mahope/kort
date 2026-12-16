"use client";

import { useMapStore } from "@/stores/mapStore";
import { countryAt, topoCountryAt, type CountryCode, mapRegionAt, type MapRegion } from "@/lib/geo/regions";

/** Danish or Nordic sources, from the map centre (where the print frame sits). */
export function useMapRegion(): MapRegion {
  return useMapStore((s) => mapRegionAt(s.viewState.longitude, s.viewState.latitude));
}

export function useNearestCountry(): CountryCode {
  return useMapStore((s) => countryAt(s.viewState.longitude, s.viewState.latitude));
}

export function useMapCountry(): ReturnType<typeof topoCountryAt> {
  return useMapStore((s) => topoCountryAt(s.viewState.longitude, s.viewState.latitude));
}
