import type { ExpressionSpecification, GeoJSONSourceSpecification, LayerSpecification } from "maplibre-gl";
import { SEAMARK_BASE_GAP, SEAMARK_ICON_PREFIX, seamarkIconId } from "./seamarkIcons";
import { UDE_AREA_COLORS, UDE_ICON_PREFIX, udeHasIcon } from "./udeIcons";
import { isUdeKind, monthDay, udeDataUrl, UDE_KINDS, type UdeKindId } from "@/lib/ude/kinds";

/**
 * Lake depths, historical lake charts and wrecks: small GeoJSON snapshots in
 * public/data/soekort, built by scripts/soekort/build-soekort-data.mjs. They are
 * served by the app itself, so they need no token and look the same on every print.
 *
 * Only type imports from maplibre-gl here: sources.ts (and so /kilder) imports this.
 */
export type VectorOverlayKind = "soedybder" | "indsoekort" | "vrag" | "soemaerker" | UdeKindId;

const SOEKORT_DATA_PATH = "/data/soekort";

/** Same-origin path of a snapshot. */
export function soekortDataUrl(kind: VectorOverlayKind): string {
  return `${SOEKORT_DATA_PATH}/${kind}.geojson`;
}

/** MapLibre loads GeoJSON in a worker with a blob: base URL, so give it an absolute URL. */
export function vectorOverlaySource(kind: VectorOverlayKind): GeoJSONSourceSpecification {
  const path = isUdeKind(kind) ? udeDataUrl(kind) : soekortDataUrl(kind);
  const data = typeof window === "undefined" ? path : new URL(path, window.location.origin).href;
  return { type: "geojson", data };
}

/** CSS pixels per millimetre on screen (96 dpi), as in contours.ts. */
const SCREEN_PX_PER_MM = 96 / 25.4;

const LAKE_BLUE = "#1d5fa8";
const WRECK_INK = "#1f1f1f";
const CHART_PURPLE = "#6b3fa0";
const HALO = "rgba(255,255,255,0.9)";
const FONT = ["Open Sans Regular"];

/** Lake depth contours: a line per whole metre, every 5 m bolder, depth numbers on the lines. */
function lakeDepthLayers(sourceId: string, opacity: number, mm: number): LayerSpecification[] {
  const everyFive: ExpressionSpecification = ["==", ["%", ["get", "d"], 5], 0];
  return [
    {
      id: `${sourceId}-line`,
      type: "line",
      source: sourceId,
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": LAKE_BLUE,
        "line-width": ["case", everyFive, 0.26 * mm, 0.13 * mm],
        "line-opacity": opacity,
      },
    },
    {
      id: `${sourceId}-label`,
      type: "symbol",
      source: sourceId,
      // Zoom 13 is about 1:25.000 in a 150 dpi PDF; the lakes are small.
      minzoom: 13,
      layout: {
        "symbol-placement": "line",
        "text-field": ["to-string", ["get", "d"]],
        "text-font": FONT,
        "text-size": 1.9 * mm,
        "symbol-spacing": 60 * mm,
        "text-keep-upright": true,
      },
      paint: { "text-color": LAKE_BLUE, "text-halo-color": HALO, "text-halo-width": 0.35 * mm, "text-opacity": opacity },
    },
  ];
}

/** Wrecks: a small ringed dot, with the ship's name (and year sunk) where known. */
function wreckLayers(sourceId: string, opacity: number, mm: number): LayerSpecification[] {
  return [
    {
      id: `${sourceId}-point`,
      type: "circle",
      source: sourceId,
      minzoom: 9,
      paint: {
        "circle-radius": 0.7 * mm,
        "circle-color": "#ffffff",
        "circle-stroke-color": WRECK_INK,
        "circle-stroke-width": 0.35 * mm,
        "circle-opacity": opacity,
        "circle-stroke-opacity": opacity,
      },
    },
    {
      id: `${sourceId}-label`,
      type: "symbol",
      source: sourceId,
      minzoom: 11,
      filter: ["has", "n"],
      layout: {
        "text-field": [
          "concat",
          ["get", "n"],
          ["case", ["has", "y"], ["concat", " (", ["to-string", ["get", "y"]], ")"], ""],
        ],
        "text-font": FONT,
        "text-size": 1.8 * mm,
        "text-anchor": "left",
        "text-offset": [0.7, 0],
        "text-optional": true,
      },
      paint: { "text-color": WRECK_INK, "text-halo-color": HALO, "text-halo-width": 0.3 * mm, "text-opacity": opacity },
    },
  ];
}

