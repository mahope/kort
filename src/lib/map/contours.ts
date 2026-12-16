import * as maplibregl from "maplibre-gl";
import type { LayerSpecification, ExpressionSpecification } from "maplibre-gl";
import { Protocol } from "pmtiles";

/**
 * 5 and 10 m contour lines for all of Denmark, built by us from Klimadatastyrelsen's
 * terrain model (DHM, CC BY 4.0) and served as one PMTiles file from tiles.mahoje.dk.
 * The file holds every 5 m line with its height `h` (layer "kurver"); the 10 m
 * overlay filters it. Build script: scripts/contours/kurver-dk.sh.
 */
const CONTOURS_URL =
  process.env.NEXT_PUBLIC_CONTOURS_URL || "https://tiles.mahoje.dk/kurver-5m.pmtiles";
export const CONTOURS_SOURCE_LAYER = "kurver";

/** CSS pixels per millimetre on screen (96 dpi). */
export const SCREEN_PX_PER_MM = 96 / 25.4;

const COLOR = "#a15c2b";

let registered = false;
/** MapLibre reads pmtiles:// URLs through this protocol; register once per page. */
export function ensurePmtilesProtocol(): void {
  if (registered) return;
  const protocol = new Protocol();
  // pmtiles caches the header promise per archive, also when it rejected, so one
  // network hiccup would hide the contours (or depths) until reload. Forget the
  // failed archive; the next request then fetches the header again.
  maplibregl.addProtocol("pmtiles", async (params, abort) => {
    try {
      return await protocol.tile(params, abort);
    } catch (err) {
      if (!abort.signal.aborted) {
        const url = params.url.replace(/^pmtiles:\/\//, "");
        for (const archive of protocol.tiles.keys()) {
          if (url === archive || url.startsWith(`${archive}/`)) protocol.tiles.delete(archive);
        }
      }
      throw err;
    }
  });
  registered = true;
}

export function contourSourceUrl(): string {
  return `pmtiles://${CONTOURS_URL}`;
}

/** Every 5th line is an index contour: 25 m for the 5 m set, 50 m for 10 m, 100 m for Iceland. */
function contourSteps(interval: 5 | 10 | 20): { interval: number; index: number } {
  return { interval, index: interval * 5 };
}

function everyMetres(step: number): ExpressionSpecification {
  return ["==", ["%", ["to-number", ["get", "h"]], step], 0];
}

/**
 * Line and label layers for one contour overlay. Widths and text sizes are given
 * in millimetres on paper and converted with `pxPerMm`, so a 300 dpi PDF gets the
 * same line weight as the screen instead of hairlines.
 */
export function contourLayers(
  sourceId: string,
  interval: 5 | 10 | 20,
  opacity: number,
  pxPerMm: number = SCREEN_PX_PER_MM
): LayerSpecification[] {
  const { index } = contourSteps(interval);
  const base = everyMetres(interval);
  const isIndex = everyMetres(index);
  const sourceLayer = interval === 20 ? {} : { "source-layer": CONTOURS_SOURCE_LAYER };
  return [
    {
      id: `${sourceId}-line`,
      type: "line",
      source: sourceId,
      ...sourceLayer,
      filter: ["all", base, ["!", isIndex]],
      layout: { "line-join": "round", "line-cap": "round" },
      paint: { "line-color": COLOR, "line-width": 0.13 * pxPerMm, "line-opacity": opacity },
    },
    {
      id: `${sourceId}-index`,
      type: "line",
      source: sourceId,
      ...sourceLayer,
      filter: isIndex,
      layout: { "line-join": "round", "line-cap": "round" },
      paint: { "line-color": COLOR, "line-width": 0.26 * pxPerMm, "line-opacity": opacity },
    },
    {
      id: `${sourceId}-label`,
      type: "symbol",
      source: sourceId,
      ...sourceLayer,
      filter: isIndex,
      // Zoom 12 = about 1:25.000 on screen and 1:50.000 in a 150 dpi PDF.
      minzoom: 12,
      layout: {
        "symbol-placement": "line",
        "text-field": ["to-string", ["get", "h"]],
        "text-font": ["Open Sans Regular"],
        "text-size": 2.1 * pxPerMm,
        "symbol-spacing": (interval === 20 ? 32 : 90) * pxPerMm,
        "text-keep-upright": true,
      },
      paint: {
        "text-color": COLOR,
        "text-halo-color": "rgba(255,255,255,0.85)",
        "text-halo-width": 0.35 * pxPerMm,
        "text-opacity": opacity,
      },
    },
  ];
}
