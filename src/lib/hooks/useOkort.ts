"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { covers, pilotCoverage, withoutVegetation, type Coverage } from "@/lib/map/okort";
import { useMapStore } from "@/stores/mapStore";

// A successful retry from either layer picker must also update the map.
const useCoverage = create<{ area?: Coverage | null }>(() => ({}));

function refreshCoverage() {
  void pilotCoverage().then(area => useCoverage.setState({ area }));
}

export function useOkort(pickerOpen = true) {
  const area = useCoverage(s => s.area);
  useEffect(() => {
    if (!pickerOpen || useCoverage.getState().area) return;
    refreshCoverage();
    window.addEventListener("online", refreshCoverage);
    return () => window.removeEventListener("online", refreshCoverage);
  }, [pickerOpen]);
  const available = useMapStore((s) => covers(area ?? null, s.viewState.longitude, s.viewState.latitude));
  const noVegetation = useMapStore((s) => withoutVegetation(area ?? null, s.viewState.longitude, s.viewState.latitude));
  return { available, loaded: area !== undefined, noVegetation, area: area ?? null };
}
