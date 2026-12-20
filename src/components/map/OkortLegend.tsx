"use client";

import { OKORT_NOTE } from "@/lib/map/okort";

const symbols = [
  ["#ffda82", "Åbent land"],
  ["#51bc61", "Tæt vegetation"],
  ["#38a6de", "Vand"],
  ["#a15128", "Højdekurver (2,5 m)"],
  ["#171717", "Stier, veje og klipper"],
];

/** `noVegetation`: the sheet under the map centre was rendered from the terrain model alone. */
export function OkortLegend({ noVegetation = false }: { noVegetation?: boolean }) {
  return (
    <div className="ml-6 mt-2 space-y-2 text-sm">
      {noVegetation && (
        <p className="rounded-md border border-amber-700/60 bg-amber-50 px-2 py-1.5 text-amber-900">
          <span className="font-medium">Uden vegetation her.</span> Kortbladet er kun lavet ud fra terrænmodellen, fordi punktskyen
          ikke kunne hentes. Skov, krat og åbent land er ikke vist, så hvidt betyder ikke skov. Kortbladet skiftes ud, når punktskyen
          er hentet.
        </p>
      )}
      <p className="font-medium">{OKORT_NOTE}</p>
      <ul>
        {symbols.map(([color, label]) => (
          <li key={label} className="flex items-center gap-2">
            <span className="h-2 w-4 rounded-sm ring-1 ring-border" style={{ backgroundColor: color }} />
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}
