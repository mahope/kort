"use client";

import { useId } from "react";
import { useMapStore } from "@/stores/mapStore";
import { OpacitySlider } from "@/components/ui/OpacitySlider";
import { baseLayerLabel } from "@/constants/baseLayers";
import { DEFAULT_UNDERLAY_OPACITY, OKORT_OVER_PHOTO, underlayApplies } from "@/lib/map/photoUnderlay";
import type { MapRegion } from "@/lib/geo/regions";

/**
 * Under the base-map list: the orthophoto under the chosen map with a
 * slider for the map's opacity, and the one-tap "O-kort over luftfoto".
 */
export function BaseMapExtras({ region, okortAvailable }: { region: MapRegion; okortAvailable: boolean }) {
  const baseLayer = useMapStore((s) => s.baseLayer);
  const underlay = useMapStore((s) => s.photoUnderlay);
  const setUnderlay = useMapStore((s) => s.setPhotoUnderlay);
  const setBaseLayer = useMapStore((s) => s.setBaseLayer);
  const checkboxId = useId();
  const applies = underlayApplies(baseLayer, region);
  const comboOn = baseLayer === OKORT_OVER_PHOTO.baseLayer && underlay !== null;
  const showCombo = region === "dk" && okortAvailable;
  if (!applies && !showCombo) return null;

  return (
    <div className="mt-2 space-y-2">
      {showCombo && (
        <button
          type="button"
          aria-pressed={comboOn}
          onClick={() => {
            if (comboOn) {
              setUnderlay(null);
              return;
            }
            setBaseLayer(OKORT_OVER_PHOTO.baseLayer);
            setUnderlay(OKORT_OVER_PHOTO.opacity);
          }}
          className={`w-full rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors pointer-coarse:min-h-11 ${
            comboOn
              ? "border-primary bg-primary text-on-primary"
              : "border-border bg-surface text-foreground hover:bg-surface-secondary"
          }`}
        >
          O-kort over luftfoto
        </button>
      )}
      {applies && (
        <div>
          <label htmlFor={checkboxId} className="flex items-center gap-2 cursor-pointer pointer-coarse:min-h-11">
            <input
              id={checkboxId}
              type="checkbox"
              checked={underlay !== null}
              onChange={(e) => setUnderlay(e.target.checked ? DEFAULT_UNDERLAY_OPACITY : null)}
              className="accent-primary pointer-coarse:h-5 pointer-coarse:w-5"
            />
            <span className="text-sm">Luftfoto under kortet</span>
          </label>
          {underlay !== null && (
            <OpacitySlider name={baseLayerLabel(baseLayer, region)} opacity={underlay} onChange={setUnderlay} label="Kortets synlighed" />
          )}
        </div>
      )}
    </div>
  );
}
