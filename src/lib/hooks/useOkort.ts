"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { covers, pilotCoverage, withoutVegetation, type Coverage } from "@/lib/map/okort";
import type { OkortStatus } from "@/constants/baseLayers";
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
  const status: OkortStatus = area === undefined ? "loading" : area === null ? "failed" : available ? "available" : "outside";
  return { available, loaded: area !== undefined, noVegetation, area: area ?? null, status };
}

/**
 * Who currently wants the coverage outline on the map: an open layer picker,
 * or the pointer or focus on the orienteering option. The map also shows it
 * whenever the orienteering map is the chosen base map.
 */
const useOutline = create<{ reasons: readonly string[] }>(() => ({ reasons: [] }));

export function requestOkortOutline(reason: string, on: boolean) {
  useOutline.setState(({ reasons }) => {
    const has = reasons.includes(reason);
    if (has === on) return { reasons };
    return { reasons: on ? [...reasons, reason] : reasons.filter((r) => r !== reason) };
  });
}

export const useOkortOutlineRequested = () => useOutline((s) => s.reasons.length > 0);

/**
 * Show the outline while the pointer or keyboard focus is on the orienteering
 * option. Pointer and focus are separate reasons: leaving with the mouse must
 * not hide the outline while the option still has focus, and vice versa.
 */
export function okortOptionEvents(reason: string) {
  const set = (part: "hover" | "focus", on: boolean) => () => requestOkortOutline(`${reason}:${part}`, on);
  return { onMouseEnter: set("hover", true), onMouseLeave: set("hover", false), onFocus: set("focus", true), onBlur: set("focus", false) };
}

/** Drop both requests made through okortOptionEvents(reason), e.g. when the option disappears. */
export function releaseOkortOption(reason: string) {
  requestOkortOutline(`${reason}:hover`, false);
  requestOkortOutline(`${reason}:focus`, false);
}
