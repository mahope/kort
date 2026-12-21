import { calculatePrintArea } from "@/lib/geo/calculations";
import { zoomToFitGround } from "@/lib/geo/fitZoom";
import { flyToPrintArea } from "@/lib/map/focusPrintArea";
import { isSheetLayout, sheetHeightPx } from "@/lib/ui/sheet";
import { SCALE_PRESETS } from "@/constants/scales";
import { useImportStore } from "@/stores/importStore";
import { useMapStore } from "@/stores/mapStore";
import { usePrintStore } from "@/stores/printStore";
import { useUiStore } from "@/stores/uiStore";
import type { Orientation, PaperFormat } from "@/types/print";
import { ROUTE_HIGHLIGHT, type RouteDetail } from "./catalogue";


/** Ground width and height (m) of a [w, s, e, n] box. */
export function bboxGroundSize(bbox: [number, number, number, number]): { widthM: number; heightM: number } {
  const midLat = ((bbox[1] + bbox[3]) / 2) * (Math.PI / 180);
  const mPerDeg = 111_320;
  return { widthM: (bbox[2] - bbox[0]) * mPerDeg * Math.cos(midLat), heightM: (bbox[3] - bbox[1]) * mPerDeg };
}

/**
 * Orientation and the most detailed preset scale at which the route fits on
 * one sheet with 5 % to spare, from 1:10.000. Falls back to the smallest
 * preset scale for routes longer than any one sheet.
 */
export function routePrintFit(bbox: [number, number, number, number], paper: PaperFormat): { scale: number; orientation: Orientation } {
  const { widthM, heightM } = bboxGroundSize(bbox);
  const orientation: Orientation = widthM > heightM ? "landscape" : "portrait";
  const presets = SCALE_PRESETS.map((s) => s.value).filter((v) => v >= 10000);
  for (const scale of presets) {
    const area = calculatePrintArea(paper, orientation, scale);
    if (widthM * 1.05 <= area.groundWidthM && heightM * 1.05 <= area.groundHeightM) return { scale, orientation };
  }
  return { scale: presets[presets.length - 1], orientation };
}

const center = (bbox: [number, number, number, number]): [number, number] => [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2];

/** Fly so the whole route is visible above the mobile sheet. */
export function flyToRoute(bbox: [number, number, number, number]): void {
  const main = typeof document !== "undefined" ? document.querySelector("main") : null;
  const rect = main?.getBoundingClientRect();
  const width = rect?.width ?? 800;
  const height = rect?.height ?? 600;
  const ui = useUiStore.getState();
  const sheetPx = isSheetLayout() ? sheetHeightPx(ui.sheetPosition, window.innerHeight) : ui.sheetPx;
  const { widthM, heightM } = bboxGroundSize(bbox);
  const [lng, lat] = center(bbox);
  const zoom = zoomToFitGround(Math.max(widthM, 200), Math.max(heightM, 200), width, height - sheetPx, lat, { fill: 0.8, minZoom: 4, maxZoom: 15 });
  useMapStore.getState().flyTo(lng, lat, zoom, { top: 0, left: 0, right: 0, bottom: sheetPx });
}

/** A route's credit without URLs in parentheses, for the PDF margin. */
export const printCredit = (credit: string) => credit.replace(/\s*\(https?:[^)]*\)/g, "").trim();

/** The import layer id of a catalogue route, so printing it twice replaces the layer. */
export const routeLayerId = (key: string) => `rute-${key.replace("/", "-")}`;

/**
 * "Print this route": the route goes on the map as an imported layer (the PDF
 * draws imported layers and lists their credit), and the print frame is set
 * to fit it.
 */
export function printRoute(route: RouteDetail): void {
  const imports = useImportStore.getState();
  const id = routeLayerId(route.key);
  if (imports.layers.some((l) => l.id === id)) imports.removeLayer(id);
  imports.addLayer({
    id,
    name: route.name,
    visible: true,
    // The PDF links to /kilder for licences, so the credit drops its URLs to fit the margin.
    credit: printCredit(route.credit),
    geojson: { type: "FeatureCollection", features: [{ type: "Feature", properties: { name: route.name }, geometry: route.geometry }] },
    style: { lineColor: ROUTE_HIGHLIGHT, lineWidth: 3, lineStyle: "solid", fillColor: ROUTE_HIGHLIGHT, fillOpacity: 0 },
  });
  const print = usePrintStore.getState();
  const fit = routePrintFit(route.bbox, print.paperFormat);
  print.setMultiPage(false);
  print.setOrientation(fit.orientation);
  print.setScale(fit.scale);
  const [lng, lat] = center(route.bbox);
  flyToPrintArea(lng, lat);
}
