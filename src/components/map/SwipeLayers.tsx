"use client";

import { useEffect, useState } from "react";
import { Layer, Source, useMap } from "react-map-gl/maplibre";
import type { CustomLayerInterface } from "maplibre-gl";
import { useMapStore } from "@/stores/mapStore";
import { getRasterBaseLayers, sourceZoomLimit } from "@/lib/map/sources";
import { scissorBox, SWIPE_LEFT_LAYERS, type SwipeLeftLayer } from "@/lib/map/swipe";
import type { MapRegion } from "@/lib/geo/regions";

const SCREEN_RASTERS = getRasterBaseLayers("screen");

/**
 * Custom layers that switch the WebGL scissor test on (`start`) or off
 * (`end`). MapLibre draws custom and raster layers in the same translucent
 * pass, in style order, and never touches the scissor state for a plain
 * raster layer, so a start/end pair around a raster layer clips that layer
 * and nothing else. `set` changes what is clipped without re-adding layers.
 */
function createClipper() {
  let shown: SwipeLeftLayer | null = null;
  let position = 50;
  const pair = (layer: SwipeLeftLayer): [CustomLayerInterface, CustomLayerInterface] => [
    {
      id: `swipe-${layer}-clip-start`,
      type: "custom",
      renderingMode: "2d",
      render(gl) {
        if (shown !== layer) return;
        const [x, y, w, h] = scissorBox(position, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(x, y, w, h);
      },
    },
    {
      id: `swipe-${layer}-clip-end`,
      type: "custom",
      renderingMode: "2d",
      render(gl) {
        gl.disable(gl.SCISSOR_TEST);
      },
    },
  ];
  return {
    layers: Object.fromEntries(SWIPE_LEFT_LAYERS.map((l) => [l, pair(l)])) as Record<SwipeLeftLayer, [CustomLayerInterface, CustomLayerInterface]>,
    set(left: SwipeLeftLayer | null, pos: number) {
      shown = left;
      position = pos;
    },
  };
}

/** Takes (and drops) the `source` prop Source adds to its children: a custom layer has no source. */
function ClipLayer({ layer }: { layer: CustomLayerInterface; source?: string }) {
  return <Layer {...layer} />;
}

/**
 * The left map of the then/now swipe (see lib/map/swipe.ts). One always
 * mounted source per possible left map, hidden unless chosen: mounted on
 * demand they would land on top of the overlays. Hidden layers fetch no tiles.
 */
export function SwipeLayers({ region }: { region: MapRegion }) {
  const swipe = useMapStore((s) => s.swipe);
  // The Danish maps stop at the border; outside Denmark only OSM has anything to show.
  const left = swipe && (region === "dk" || swipe.left === "osm") ? swipe.left : null;
  const position = swipe?.position ?? 50;
  const [clipper] = useState(createClipper);
  const { current: mapRef } = useMap();
  useEffect(() => {
    clipper.set(left, position);
    mapRef?.getMap().triggerRepaint();
  }, [clipper, left, position, mapRef]);

  return SWIPE_LEFT_LAYERS.map((l) => {
    const cfg = SCREEN_RASTERS[l];
    const [start, end] = clipper.layers[l];
    return (
      <Source
        key={l}
        id={`swipe-${l}`}
        type="raster"
        tiles={cfg.tiles}
        tileSize={cfg.tileSize}
        {...sourceZoomLimit(cfg)}
        {...(cfg.bounds ? { bounds: cfg.bounds } : {})}
        attribution={cfg.attribution}
      >
        <ClipLayer layer={start} />
        <Layer id={`swipe-${l}-layer`} type="raster" layout={{ visibility: left === l ? "visible" : "none" }} />
        <ClipLayer layer={end} />
      </Source>
    );
  });
}
