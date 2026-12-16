"use client";

import { useEffect, useState } from "react";
import { covers, pilotCoverage, type Coverage } from "@/lib/map/okort";
import { useMapStore } from "@/stores/mapStore";

export function useOkort() {
  const [area, setArea] = useState<Coverage | null>();
  useEffect(() => {
    void pilotCoverage().then(setArea);
  }, []);
  const available = useMapStore((s) => covers(area ?? null, s.viewState.longitude, s.viewState.latitude));
  return { available, loaded: area !== undefined };
}