/** Historical lake charts: a marker on the lake with "Indsøkort <year>" under the name. */
function lakeChartLayers(sourceId: string, opacity: number, mm: number): LayerSpecification[] {
  return [
    {
      id: `${sourceId}-point`,
      type: "circle",
      source: sourceId,
      paint: {
        "circle-radius": 1.1 * mm,
        "circle-color": CHART_PURPLE,
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 0.3 * mm,
        "circle-opacity": opacity,
        "circle-stroke-opacity": opacity,
      },
    },
    {
      id: `${sourceId}-label`,
      type: "symbol",
      source: sourceId,
      minzoom: 9,
      layout: {
        "text-field": [
          "concat",
          ["get", "t"],
          "\nHistorisk indsøkort",
          ["case", ["has", "y"], ["concat", " ", ["to-string", ["get", "y"]]], ""],
        ],
        "text-font": FONT,
        "text-size": 1.9 * mm,
        "text-anchor": "top",
        "text-offset": [0, 0.8],
        "text-optional": true,
      },
      paint: { "text-color": CHART_PURPLE, "text-halo-color": HALO, "text-halo-width": 0.35 * mm, "text-opacity": opacity },
    },
  ];
}

/**
 * True for a feature whose season ("MM-DD/MM-DD", the days it is open) does not
 * include `today` ("MM-DD"). MapLibre compares strings lexically, which works
 * for zero-padded month-days; a season may run over new year.
 */
export function udeClosedExpression(today: string): ExpressionSpecification {
  const from: ExpressionSpecification = ["slice", ["get", "season"], 0, 5];
  const to: ExpressionSpecification = ["slice", ["get", "season"], 6, 11];
  return [
    "case",
    ["!", ["has", "season"]],
    false,
    ["<=", from, to],
    ["!", ["all", [">=", today, from], ["<=", today, to]]],
    ["!", ["any", [">=", today, from], ["<=", today, to]]],
  ];
}

/**
 * Friluftsliv layers: areas as a light fill with an outline and the name;
 * facilities as our own icons, grey with a red slash when closed today, with
 * "Lukket" under them. Point icons start at about 1:100.000 (zoom 10); areas
 * show from zoom 8.
 */
