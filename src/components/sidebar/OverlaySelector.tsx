"use client";

import { useId } from "react";
import { useMapStore } from "@/stores/mapStore";
import { OVERLAY_LABELS, overlayInMenu } from "@/lib/map/sources";
import { SOEKORT_CLIPPED, SOEKORT_VARIANT_LABELS, type SoekortVariant } from "@/lib/map/soekortStyle";
import { useMapRegion } from "@/lib/hooks/useMapRegion";
import { SeaNotice } from "@/components/map/SeaNotice";
import { FriluftslivGroup } from "@/components/sidebar/FriluftslivGroup";
import { OpacitySlider } from "@/components/ui/OpacitySlider";

const VARIANT_HINTS: Record<SoekortVariant, string> = {
  klassisk: "Fem blå toner, lavt vand mørkest.",
  lavvande: "De første 5 m meter for meter, med kurver og tal for hver meter. Til kano, kajak og jolle.",
};

/** Klassisk or lavt vand, under the søkort layer while it is on. */
export function SoekortVariantChoice() {
  const variant = useMapStore((s) => s.soekortVariant);
  const setVariant = useMapStore((s) => s.setSoekortVariant);
  const baseLayer = useMapStore((s) => s.baseLayer);
  const region = useMapRegion();
  // Both layer menus (map button and sidebar) can be open at once: one radio group each.
  const name = useId();
  return (
    <fieldset className="ml-6 mt-2 space-y-1">
      <legend className="text-xs text-text-muted">Søkortets stil</legend>
      {(Object.keys(SOEKORT_VARIANT_LABELS) as SoekortVariant[]).map((v) => (
        <label key={v} className="flex items-start gap-2 cursor-pointer pointer-coarse:min-h-11">
          <input
            type="radio"
            name={name}
            value={v}
            checked={variant === v}
            onChange={() => setVariant(v)}
            className="mt-0.5 accent-primary pointer-coarse:h-5 pointer-coarse:w-5"
          />
          <span className="text-sm">
            {SOEKORT_VARIANT_LABELS[v]}
            <span className="block text-xs text-text-secondary">{VARIANT_HINTS[v]}</span>
          </span>
        </label>
      ))}
      {!SOEKORT_CLIPPED && (baseLayer !== "skaermkort" || region === "nordic") && (
        <p className="text-xs text-text-secondary">
          Dybdefarverne vises kun på Skærmkort. Her vises dybdekurver og tal.
        </p>
      )}
    </fieldset>
  );
}

export function OverlaySelector() {
  const overlays = useMapStore((s) => s.overlays);
  const toggleOverlay = useMapStore((s) => s.toggleOverlay);
  const setOverlayOpacity = useMapStore((s) => s.setOverlayOpacity);
  const region = useMapRegion();

  return (
    <div>
      <div className="space-y-2">
        {overlays.filter((o) => overlayInMenu(o.id, o.enabled, region)).map((overlay) => (
          <div key={overlay.id}>
            <label className="flex items-center gap-2 cursor-pointer pointer-coarse:min-h-11">
              <input
                type="checkbox"
                checked={overlay.enabled}
                onChange={() => toggleOverlay(overlay.id)}
                className="accent-primary pointer-coarse:h-5 pointer-coarse:w-5"
              />
              <span className="text-sm">{OVERLAY_LABELS[overlay.id]}</span>
            </label>
            {overlay.enabled && (
              <OpacitySlider
                name={OVERLAY_LABELS[overlay.id]}
                opacity={overlay.opacity}
                onChange={(opacity) => setOverlayOpacity(overlay.id, opacity)}
              />
            )}
            {overlay.enabled && overlay.id === "soekort" && <SoekortVariantChoice />}
          </div>
        ))}
      </div>
      <FriluftslivGroup />
      <SeaNotice />
    </div>
  );
}
