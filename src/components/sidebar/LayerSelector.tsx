"use client";

import { useEffect } from "react";
import { okortOptionEvents, releaseOkortOption, useOkort } from "@/lib/hooks/useOkort";
import { OkortLegend } from "@/components/map/OkortLegend";
import { BaseMapExtras } from "./BaseMapExtras";
import { SwipeControls } from "./SwipeControls";

import { useMapStore } from "@/stores/mapStore";
import { MAP_STYLES } from "@/lib/map/styles";
import { baseLayerOptions, isBaseLayerSelected } from "@/constants/baseLayers";
import type { MapStyle } from "@/types/map";
import { useMapRegion, useMapCountry } from "@/lib/hooks/useMapRegion";

const STYLE_KEYS = Object.keys(MAP_STYLES) as MapStyle[];

export function LayerSelector() {
  const baseLayer = useMapStore((s) => s.baseLayer);
  const setBaseLayer = useMapStore((s) => s.setBaseLayer);
  const currentStyle = useMapStore((s) => s.style);
  const setStyle = useMapStore((s) => s.setStyle);
  const region = useMapRegion();
  const country = useMapCountry();
  const { status, noVegetation } = useOkort();
  const nordic = region === "nordic";
  const options = baseLayerOptions(region, country, status);
  const hasOkort = options.some((o) => o.value === "okort");
  // The row can go while hovered or focused (region change, sheet closed) with no
  // mouseleave or blur: drop its requests when the row goes, not only on unmount.
  useEffect(() => {
    if (hasOkort) return () => releaseOkortOption("sidebar");
  }, [hasOkort]);

  return (
    <div>
      <span id="sidebar-baseLayer-label" className="block text-sm font-medium mb-1">Basiskort</span>
      <div role="radiogroup" aria-labelledby="sidebar-baseLayer-label" className="space-y-2">
        {options.map((layer) => (
          <div key={layer.value} {...(layer.value === "okort" ? okortOptionEvents("sidebar") : {})}>
            <label className={`flex items-center gap-2 pointer-coarse:min-h-11 ${layer.disabled ? "cursor-not-allowed" : "cursor-pointer"}`}>
              <input
                type="radio"
                name="sidebar-baseLayer"
                checked={isBaseLayerSelected(layer, baseLayer, region, country)}
                onChange={() => !layer.disabled && setBaseLayer(layer.value)}
                aria-disabled={layer.disabled || undefined}
                aria-describedby={layer.hint ? "sidebar-okort-hint" : undefined}
                className={`accent-primary pointer-coarse:h-5 pointer-coarse:w-5 ${layer.disabled ? "opacity-50" : ""}`}
              />
              <span className={`text-sm ${layer.disabled ? "text-text-secondary" : ""}`}>{layer.label}</span>
            </label>
            {layer.hint && (
              <p id="sidebar-okort-hint" className="ml-6 text-xs text-text-secondary">{layer.hint}</p>
            )}
            {layer.value === "okort" && baseLayer === "okort" && <OkortLegend noVegetation={noVegetation} />}
            {layer.hasStyles && baseLayer === layer.value && (
              <select
                aria-label="Kortstil"
                value={currentStyle}
                onChange={(e) => setStyle(e.target.value as MapStyle)}
                className="ml-6 mt-1 rounded-lg border border-border px-2 py-1 text-sm pointer-coarse:min-h-11 pointer-coarse:text-base bg-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              >
                {STYLE_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {MAP_STYLES[key].label}
                  </option>
                ))}
              </select>
            )}
          </div>
        ))}
      </div>
      <BaseMapExtras region={region} okortAvailable={status === "available"} />
      <SwipeControls region={region} country={country} okort={status} />
      {nordic && (
        <p className="mt-2 text-xs text-text-secondary" role="note">
          Det topografiske kort følger landet i midten af kortet. De danske kortlag vises kun i Danmark.
        </p>
      )}
    </div>
  );
}