function udeLayers(kind: UdeKindId, sourceId: string, opacity: number, mm: number, today: string): LayerSpecification[] {
  const scale = mm / SCREEN_PX_PER_MM;
  const zoff = Math.log2(scale);
  const layers: LayerSpecification[] = [];
  const color = UDE_AREA_COLORS[kind];
  const isArea: ExpressionSpecification = ["==", ["geometry-type"], "Polygon"];
  if (UDE_KINDS[kind].areas && color) {
    const military = kind === "militaer";
    layers.push(
      {
        id: `${sourceId}-fill`,
        type: "fill",
        source: sourceId,
        filter: isArea,
        paint: { "fill-color": color, "fill-opacity": (military ? 0.14 : 0.12) * opacity },
      },
      {
        id: `${sourceId}-line`,
        type: "line",
        source: sourceId,
        filter: isArea,
        layout: { "line-join": "round" },
        paint: {
          "line-color": color,
          "line-width": (military ? 0.45 : 0.3) * mm,
          "line-opacity": 0.85 * opacity,
          ...(military ? { "line-dasharray": [3, 1.5] } : {}),
        },
      }
    );
    if (!udeHasIcon(kind)) {
      layers.push({
        id: `${sourceId}-label`,
        type: "symbol",
        source: sourceId,
        filter: isArea,
        minzoom: 10 + zoff,
        layout: {
          "text-field": ["get", "name"],
          "text-font": FONT,
          "text-size": 2 * mm,
          "text-max-width": 8,
          "text-optional": true,
        },
        paint: { "text-color": color, "text-halo-color": HALO, "text-halo-width": 0.35 * mm, "text-opacity": opacity },
      });
    }
  }
  if (udeHasIcon(kind)) {
    const closed = udeClosedExpression(today);
    layers.push({
      id: `${sourceId}-icon`,
      type: "symbol",
      source: sourceId,
      minzoom: 10 + zoff,
      layout: {
        "icon-image": ["concat", UDE_ICON_PREFIX, kind, ["case", closed, "-closed", ""]],
        "icon-size": ["interpolate", ["linear"], ["zoom"], 10 + zoff, 0.7 * scale, 13 + zoff, 1 * scale],
        "icon-allow-overlap": ["step", ["zoom"], false, 12 + zoff, true],
        "text-field": ["case", closed, "Lukket", ""],
        "text-font": FONT,
        "text-size": 1.8 * mm,
        "text-anchor": "top",
        "text-offset": [0, 1.1],
        "text-optional": true,
      },
      paint: {
        "icon-opacity": opacity,
        "text-color": "#d0021b",
        "text-halo-color": HALO,
        "text-halo-width": 0.3 * mm,
        "text-opacity": opacity,
      },
    });
  }
  return layers;
}

/**
 * Layers for one vector overlay. Sizes are millimetres on paper converted with
 * `pxPerMm`, so a 300 dpi PDF gets the same weights as the screen.
 */
export function vectorOverlayLayers(
  kind: VectorOverlayKind,
  sourceId: string,
  opacity: number,
  pxPerMm: number = SCREEN_PX_PER_MM,
  date: Date = new Date()
): LayerSpecification[] {
  if (isUdeKind(kind)) return udeLayers(kind, sourceId, opacity, pxPerMm, monthDay(date));
  switch (kind) {
    case "soemaerker": {
      // Chart symbols from seamarkIcons.ts, a cardinal mark about 6 mm tall from
      // 1:25.000 and smaller further out, so a harbour does not turn into a clump.
      const scale = pxPerMm / SCREEN_PX_PER_MM;
      const zoff = Math.log2(scale);
      const size: ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], 10.5 + zoff, 0.65 * scale, 13 + zoff, 1.35 * scale];
      const minzoom = 10.5 + zoff;
      // The offset puts the small position circle, not the image edge, on the point.
      const offset: [number, number] = [0, SEAMARK_BASE_GAP];
      const icon = { "icon-anchor": "bottom", "icon-offset": offset, "icon-size": size, "icon-allow-overlap": true } as const;
      return [
        {
          id: `${sourceId}-flare`, source: sourceId, type: "symbol", minzoom,
          filter: ["==", ["get", "l"], 1],
          layout: { ...icon, "icon-image": seamarkIconId("flare"), "icon-ignore-placement": true },
          paint: { "icon-opacity": opacity },
        },
        {
          id: `${sourceId}-mark`, source: sourceId, type: "symbol", minzoom,
          layout: {
            ...icon,
            "icon-image": ["concat", SEAMARK_ICON_PREFIX, ["get", "mark"], ["case", ["==", ["get", "b"], 1], "-b", ""]],
            // Soundings and names give way to the marks, not the other way round.
            "icon-ignore-placement": false,
            "symbol-sort-key": ["match", ["get", "mark"], "light", 1, 0],
          },
          paint: { "icon-opacity": opacity },
        },
      ];
    }
    case "soedybder":
      return lakeDepthLayers(sourceId, opacity, pxPerMm);
    case "vrag":
      return wreckLayers(sourceId, opacity, pxPerMm);
    case "indsoekort":
      return lakeChartLayers(sourceId, opacity, pxPerMm);
  }
}
