"use client";

import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { useMapStore } from "@/stores/mapStore";
import { useUiStore } from "@/stores/uiStore";
import { positionAfterKey, positionFromPointer, roundPosition } from "@/lib/map/swipe";
import { baseLayerLabel } from "@/constants/baseLayers";
import type { MapRegion } from "@/lib/geo/regions";

/**
 * The draggable divider of the then/now swipe, over the map. Mouse, touch
 * and pen drag it (pointer capture keeps the drag when the finger leaves the
 * strip); the handle is a slider for the keyboard: arrows move it 2 %,
 * Shift+arrow and PageUp/PageDown 10 %, Home/End to the edges.
 */
export function SwipeDivider({ region }: { region: MapRegion }) {
  const swipe = useMapStore((s) => s.swipe);
  const baseLayer = useMapStore((s) => s.baseLayer);
  const setPosition = useMapStore((s) => s.setSwipePosition);
  // The bottom sheet covers the lower part of the map on phones: keep the divider to what is left.
  // The handle sits below the middle, clear of the centre crosshair.
  const sheetPx = useUiStore((s) => s.sheetPx);
  const overlay = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  if (!swipe) return null;

  const moveTo = (clientX: number) => {
    const rect = overlay.current?.getBoundingClientRect();
    if (rect) setPosition(positionFromPointer(clientX, rect.left, rect.width));
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragging.current = true;
    moveTo(e.clientX);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragging.current) moveTo(e.clientX);
  };
  const endDrag = () => {
    dragging.current = false;
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const next = positionAfterKey(swipe.position, e.key, e.shiftKey);
    if (next === null) return;
    e.preventDefault();
    // Keep the arrow keys from also panning the map.
    e.stopPropagation();
    setPosition(next);
  };

  const leftLabel = baseLayerLabel(swipe.left, region);
  const rightLabel = baseLayerLabel(baseLayer, region);
  const pos = swipe.position;
  const chip = "rounded-md bg-surface/90 px-2 py-0.5 text-xs font-medium text-foreground shadow-sm backdrop-blur-sm whitespace-nowrap max-w-[40vw] truncate";

  return (
    <div ref={overlay} className="pointer-events-none absolute inset-0 z-[5]" style={{ bottom: sheetPx }}>
      {/* Which map is which, either side of the divider. */}
      <div className="absolute top-[4.25rem] md:top-16 flex gap-3" style={{ left: `${pos}%`, transform: "translateX(-50%)" }} aria-hidden="true">
        <span className={`${chip} ${pos < 8 ? "invisible" : ""}`}>{leftLabel}</span>
        <span className={`${chip} ${pos > 92 ? "invisible" : ""}`}>{rightLabel}</span>
      </div>
      <div
        className="pointer-events-auto absolute inset-y-0 w-6 -translate-x-1/2 cursor-ew-resize touch-none"
        style={{ left: `${pos}%` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
      >
        <div className="mx-auto h-full w-0.5 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)]" />
        <div
          role="slider"
          tabIndex={0}
          aria-label="Skillelinje mellem kortene"
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={roundPosition(pos)}
          aria-valuetext={`${roundPosition(pos)} % ${leftLabel}, resten ${rightLabel}`}
          onKeyDown={onKeyDown}
          className="absolute left-1/2 top-[68%] flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-black/30 bg-white text-gray-800 shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 6l-6 6 6 6M15 6l6 6-6 6" />
          </svg>
        </div>
      </div>
    </div>
  );
}
