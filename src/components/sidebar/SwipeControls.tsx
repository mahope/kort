"use client";

import { useId } from "react";
import { useMapStore } from "@/stores/mapStore";
import { baseLayerLabel, baseLayerOptions, isBaseLayerSelected, type OkortStatus } from "@/constants/baseLayers";
import { DEFAULT_SWIPE, isSwipeLeftLayer, SWIPE_LEFT_LAYERS, type SwipeLeftLayer } from "@/lib/map/swipe";
import type { topoCountryAt, MapRegion } from "@/lib/geo/regions";
import type { BaseLayer } from "@/types/map";

const SELECT_CLASS =
  "w-full rounded-lg border border-border px-2 py-1 text-sm pointer-coarse:min-h-11 pointer-coarse:text-base bg-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary";

/**
 * Then/now swipe: a switch, the left map and the right map (the normal base
 * map, which the PDF prints). The divider itself is on the map.
 */
export function SwipeControls({
  region,
  country,
  okort,
}: {
  region: MapRegion;
  country?: ReturnType<typeof topoCountryAt>;
  okort: OkortStatus;
}) {
  const swipe = useMapStore((s) => s.swipe);
  const setSwipe = useMapStore((s) => s.setSwipe);
  const setSwipeLeft = useMapStore((s) => s.setSwipeLeft);
  const baseLayer = useMapStore((s) => s.baseLayer);
  const setBaseLayer = useMapStore((s) => s.setBaseLayer);
  const id = useId();
  const rightOptions = baseLayerOptions(region, country, okort).filter((o) => !o.disabled);
  const rightValue = rightOptions.find((o) => isBaseLayerSelected(o, baseLayer, region, country))?.value ?? baseLayer;

  const toggle = (on: boolean) => {
    if (!on) {
      setSwipe(null);
      return;
    }
    // Starting from an old map: put it on the left and today's topo map on the right.
    if (isSwipeLeftLayer(baseLayer) && baseLayer.startsWith("historisk")) {
      setSwipe({ ...DEFAULT_SWIPE, left: baseLayer });
      setBaseLayer("dtk25");
    } else {
      setSwipe(DEFAULT_SWIPE);
    }
  };

  return (
    <div className="mt-3 border-t border-border pt-3">
      <label htmlFor={`${id}-on`} className="flex items-center gap-2 cursor-pointer pointer-coarse:min-h-11">
        <input
          id={`${id}-on`}
          type="checkbox"
          checked={swipe !== null}
          onChange={(e) => toggle(e.target.checked)}
          className="accent-primary pointer-coarse:h-5 pointer-coarse:w-5"
        />
        <span className="text-sm">Sammenlign to kort (før og nu)</span>
      </label>
      {swipe && (
        <div className="ml-6 mt-1 space-y-2">
          <div>
            <label htmlFor={`${id}-left`} className="block text-xs text-text-muted mb-0.5">Til venstre</label>
            <select
              id={`${id}-left`}
              value={swipe.left}
              onChange={(e) => setSwipeLeft(e.target.value as SwipeLeftLayer)}
              className={SELECT_CLASS}
            >
              {SWIPE_LEFT_LAYERS.map((l) => (
                <option key={l} value={l}>{baseLayerLabel(l, "dk")}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${id}-right`} className="block text-xs text-text-muted mb-0.5">Til højre</label>
            <select
              id={`${id}-right`}
              value={rightValue}
              onChange={(e) => setBaseLayer(e.target.value as BaseLayer)}
              className={SELECT_CLASS}
            >
              {rightOptions.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
          <p className="text-xs text-text-secondary">
            Træk i skillelinjen på kortet, eller brug piletasterne på den. PDF&apos;en bruger kortet til højre.
          </p>
          {region !== "dk" && swipe.left !== "osm" && (
            <p className="text-xs text-text-secondary" role="note">De danske kort til venstre vises kun i Danmark.</p>
          )}
        </div>
      )}
    </div>
  );
}
