"use client";

import { memo, useEffect, useMemo } from "react";
import { Layer, Source, useMap } from "react-map-gl/maplibre";
import type { MapLayerMouseEvent, Map as MaplibreMap } from "maplibre-gl";
import { ensurePmtilesProtocol } from "@/lib/map/contours";
import { ROUTE_KINDS, RUTER_TILES_LAYER, RUTER_TILES_URL, parseRouteKey, ROUTE_HIGHLIGHT } from "@/lib/ruter/catalogue";
import { useRuterStore } from "@/stores/ruterStore";
import { useUiStore } from "@/stores/uiStore";

/** Calm colour for every route line; the chosen one is ROUTE_HIGHLIGHT. */
const ROUTE_COLOR = "#7c4d8f";
const HIT_LAYER = "ruter-hit";
const ARROW = "ruter-pil";

export const ROUTE_ATTRIBUTION =
  "Ruter: <a href='/kilder'>GeoFA (@geodanmark, CC BY 4.0)</a> og &copy; <a href='https://www.openstreetmap.org/copyright'>OpenStreetMap</a>";

/** A small white-edged chevron pointing right (east), turned along the line by MapLibre. */
function arrowImage(): ImageData | null {
  if (typeof document === "undefined") return null;
  const size = 24;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const chevron = () => {
    ctx.beginPath();
    ctx.moveTo(8, 5);
    ctx.lineTo(16, 12);
    ctx.lineTo(8, 19);
    ctx.stroke();
  };
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 6;
  chevron();
  ctx.strokeStyle = ROUTE_HIGHLIGHT;
  ctx.lineWidth = 3;
  chevron();
  return ctx.getImageData(0, 0, size, size);
}

function ensureArrow(map: MaplibreMap) {
  if (map.hasImage(ARROW)) return;
  const img = arrowImage();
  if (img) map.addImage(ARROW, img, { pixelRatio: 2 });
}

/** Clicks and hover on route lines; the arrow image survives base map changes. */
function useRouteInteraction(interactive: boolean) {
  const { current: mapRef } = useMap();
  const select = useRuterStore((s) => s.select);
  useEffect(() => {
    const map = mapRef?.getMap();
    if (!map) return;
    ensureArrow(map);
    const onMissing = (e: { id: string }) => {
      if (e.id === ARROW) ensureArrow(map);
    };
    map.on("styleimagemissing", onMissing);
    if (!interactive) return () => void map.off("styleimagemissing", onMissing);
    const onClick = (e: MapLayerMouseEvent) => {
      const key = e.features?.[0]?.properties?.id;
      if (typeof key !== "string" || !parseRouteKey(key)) return;
      void select(key);
      const ui = useUiStore.getState();
      ui.setFocusSection("ruter");
      if (ui.sheetPosition === "min") ui.setSheetPosition("mid");
    };
    const pointer = () => (map.getCanvas().style.cursor = "pointer");
    const reset = () => (map.getCanvas().style.cursor = "");
    map.on("click", HIT_LAYER, onClick);
    map.on("mouseenter", HIT_LAYER, pointer);
    map.on("mouseleave", HIT_LAYER, reset);
    return () => {
      map.off("styleimagemissing", onMissing);
      map.off("click", HIT_LAYER, onClick);
      map.off("mouseenter", HIT_LAYER, pointer);
      map.off("mouseleave", HIT_LAYER, reset);
      reset();
    };
  }, [mapRef, interactive, select]);
}

function RouteLayersImpl({ interactive }: { interactive: boolean }) {
  const showLayer = useRuterStore((s) => s.showLayer);
  const kind = useRuterStore((s) => s.filters.kind);
  const selected = useRuterStore((s) => s.selected);
  useRouteInteraction(interactive && showLayer);

  const matchKeys = useRuterStore((s) => s.matchKeys);
  const kindFilter = useMemo(() => {
    if (matchKeys) return ["in", ["get", "id"], ["literal", matchKeys]] as never;
    return (kind === "all" ? true : ["==", ["get", "kind"], ROUTE_KINDS.indexOf(kind)]) as never;
  }, [kind, matchKeys]);
  const selectedData = useMemo<GeoJSON.FeatureCollection | null>(() => {
    if (!selected) return null;
    return {
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: { part: "line" }, geometry: selected.geometry },
        { type: "Feature", properties: { part: "start" }, geometry: { type: "Point", coordinates: selected.start } },
      ],
    };
  }, [selected]);

  if (showLayer) ensurePmtilesProtocol();
  const width = ["interpolate", ["linear"], ["zoom"], 5, 1, 10, 1.75, 14, 3] as never;

  return (
    <>
      {showLayer && (
        <Source id="ruter" type="vector" url={RUTER_TILES_URL} attribution={ROUTE_ATTRIBUTION}>
          <Layer
            id="ruter-line"
            type="line"
            source-layer={RUTER_TILES_LAYER}
            filter={kindFilter}
            layout={{ "line-cap": "round", "line-join": "round" }}
            paint={{ "line-color": ROUTE_COLOR, "line-width": width, "line-opacity": 0.75 }}
          />
          {/* Wide and invisible, so a finger can hit a 1.5 px line. */}
          <Layer
            id={HIT_LAYER}
            type="line"
            source-layer={RUTER_TILES_LAYER}
            filter={kindFilter}
            paint={{ "line-color": "#000000", "line-width": 14, "line-opacity": 0 }}
          />
        </Source>
      )}
      {selectedData && (
        // Own credit, so it stays while the Ruter section is closed and the tile layer is gone.
        <Source id="ruter-valgt" type="geojson" data={selectedData} attribution={ROUTE_ATTRIBUTION}>
          <Layer
            id="ruter-valgt-kant"
            type="line"
            filter={["==", ["get", "part"], "line"]}
            layout={{ "line-cap": "round", "line-join": "round" }}
            paint={{ "line-color": "#ffffff", "line-width": ["interpolate", ["linear"], ["zoom"], 5, 4, 14, 8] as never, "line-opacity": 0.9 }}
          />
          <Layer
            id="ruter-valgt-linje"
            type="line"
            filter={["==", ["get", "part"], "line"]}
            layout={{ "line-cap": "round", "line-join": "round" }}
            paint={{ "line-color": ROUTE_HIGHLIGHT, "line-width": ["interpolate", ["linear"], ["zoom"], 5, 2.5, 14, 5] as never }}
          />
          <Layer
            id="ruter-valgt-pile"
            type="symbol"
            filter={["==", ["get", "part"], "line"]}
            minzoom={9}
            layout={{
              "symbol-placement": "line",
              "symbol-spacing": 120,
              "icon-image": ARROW,
              "icon-size": 1.25,
              "icon-rotation-alignment": "map",
              "icon-allow-overlap": true,
              "icon-ignore-placement": true,
            }}
          />
          <Layer
            id="ruter-valgt-start"
            type="circle"
            filter={["==", ["get", "part"], "start"]}
            paint={{ "circle-radius": 7, "circle-color": "#15803d", "circle-stroke-color": "#ffffff", "circle-stroke-width": 2.5 }}
          />
        </Source>
      )}
    </>
  );
}

export const RouteLayers = memo(RouteLayersImpl);
