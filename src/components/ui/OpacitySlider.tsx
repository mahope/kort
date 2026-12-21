"use client";

/**
 * Compact opacity slider for one map layer, in whole percent so the arrow
 * keys move it 5 % at a time (PageUp/PageDown more, Home/End to the ends).
 * "Synlighed" (visibility): 100 % is solid, 0 % is gone.
 */
export function OpacitySlider({
  name,
  opacity,
  onChange,
  label = "Synlighed",
}: {
  /** The layer, for the accessible name. */
  name: string;
  /** 0-1. */
  opacity: number;
  onChange: (opacity: number) => void;
  label?: string;
}) {
  const pct = Math.round(opacity * 100);
  return (
    <div className="ml-6 mt-1 flex items-center gap-2">
      <span className="text-xs text-text-muted shrink-0" aria-hidden="true">{label}</span>
      <input
        type="range"
        aria-label={`${label}: ${name}`}
        aria-valuetext={`${pct} %`}
        min={0}
        max={100}
        step={5}
        value={pct}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="min-w-0 flex-1 h-1.5 pointer-coarse:h-11 accent-primary"
      />
      <span className="text-xs text-text-secondary w-9 text-right tabular-nums" aria-hidden="true">{pct} %</span>
    </div>
  );
}
