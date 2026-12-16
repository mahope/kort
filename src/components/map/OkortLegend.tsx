"use client";

import { OKORT_NOTE } from "@/lib/map/okort";

const symbols = [
  ["#ffda82", "Åbent land"],
  ["#51bc61", "Tæt vegetation"],
  ["#38a6de", "Vand"],
  ["#a15128", "Højdekurver (2,5 m)"],
  ["#171717", "Stier, veje og klipper"],
];

export function OkortLegend() {
  return (
    <div className="ml-6 mt-2 space-y-2 text-sm">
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
