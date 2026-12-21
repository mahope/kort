"use client";

import { useMapStore } from "@/stores/mapStore";
import { useMapRegion } from "@/lib/hooks/useMapRegion";
import { udeSwatchColor } from "@/lib/map/udeIcons";
import { UDE_KINDS, UDE_NOTE, type UdeKindId } from "@/lib/ude/kinds";
import { SOURCES_PAGE_PATH } from "@/lib/map/sources";
import { LINK_CLASS } from "@/lib/ui/linkClasses";

/** Menu order: what people look for first. */
const MENU_ORDER: UdeKindId[] = [
  "shelter",
  "baalplads",
  "lejrplads",
  "friteltning",
  "drikkevand",
  "toilet",
  "parkering",
  "hundeskov",
  "statsnatur",
  "militaer",
];

/**
 * The Friluftsliv layers as one group, collapsed by default so the layer list
 * stays short. The summary says how many are on. Danish data only: outside
 * Denmark the group is hidden unless a layer in it is on.
 */
export function FriluftslivGroup() {
  const overlays = useMapStore((s) => s.overlays);
  const toggleOverlay = useMapStore((s) => s.toggleOverlay);
  const setOverlayEnabled = useMapStore((s) => s.setOverlayEnabled);
  const region = useMapRegion();
  const enabled = new Set(overlays.filter((o) => o.enabled).map((o) => o.id));
  const on = MENU_ORDER.filter((k) => enabled.has(k)).length;
  if (region !== "dk" && on === 0) return null;

  return (
    <details className="mt-2 rounded border border-border">
      <summary className="cursor-pointer select-none px-2 py-1.5 text-sm font-medium pointer-coarse:min-h-11 pointer-coarse:py-3">
        Friluftsliv: hvor må jeg sove, gå og lave bål?
        {on > 0 && <span className="ml-1 text-xs font-normal text-text-secondary">({on} slået til)</span>}
      </summary>
      <div className="space-y-1.5 px-2 pb-2">
        {MENU_ORDER.map((kind) => (
          <label key={kind} className="flex items-center gap-2 cursor-pointer pointer-coarse:min-h-11">
            <input
              type="checkbox"
              checked={enabled.has(kind)}
              onChange={() => toggleOverlay(kind)}
              className="accent-primary pointer-coarse:h-5 pointer-coarse:w-5"
            />
            <span
              aria-hidden="true"
              className="inline-block h-3 w-3 shrink-0 rounded-sm"
              style={{ backgroundColor: udeSwatchColor(kind) }}
            />
            <span className="text-sm">{UDE_KINDS[kind].label}</span>
          </label>
        ))}
        <div className="flex gap-3 pt-1 text-xs">
          <button type="button" className={LINK_CLASS} onClick={() => MENU_ORDER.forEach((k) => setOverlayEnabled(k, true))}>
            Slå alle til
          </button>
          <button type="button" className={LINK_CLASS} onClick={() => MENU_ORDER.forEach((k) => setOverlayEnabled(k, false))}>
            Slå alle fra
          </button>
        </div>
        <p className="text-xs text-text-secondary">
          Grå ikoner med en rød streg er lukket i dag (uden for sæsonen). Klik på et ikon eller område for regler og
          kilde. Statens skove lukkes ikke under jagt, og Forsvarets skydetider findes kun som PDF, så de er ikke på
          kortet. {UDE_NOTE}{" "}
          <a href={`${SOURCES_PAGE_PATH}#friluftsliv`} className={LINK_CLASS}>
            Om data
          </a>
        </p>
      </div>
    </details>
  );
}
