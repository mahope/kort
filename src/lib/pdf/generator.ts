import { drawDepthLegend } from "./depthLegend";
import { SOEKORT_CLIPPED, type SoekortVariant } from "@/lib/map/soekortStyle";
import { OKORT_CREDIT, OKORT_DTM_NOTE, OKORT_DTM_WARNING, OKORT_NOTE, OKORT_LEGEND, loadedCoverage, shownBaseLayer, withoutVegetationIn } from "@/lib/map/okort";
import { jsPDF } from "jspdf";
import type { PaperFormat, Orientation, DpiOption, PrintFrameBounds } from "@/types/print";
import type { MapStyle, BaseLayer, OverlayState } from "@/types/map";
import type { PdfLayout } from "@/types/print";
import { useMapStore } from "@/stores/mapStore";
import { usePrintStore } from "@/stores/printStore";
import { useImportStore } from "@/stores/importStore";
import { useDrawStore } from "@/stores/drawStore";
import { useHistoryStore } from "@/stores/historyStore";
import { calculatePdfLayout } from "./layout";
import { dataProducer, getBrand } from "@/config/brand";
import { renderMapToImage } from "./renderer";
import {
  KARTVERKET_TOPO_SOURCE,
  NAVIGATION_WARNING,
  OPENTOPOMAP_SOURCE,
  overlaySource,
  DDM_TERMS_PAGE_URL,
  soekortCredits,
  kdsPrintCredit,
  nordicPrintCredit,
  printSource,
  usesNordicTopo,
} from "@/lib/map/sources";
import { countryForBounds, topoCountryAt, boundsTouchSweden, mapRegionAt, mapRegionForBounds, nordicSourcesInBounds, type MapRegion } from "@/lib/geo/regions";
import { timed, yieldToMain } from "./timing";
import { applyPrintPreferences, drawControlLine, drawPrintBox } from "./controlLine";
import { calculateMultiPageGrid, calculatePrintArea } from "@/lib/geo/calculations";
import { LARGE_FORMATS, printDpi } from "@/constants/paperFormats";
import { effectiveDpi, getMaxCanvasSize } from "./limits";
import {
  assembledSizeCm,
  drawAssemblyMarks,
  drawCropMarks,
  drawOverview,
  overviewCells,
  overviewPlacement,
  sheetNeighbours,
} from "./assembly";
import { computeZonedGrid, computeDktmGrid, gridIntersections, type ZonedGridLine } from "@/lib/geo/zoneGrid";
import { gridForRegion, mgrsSquare, isDktmSystem, dktmZoneOf, type GridSystem } from "@/lib/geo/coordinates";
import {
  formatSpacing,
  resolvePrintSpacing,
  resolveUtmZone,
  type FormattedLabel,
  type GridLabelFormat,
  type GridLineClass,
  type GridSpacing,
} from "@/lib/geo/utmGrid";
import { DKTM_PARAMS } from "@/lib/geo/dktm";
import { utmCentralMeridian } from "@/lib/geo/utm";
import { createPaperProjector, type PaperProjector } from "./gridProjection";
import { addLakeChartPages } from "./lakeChartPages";

function depthLegendVariant(overlays: OverlayState[], variant: SoekortVariant) {
  return SOEKORT_CLIPPED && overlays.some((o) => o.id === "soekort" && o.enabled && o.opacity > 0)
    ? variant : undefined;
}

/** The historical lake charts are on: the PDF gets them as extra pages. */
function lakeChartsOn(overlays: OverlayState[]): boolean {
  return overlays.some((o) => o.id === "indsoekort" && o.enabled);
}

/** Build the download filename shared by single- and multi-page output. */
function buildFilename(
  scale: number,
  paperFormat: PaperFormat,
  pageCount?: number
): string {
  const scaleStr = scale >= 1000 ? `${scale / 1000}k` : String(scale);
  const timestamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  const pages = pageCount ? `_${pageCount}sider` : "";
  return `kort_1${scaleStr}_${paperFormat}${pages}_${timestamp}.pdf`;
}

/** Trigger a browser download of the generated PDF via an object URL. */
async function downloadPdf(pdf: jsPDF, filename: string): Promise<void> {
  const blob = await timed("output", () => pdf.output("blob"));
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoke on the next tick so large-blob downloads are not interrupted.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Where the generation is, for the progress text on the download button. */
export interface PdfProgress {
  stage: "render" | "assemble";
  tilesLoaded: number;
  tilesTotal: number;
}

interface GeneratePdfOptions {
  bounds: PrintFrameBounds;
  scale: number;
  paperFormat: PaperFormat;
  orientation: Orientation;
  dpi: DpiOption;
  onProgress?: (progress: PdfProgress) => void;
}

export const MULTIPAGE_ROTATION_MESSAGE =
  "Flersidet udskrift kan ikke drejes, for så passer arkene ikke sammen. Sæt rotationen til 0° under Udskrivning.";

export async function generatePdf({
  bounds,
  scale,
  paperFormat,
  orientation,
  dpi: requestedDpi,
  onProgress,
}: GeneratePdfOptions): Promise<void> {
  const printState = usePrintStore.getState();
  // A1/A0 are print-shop sheets: capped at 150 dpi, and lower still on a
  // device that cannot render that canvas (there is no lower DPI to pick).
  let dpi = printDpi(paperFormat, requestedDpi) as DpiOption;
  if (LARGE_FORMATS.includes(paperFormat)) {
    dpi = effectiveDpi(paperFormat, orientation, dpi, getMaxCanvasSize()) as DpiOption;
  }

  // Delegate to multi-page if enabled
  if (printState.multiPage) {
    // Sheets are laid out unrotated; turned sheets would not fit together.
    if (Math.abs(useMapStore.getState().viewState.bearing) > 0.5) {
      throw new Error(MULTIPAGE_ROTATION_MESSAGE);
    }
    return generateMultiPagePdf({ bounds, scale, paperFormat, orientation, dpi, onProgress });
  }

  const mapState = useMapStore.getState();
  const { nlsEnabled, lantmaterietEnabled } = mapState;
  const style: MapStyle = mapState.style;
  const baseLayer: BaseLayer = shownBaseLayer(mapState.baseLayer, loadedCoverage(), mapState.viewState.longitude, mapState.viewState.latitude);
  const overlays: OverlayState[] = mapState.overlays;
  const legend = depthLegendVariant(overlays, mapState.soekortVariant);
  const importedLayers = useImportStore.getState().layers;
  const drawnFeatures = useDrawStore.getState().features;
  const layout = calculatePdfLayout(paperFormat, orientation, dpi);

  const showUtmGrid = mapState.showUtmGrid;
  const bearing = mapState.viewState.bearing;
  const region = mapRegionForBounds(bounds);
  // The søkort sources in the frame, from the rendered tiles (see thirdPartyCredits).
  let depthSources: Set<string> | undefined;
  let depthZoom: number | undefined;

  // Render map at target resolution (returns JPEG bytes)
  onProgress?.({ stage: "render", tilesLoaded: 0, tilesTotal: 0 });
  const imgData = await timed("render", () => renderMapToImage({
    onTileProgress: (tilesLoaded, tilesTotal) => onProgress?.({ stage: "render", tilesLoaded, tilesTotal }),
    bounds,
    scale,
    canvasWidth: layout.canvasWidth,
    canvasHeight: layout.canvasHeight,
    pxPerMm: layout.canvasWidth / layout.mapWidthMm,
    style,
    baseLayer,
    overlays,
    importedLayers,
    drawnFeatures,
    bearing,
    region, nlsEnabled, lantmaterietEnabled,
    soekortVariant: mapState.soekortVariant,
    photoUnderlay: mapState.photoUnderlay,
    onSoekortSources: (found, zoom) => { depthSources = found; depthZoom = zoom; },
  }));

  onProgress?.({ stage: "assemble", tilesLoaded: 0, tilesTotal: 0 });
  await yieldToMain();

  // Create PDF
  const pdf = new jsPDF({
    orientation: orientation === "landscape" ? "landscape" : "portrait",
    unit: "mm",
    format: [layout.pageWidthMm, layout.pageHeightMm],
  });
  applyPrintPreferences(pdf);

  // Add map image
  await timed("addImage", () =>
    pdf.addImage(imgData, "JPEG", layout.marginMm, layout.marginMm, layout.mapWidthMm, layout.mapHeightMm)
  );

  const where = { region, bounds, nlsEnabled, lantmaterietEnabled };
  const margins = drawThirdPartyCredits(pdf, layout, where, depthSources);

  // Draw UTM grid lines + margin labels if enabled
  await yieldToMain();
  let gridInfo: GridInfo | null = null;
  if (showUtmGrid) {
    const opts = gridOptionsFromStore((bounds.west + bounds.east) / 2, (bounds.north + bounds.south) / 2, bearing, region);
    gridInfo = { ...gridInfoBase(opts, bounds), spacing: drawUtmGrid(pdf, layout, bounds, scale, opts, (draw) => draw(margins)) };
  }

  // Draw decorations
  const declinationDiagram = await loadDeclinationDiagram(printState.showDeclination ?? (baseLayer !== "none"));
  if (printState.showScaleBar ?? (baseLayer !== "none")) drawScaleBar(pdf, layout, scale);
  if (printState.showNorthArrow ?? (baseLayer !== "none")) drawNorthArrow(pdf, layout, bearing);
  drawControlLine(pdf, layout);
  drawAttribution(pdf, layout, scale, gridInfo, undefined, mapDataCredit(baseLayer, where));
  drawDepthLegend(pdf, layout, legend, depthSources, depthZoom);
  drawDeclination(declinationDiagram, pdf, layout, bounds, gridInfo, bearing);
  if (lakeChartsOn(overlays)) await addLakeChartPages(pdf, layout, orientation, bounds);

  // Record in print history
  useHistoryStore.getState().addEntry({
    lng: mapState.viewState.longitude,
    lat: mapState.viewState.latitude,
    zoom: mapState.viewState.zoom,
    scale,
    paperFormat,
    orientation,
    baseLayer,
  });

  await yieldToMain();
  await downloadPdf(pdf, buildFilename(scale, paperFormat));
}

export function drawScaleBar(
  pdf: jsPDF,
  layout: { marginMm: number; mapWidthMm: number; mapHeightMm: number; pageHeightMm: number },
  scale: number,
  bottomInsetMm = 0
) {
  // Calculate a "nice" distance for the scale bar
  const barWidthMm = 40; // target bar width on paper
  const barDistanceM = (barWidthMm * scale) / 1000; // ground distance

  // Find nearest "nice" number
  const nice = niceNumber(barDistanceM);
  const actualBarMm = (nice * 1000) / scale;

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7);
  const label = nice >= 1000 ? `${nice / 1000} km` : `${nice} m`;
  const boxX = layout.marginMm + 5;
  const width = Math.max(actualBarMm, pdf.getTextWidth(label));
  const pad = 2;
  const centerX = boxX + pad + width / 2;
  const x = centerX - actualBarMm / 2;
  const y = layout.marginMm + layout.mapHeightMm - 5 - bottomInsetMm;

  drawPrintBox(pdf, boxX, y - 4.5, width + 2 * pad, 8);

  pdf.setDrawColor(0);
  pdf.setLineWidth(0.5);
  pdf.line(x, y, x + actualBarMm, y);
  pdf.line(x, y - 1.5, x, y + 1.5);
  pdf.line(x + actualBarMm, y - 1.5, x + actualBarMm, y + 1.5);

  pdf.setTextColor(0);
  pdf.text(label, centerX, y - 2, { align: "center" });
}

function niceNumber(value: number): number {
  const niceValues = [
    1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000,
    50000, 100000,
  ];
  for (const n of niceValues) {
    if (n >= value * 0.4) return n;
  }
  return niceValues[niceValues.length - 1];
}

export function drawNorthArrow(
  pdf: jsPDF,
  layout: { marginMm: number; mapWidthMm: number },
  bearing = 0
) {
  const cx = layout.marginMm + layout.mapWidthMm - 8;
  const cy = layout.marginMm + 12;
  const size = 4;

  // Rotate arrow by negative bearing (bearing is clockwise, we rotate the arrow)
  const angle = (-bearing * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  // Triangle points (relative to center, pointing up when bearing=0)
  const tip = { x: 0, y: -size };
  const left = { x: -size / 2, y: size / 2 };
  const right = { x: size / 2, y: size / 2 };

  // Rotate points
  const rotate = (p: { x: number; y: number }) => ({
    x: cx + p.x * cos - p.y * sin,
    y: cy + p.x * sin + p.y * cos,
  });

  const rTip = rotate(tip);
  const rLeft = rotate(left);
  const rRight = rotate(right);

  pdf.setFillColor(0, 0, 0);
  pdf.triangle(rTip.x, rTip.y, rLeft.x, rLeft.y, rRight.x, rRight.y, "F");

  // "N" label above the tip
  const labelOffset = { x: 0, y: -size - 1.5 };
  const rLabel = rotate(labelOffset);
  pdf.setFontSize(8);
  pdf.setTextColor(0);
  pdf.text("N", rLabel.x, rLabel.y, { align: "center" });
}

interface GridOptions {
  system: GridSystem;
  zoneMode: "dk" | "std";
  square: string;
  spacing: GridSpacing;
  showLabels: boolean;
  labelFormat: GridLabelFormat;
  zone: number;
  bearing: number;
}

function gridOptionsFromStore(zoneLng: number, zoneLat: number, bearing: number, region: MapRegion = "dk"): GridOptions {
  const m = useMapStore.getState();
  // Outside Denmark the grid follows the GPS zones; "32 for all of Denmark" is Danish only.
  const system = gridForRegion(m.gridSystem, region);
  const zoneMode = system === "mgrs" || region === "nordic" ? "std" : m.utmZoneMode;
  const dktm = isDktmSystem(system) ? dktmZoneOf(system) : null;
  return {
    system,
    zoneMode,
    square: mgrsSquare(zoneLat, zoneLng),
    spacing: m.gridSpacing,
    showLabels: m.showGridLabels,
    labelFormat: m.gridLabelFormat,
    // DKTM's zone is fixed by the system choice, not the location.
    zone: dktm ?? resolveUtmZone(zoneLng, zoneLat, zoneMode),
    bearing,
  };
}

// Line weights in mm — 10 km lines clearly heavier than the rest.
const GRID_LINE_MM: Record<GridLineClass, number> = { major: 0.55, medium: 0.3, minor: 0.22 };
const GRID_LINE_MINOR_SUBKM_MM = 0.12;
const LABEL_PT = 8;
const PREFIX_PT = 5.5;
const PT_TO_MM = 25.4 / 72;

/**
 * Draw UTM grid lines (with 10 km / 1 km hierarchy) and one coordinate label
 * per grid line in the white margin on all four sides.
 * Returns the spacing actually drawn (null if the grid was too dense).
 */
function drawUtmGrid(
  pdf: jsPDF,
  layout: PdfLayout,
  bounds: PrintFrameBounds,
  scale: number,
  opts: GridOptions,
  placeLabels: (draw: (margins: CreditMargins) => void) => void
): number | null {
  const { spacing } = resolvePrintSpacing(opts.spacing, scale);
  if (!spacing) return null;
  const { zone } = opts;
  const proj = createPaperProjector(bounds, layout, opts.bearing);

  const left = layout.marginMm;
  const top = layout.marginMm;
  const right = left + layout.mapWidthMm;
  const bottom = top + layout.mapHeightMm;

  // With a bearing the rendered image covers more than `bounds` — take the
  // lng/lat box of the four page corners so the grid reaches every corner.
  const corners = [
    proj.fromMm(left, top),
    proj.fromMm(right, top),
    proj.fromMm(right, bottom),
    proj.fromMm(left, bottom),
  ];
  const cover = {
    west: Math.min(...corners.map((c) => c.lng)),
    east: Math.max(...corners.map((c) => c.lng)),
    south: Math.min(...corners.map((c) => c.lat)),
    north: Math.max(...corners.map((c) => c.lat)),
  };
  const lines = isDktmSystem(opts.system) ? computeDktmGrid(cover, spacing, dktmZoneOf(opts.system)) : computeZonedGrid(cover, spacing, opts.zoneMode, zone);

  // Clip lines to the map area so nothing spills into the label margin.
  pdf.saveGraphicsState();
  pdf.rect(left, top, layout.mapWidthMm, layout.mapHeightMm, null);
  pdf.clip();
  pdf.discardPath();
  // Light lines first so the heavy 10 km lines sit on top.
  const order: GridLineClass[] = ["minor", "medium", "major"];
  for (const cls of order) {
    const subKmMinor = cls === "minor" && spacing < 1000;
    pdf.setLineWidth(subKmMinor ? GRID_LINE_MINOR_SUBKM_MM : GRID_LINE_MM[cls]);
    if (subKmMinor) pdf.setDrawColor(70, 70, 70);
    else pdf.setDrawColor(0, 0, 0);
    for (const line of lines) {
      if (line.cls !== cls) continue;
      const pts = line.coords.map(([lng, lat]) => proj.toMm(lng, lat));
      for (let i = 0; i < pts.length - 1; i++) {
        pdf.line(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
      }
    }
  }
  pdf.restoreGraphicsState();
  pdf.setDrawColor(0, 0, 0);

  if (opts.showLabels) {
    placeLabels((margins) => drawGridLabels(pdf, proj, { left, top, right, bottom }, layout.marginMm, lines, opts, margins));
  }
  return spacing;
}

export function drawGridLabels(
  pdf: jsPDF,
  proj: Pick<PaperProjector, "toMm">,
  rect: { left: number; top: number; right: number; bottom: number },
  marginMm: number,
  lines: ZonedGridLine[],
  opts: Pick<GridOptions, "system" | "labelFormat">,
  margins: CreditMargins = { left: 1, right: 1 }
) {
  pdf.setTextColor(0, 0, 0);
  pdf.setFont("helvetica", "bold");
  pdf.saveGraphicsState();
  pdf.setDrawColor(0);
  pdf.setLineWidth(0.12);

  const measure = (l: FormattedLabel, k: number) => {
    if (opts.system === "mgrs" && l.prefix) {
      const [zone, square] = l.prefix.trim().split(" ");
      pdf.setFontSize(5 * k);
      const zoneWidth = pdf.getTextWidth(zone);
      pdf.setFontSize(LABEL_PT * k);
      return { wp: 0, wm: Math.max(zoneWidth, pdf.getTextWidth(`${square} ${l.main}`)) };
    }
    pdf.setFontSize(PREFIX_PT * k);
    const wp = l.prefix ? pdf.getTextWidth(l.prefix) : 0;
    pdf.setFontSize(LABEL_PT * k);
    return { wp, wm: pdf.getTextWidth(l.main) };
  };

  const drawLabel = (l: FormattedLabel, x: number, baseline: number, align: "center" | "left" | "right", k: number) => {
    if (opts.system === "mgrs") {
      const [zone, square] = l.prefix.trim().split(" ");
      pdf.setFontSize(5 * k);
      pdf.text(zone, x, baseline - 2 * k, { align });
      pdf.setFontSize(LABEL_PT * k);
      pdf.text(`${square} ${l.main}`, x, baseline, { align });
      return;
    }
    const { wp, wm } = measure(l, k);
    const w = wp + wm;
    const x0 = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
    if (l.prefix) {
      pdf.setFontSize(PREFIX_PT * k);
      pdf.text(l.prefix, x0, baseline - LABEL_PT * k * PT_TO_MM * 0.3);
    }
    pdf.setFontSize(LABEL_PT * k);
    pdf.text(l.main, x0 + wp, baseline);
  };

  const mgrs = opts.system === "mgrs";
  const height = mgrs ? 2 + 5 * PT_TO_MM * 0.72 : LABEL_PT * PT_TO_MM * 0.72;
  const edges = [
    { from: [rect.left, rect.top], to: [rect.right, rect.top], side: "top" },
    { from: [rect.left, rect.bottom], to: [rect.right, rect.bottom], side: "bottom" },
    { from: [rect.left, rect.top], to: [rect.left, rect.bottom], side: "left" },
    { from: [rect.right, rect.top], to: [rect.right, rect.bottom], side: "right" },
  ] as const;

  const cornerLabels = new Set<string>();
  for (const { from, to, side } of edges) {
    const horizontal = side === "top" || side === "bottom";
    const length = horizontal ? rect.right - rect.left : rect.bottom - rect.top;
    const crossings = gridIntersections(lines, proj.toMm, [...from], [...to], opts.system, opts.labelFormat)
      .filter(({ t, lineKey }) => {
        const corner = t <= 1e-7 ? from : length - t <= 1e-7 ? to : null;
        if (!corner) return true;
        const key = `${corner.join(",")}:${lineKey}`;
        if (cornerLabels.has(key)) return false;
        cornerLabels.add(key);
        return true;
      });
    const gap = 0.7;
    const labels = crossings.map(({ t, label }) => {
      const { wp, wm } = measure(label, 1);
      const width = wp + wm;
      const labelHeight = !mgrs && label.prefix ? (LABEL_PT * 0.3 + PREFIX_PT * 0.72) * PT_TO_MM : height;
      const scale = horizontal ? 1 : Math.min(1, (marginMm - 1 - margins[side]) / width);
      const extent = (horizontal ? width : labelHeight) * scale;
      return { t, label, labelHeight, scale, extent };
    });

    // Reserve room for every label before placing the first one. Close
    // crossings can borrow space along the edge without shrinking the text.
    const required = labels.reduce((total, { extent }) => total + extent + gap, 0);
    const edgeScale = required > length ? length / required : 1;
    const inset = gap * edgeScale / 2;
    let remaining = required * edgeScale;
    let start = 0;
    for (const entry of labels) {
      const { t, label, labelHeight, extent } = entry;
      const scale = entry.scale * edgeScale;
      const half = extent * edgeScale / 2;
      const position = Math.max(start, Math.min(t - half - inset, length - remaining)) + half + inset;
      start = position + half + inset;
      remaining -= 2 * (half + inset);
      if (horizontal) {
        const top = side === "top";
        const edge = top ? rect.top : rect.bottom;
        const x = rect.left + position;
        const baseline = top ? edge - 1.5 : edge + 1.2 + labelHeight * scale;
        // Keep the association with the grid line when the label shifts.
        pdf.line(rect.left + t, edge, x, edge + (top ? -1.2 : 0.9));
        drawLabel(label, x, baseline, "center", scale);
      } else {
        const left = side === "left";
        const edge = left ? rect.left : rect.right;
        const direction = left ? -1 : 1;
        const y = rect.top + position;
        pdf.line(edge, rect.top + t, edge + direction * 0.7, y);
        drawLabel(label, edge + direction, y + half, left ? "right" : "left", scale);
      }
    }
  }

  pdf.restoreGraphicsState();
  pdf.setFont("helvetica", "normal");
}

interface GridInfo {
  greenland?: boolean;
  system: GridSystem;
  square: string;
  zone: number;
  spacing: number | null;
  /** UTM 33 over Swedish land: the same grid as SWEREF 99 TM, so say so. */
  sweref?: boolean;
}

function gridInfoBase(opts: GridOptions, bounds: PrintFrameBounds): Omit<GridInfo, "spacing"> {
  const sweref = opts.system === "utm" && opts.zone === 33 && boundsTouchSweden(bounds);
  return { greenland: countryForBounds(bounds) === "gl", system: opts.system, square: opts.square, zone: opts.zone, ...(sweref ? { sweref } : {}) };
}

export function drawAttribution(
  pdf: jsPDF,
  layout: { marginMm: number; mapWidthMm: number; mapHeightMm: number; pageWidthMm: number; pageHeightMm: number },
  scale: number,
  grid: GridInfo | null,
  /** Replaces the scale/grid text on the left (e.g. on the overview page). */
  leftText?: string,
  /** Who made the map data outside Denmark (mapDataCredit); the KDS credit when absent. */
  dataCredit?: string
) {
  pdf.setFontSize(6);
  pdf.setTextColor(100);

  const y = layout.pageHeightMm - 4;

  // Scale text on left
  let scaleText = `1:${scale.toLocaleString("da-DK")}`;
  if (grid) {
    scaleText += grid.system === "mgrs" ? ` | MGRS ${grid.square} / WGS84` : isDktmSystem(grid.system) ? ` | DKTM${grid.zone} / ETRS89` : ` | UTM ${grid.zone}N / ${grid.greenland ? "WGS84" : "ETRS89"}`;
    if (grid.sweref) scaleText += " (= SWEREF 99 TM)";
    if (grid.spacing) scaleText += ` | Gitter ${formatSpacing(grid.spacing)}`;
  }
  pdf.text(leftText ?? scaleText, layout.marginMm, y);

  // Attribution on right
  const domain = getBrand().credit.short;
  const attribution = dataCredit ? nordicPrintCredit(dataCredit, domain) : kdsPrintCredit(domain);
  pdf.text(getBrand().id === "mahoje" ? `Topokortet | ${attribution}` : attribution, layout.pageWidthMm - layout.marginMm, y, {
    align: "right",
  });
}

type CreditMargins = { left: number; right: number };

/** Outside the frame, leaving the top and bottom for the legend, grid and scale. */
export function drawThirdPartyCredits(
  pdf: jsPDF,
  layout: PdfLayout,
  where?: PrintPlace,
  depthSources?: ReadonlySet<string>
): CreditMargins {
  const margins = { left: 1, right: 1 };
  const { credits, notForNavigation } = thirdPartyCredits(where, depthSources);
  if (!credits.length && !notForNavigation) return margins;
  const link = `${getBrand().credit.short}/kilder`;
  const terms = `Vilkår: ${DDM_TERMS_PAGE_URL}`;
  const compact = credits.map((c) => {
    if (c.startsWith("Kyst og søer ©") || c.startsWith("Bøjer og fyr: ©")) return "© OpenStreetMap-bidragydere (ODbL)";
    return c.replace(terms, "").replace(`Dybdekurver og -tal beregnet af ${dataProducer}`, "").trim();
  });
  const text = [...new Set(compact), link].join("  |  ");
  // Bold line: the navigation warning and, for terrain-only orienteering sheets, what white means.
  const warningText = [notForNavigation && NAVIGATION_WARNING, credits.includes(OKORT_DTM_NOTE) && OKORT_DTM_WARNING]
    .filter(Boolean).join("  ");
  const hasWarning = warningText !== "";
  const { marginMm, mapHeightMm, pageWidthMm } = layout;
  pdf.setTextColor(65);
  pdf.setFont("helvetica", "normal");
  // Two columns on each side at most, including a separate bold warning.
  let size = 6;
  let lines: string[];
  do {
    pdf.setFontSize(size);
    lines = pdf.splitTextToSize(text, mapHeightMm - 2) as string[];
    if (lines.length <= (hasWarning ? 3 : 4)) break;
    size -= 0.25;
  } while (size > 0);
  if (hasWarning) lines.unshift(warningText);
  lines.forEach((line, i) => {
    // A wrapped source continues alongside its first line, on the same edge.
    const left = hasWarning ? i === 0 || i === 3 : i >= 2;
    const inner = hasWarning ? i >= 2 : i % 2 === 1;
    const inset = inner ? 6.3 : 4;
    margins[left ? "left" : "right"] = inset + 0.3;
    const x = left ? inset : pageWidthMm - inset;
    const y = marginMm + (left ? mapHeightMm - 1 : 1);
    const warning = hasWarning && i === 0;
    pdf.setFont("helvetica", warning ? "bold" : "normal");
    pdf.setFontSize(warning ? 6.5 : size);
    pdf.text(line, x, y, { angle: left ? 90 : -90 });
    for (const [label, url] of [["Dybdemodel", DDM_TERMS_PAGE_URL], [link, `https://${link}`]]) {
      const start = line.indexOf(label);
      if (start < 0) continue;
      const offset = pdf.getTextWidth(line.slice(0, start));
      const length = pdf.getTextWidth(label);
      pdf.link(left ? x - 2 : x, left ? y - offset - length : y + offset, 2, length, { url });
    }
  });
  pdf.setFont("helvetica", "normal");
  return margins;
}

/** Where a print is: the source family and the area its credits are for. */
interface PrintPlace {
  country?: ReturnType<typeof topoCountryAt>;
  nlsEnabled?: boolean;
  lantmaterietEnabled?: boolean;
  region: MapRegion;
  bounds: PrintFrameBounds;
}

/**
 * Footer credit for the map data outside Denmark: the Nordic sources the print
 * shows. Undefined in Denmark, where the footer keeps the KDS credit.
 */
export function mapDataCredit(baseLayer: BaseLayer, where: PrintPlace): string | undefined {
  if (where.region === "dk") return undefined;
  if (baseLayer === "none") return "Intet basiskort"; // overlay credits are in the margin
  if (!usesNordicTopo(baseLayer, where.region)) return "Kortdata: OpenStreetMap-bidragydere";
  const selected = printSource(baseLayer, where);
  if (selected) return `Kortdata: ${selected.name}`;
  const shown = nordicSourcesInBounds(where.bounds);
  const names = [shown.kartverket && "Kartverket", shown.openTopoMap && "OpenTopoMap/OpenStreetMap"].filter(Boolean);
  return `Kortdata: ${names.join(", ")}`;
}

/**
 * Credits for non-KDS data in the print: OSM base map, Nordic topo and third-party overlays.
 * `depthSources`: the søkort sources (ddm, emodnet, novana) the print shows; all of them when unknown.
 */
export function thirdPartyCredits(
  where?: PrintPlace,
  depthSources?: ReadonlySet<string>
): { credits: string[]; notForNavigation: boolean } {
  const { baseLayer: chosen, overlays, viewState } = useMapStore.getState();
  const baseLayer = shownBaseLayer(chosen, loadedCoverage(), viewState.longitude, viewState.latitude);
  const credits: string[] = [];
  let notForNavigation = false;
  if (baseLayer === "okort") {
    // The renderer loads the coverage before an okort print, so it is known here.
    // The print is the frame turned by the map bearing, so its corners reach past where.bounds.
    if (where && withoutVegetationIn(loadedCoverage(), where.bounds, useMapStore.getState().viewState.bearing)) credits.push(OKORT_DTM_NOTE);
    credits.push(OKORT_NOTE, OKORT_LEGEND, OKORT_CREDIT);
  }
  if (baseLayer === "osm") credits.push("Kort: OpenStreetMap-bidragydere (ODbL)");
  if (where && usesNordicTopo(baseLayer, where.region)) {
    const selected = printSource(baseLayer, where);
    if (selected?.cfg.credit) credits.push(selected.cfg.credit);
    else {
      const shown = nordicSourcesInBounds(where.bounds);
      if (shown.kartverket && KARTVERKET_TOPO_SOURCE.credit) credits.push(KARTVERKET_TOPO_SOURCE.credit);
      if (shown.openTopoMap && OPENTOPOMAP_SOURCE.credit) credits.push(OPENTOPOMAP_SOURCE.credit);
    }
  }
  const chart = overlays.some((o) => o.id === "soekort" && o.enabled);
  for (const o of overlays) {
    if (!o.enabled) continue;
    const src = overlaySource(o.id, where?.region ?? "dk", chart);
    const own = src.soekort ? soekortCredits(depthSources) : src.credit ? [src.credit] : [];
    // 5 and 10 m share one; EMODnet in the søkort and the EMODnet WMS too.
    for (const c of own) if (!credits.includes(c)) credits.push(c);
    if (src.notForNavigation) notForNavigation = true;
  }
  // Catalogue routes printed as imported layers carry their source's credit.
  for (const layer of useImportStore.getState().layers) {
    if (layer.visible && layer.credit && !credits.includes(layer.credit)) credits.push(layer.credit);
  }
  return { credits, notForNavigation };
}

type DeclinationDiagram = typeof import("./declinationDiagram");

/** Loads the declination model on demand, and only when the diagram is switched on. */
export async function loadDeclinationDiagram(showDeclination: boolean): Promise<DeclinationDiagram | null> {
  return showDeclination ? import("./declinationDiagram") : null;
}

/** Misvisning diagram for the frame centre; grid north only when a coordinate grid is on. */
export function drawDeclination(
  diagram: DeclinationDiagram | null,
  pdf: jsPDF,
  layout: PdfLayout,
  bounds: PrintFrameBounds,
  gridInfo: GridInfo | null,
  bearing: number
) {
  if (!diagram) return;
  let centralMeridian: number | null = null;
  if (gridInfo) {
    centralMeridian = isDktmSystem(gridInfo.system)
      ? DKTM_PARAMS[dktmZoneOf(gridInfo.system)].lon0
      : utmCentralMeridian(gridInfo.zone);
  }
  const info = diagram.computeDeclinationInfo(
    (bounds.north + bounds.south) / 2,
    (bounds.west + bounds.east) / 2,
    centralMeridian
  );
  if (info) diagram.drawDeclinationDiagram(pdf, layout, info, bearing);
}

async function generateMultiPagePdf({
  scale,
  paperFormat,
  orientation,
  dpi,
  onProgress,
}: GeneratePdfOptions): Promise<void> {
  const mapState = useMapStore.getState();
  const printState = usePrintStore.getState();
  const { nlsEnabled, lantmaterietEnabled } = mapState;
  const style: MapStyle = mapState.style;
  const baseLayer: BaseLayer = shownBaseLayer(mapState.baseLayer, loadedCoverage(), mapState.viewState.longitude, mapState.viewState.latitude);
  const overlays: OverlayState[] = mapState.overlays;
  const legend = depthLegendVariant(overlays, mapState.soekortVariant);
  const importedLayers = useImportStore.getState().layers;
  const drawnFeatures = useDrawStore.getState().features;
  const showUtmGrid = mapState.showUtmGrid;
  // Sheets are cut from a north-up grid; a sub-threshold bearing (rotations
  // above it are refused) would turn each sheet about its own centre.
  const bearing = 0;
  const layout = calculatePdfLayout(paperFormat, orientation, dpi);
  // One source family for the whole sheet set, from its centre: sheets must fit together.
  const country = topoCountryAt(mapState.viewState.longitude, mapState.viewState.latitude);
  const region = mapRegionAt(mapState.viewState.longitude, mapState.viewState.latitude);

  const { cells } = calculateMultiPageGrid(
    mapState.viewState.longitude,
    mapState.viewState.latitude,
    paperFormat,
    orientation,
    scale,
    printState.overlapMm,
    printState.gridCols,
    printState.gridRows
  );

  // A sheet grid gets an overview page first (skipped for a single sheet).
  const withOverview = cells.length > 1;
  const totalPages = cells.length + (withOverview ? 1 : 0);
  printState.setTotalPages(totalPages);
  const { gridCols, gridRows, overlapMm } = printState;
  // The ground the whole sheet set covers: the overview's extent and the credits' scope.
  const totalBounds = {
    west: Math.min(...cells.map((c) => c.bounds.west)),
    east: Math.max(...cells.map((c) => c.bounds.east)),
    south: Math.min(...cells.map((c) => c.bounds.south)),
    north: Math.max(...cells.map((c) => c.bounds.north)),
  };

  const pdf = new jsPDF({
    orientation: orientation === "landscape" ? "landscape" : "portrait",
    unit: "mm",
    format: [layout.pageWidthMm, layout.pageHeightMm],
  });
  applyPrintPreferences(pdf);

  let declinationDiagram: DeclinationDiagram | null = null;
  // The søkort sources on any sheet; the credit boxes are drawn once all sheets are rendered.
  let depthSources: Set<string> | undefined;
  let pageSources: Set<string> | undefined;
  let pageZoom: number | undefined;
  const addDepthSources = (found: Set<string>, zoom: number) => {
    pageSources = found;
    pageZoom = zoom;
    depthSources = new Set([...(depthSources ?? []), ...found]);
  };
  let firstSheetLabels: ((margins: CreditMargins) => void) | undefined;
  const creditBoxes: { page: number; where: PrintPlace }[] = [];
  try {
    declinationDiagram = await loadDeclinationDiagram(printState.showDeclination ?? (baseLayer !== "none"));
    if (withOverview) {
      printState.setGeneratingPage(1);
      const area = calculatePrintArea(paperFormat, orientation, scale);
      const overlapM = (overlapMm * scale) / 1000;
      const groundW = area.groundWidthM + (gridCols - 1) * (area.groundWidthM - overlapM);
      const groundH = area.groundHeightM + (gridRows - 1) * (area.groundHeightM - overlapM);
      const place = overviewPlacement(layout, groundW, groundH);
      onProgress?.({ stage: "render", tilesLoaded: 0, tilesTotal: 0 });
      // A small, quick render: the overview is for orientation, not for reading.
      const overviewImg = await renderMapToImage({
        onTileProgress: (tilesLoaded, tilesTotal) => onProgress?.({ stage: "render", tilesLoaded, tilesTotal }),
        bounds: totalBounds,
        scale: (groundW * 1000) / place.w,
        canvasWidth: Math.round((place.w / 25.4) * 100),
        canvasHeight: Math.round((place.h / 25.4) * 100),
        pxPerMm: 100 / 25.4,
        style,
        baseLayer,
        overlays,
        importedLayers,
        drawnFeatures,
        bearing: 0,
        region, country, nlsEnabled, lantmaterietEnabled,
        soekortVariant: mapState.soekortVariant,
        photoUnderlay: mapState.photoUnderlay,
        onSoekortSources: addDepthSources,
      });
      onProgress?.({ stage: "assemble", tilesLoaded: 0, tilesTotal: 0 });
      pdf.addImage(overviewImg, "JPEG", place.x, place.y, place.w, place.h);
      drawOverview(pdf, layout, place, overviewCells(place, gridCols, gridRows, area.groundWidthM, area.groundHeightM, overlapM), {
        cols: gridCols,
        rows: gridRows,
        paper: paperFormat,
        scale,
        overlapMm,
        assembled: assembledSizeCm(layout, gridCols, gridRows, overlapMm),
      });
      const overviewPlace = { region, country, nlsEnabled, lantmaterietEnabled, bounds: totalBounds };
      drawAttribution(pdf, layout, scale, null, "Oversigt, ikke i målestok", mapDataCredit(baseLayer, overviewPlace));
      drawDepthLegend(pdf, layout, legend, pageSources, pageZoom);
      creditBoxes.push({ page: 1, where: overviewPlace });
    }

    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      const pageNo = i + 1 + (withOverview ? 1 : 0);
      printState.setGeneratingPage(pageNo);

      if (pageNo > 1) {
        pdf.addPage([layout.pageWidthMm, layout.pageHeightMm], orientation === "landscape" ? "landscape" : "portrait");
      }

      onProgress?.({ stage: "render", tilesLoaded: 0, tilesTotal: 0 });
      const imgData = await renderMapToImage({
        onTileProgress: (tilesLoaded, tilesTotal) => onProgress?.({ stage: "render", tilesLoaded, tilesTotal }),
        bounds: cell.bounds,
        scale,
        canvasWidth: layout.canvasWidth,
        canvasHeight: layout.canvasHeight,
        pxPerMm: layout.canvasWidth / layout.mapWidthMm,
        style,
        baseLayer,
        overlays,
        importedLayers,
        drawnFeatures,
        bearing,
        region, country, nlsEnabled, lantmaterietEnabled,
        soekortVariant: mapState.soekortVariant,
        photoUnderlay: mapState.photoUnderlay,
        onSoekortSources: addDepthSources,
      });

      onProgress?.({ stage: "assemble", tilesLoaded: 0, tilesTotal: 0 });
      await yieldToMain();
      pdf.addImage(imgData, "JPEG", layout.marginMm, layout.marginMm, layout.mapWidthMm, layout.mapHeightMm);

      // Sheet label, with page number so a stack can be put back in order.
      const pageLabel = `Ark ${cell.label} (side ${pageNo} af ${totalPages})`;
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8);
      pdf.setTextColor(0);
      // Keep the title above the grid labels when both use the top margin.
      const titleInset = showUtmGrid && useMapStore.getState().showGridLabels ? 6.5 : 2;
      pdf.text(pageLabel, layout.marginMm + 2, layout.marginMm - titleInset);
      pdf.setFont("helvetica", "normal");
      drawCropMarks(pdf, layout);

      let gridInfo: GridInfo | null = null;
      if (showUtmGrid) {
        const opts = gridOptionsFromStore((cell.bounds.west + cell.bounds.east) / 2, (cell.bounds.south + cell.bounds.north) / 2, bearing, region);
        const spacing = drawUtmGrid(pdf, layout, cell.bounds, scale, opts, (draw) => {
          // A1's credits depend on all sheets. Delay its labels until the columns are known.
          if (i === 0) firstSheetLabels = draw;
          else draw({ left: 1, right: 1 });
        });
        gridInfo = { ...gridInfoBase(opts, cell.bounds), spacing };
      }
      const neighbours = sheetNeighbours(cell, gridCols, gridRows);
      // After the grid, so the white box keeps grid lines off the hint.
      drawAssemblyMarks(pdf, layout, neighbours, overlapMm);

      // Keep the stacked boxes above the dashed line and out of the covered strip.
      const bottomInsetMm = neighbours.bottom ? overlapMm : 0;
      if (printState.showScaleBar ?? (baseLayer !== "none")) drawScaleBar(pdf, layout, scale, bottomInsetMm);
      if (printState.showNorthArrow ?? (baseLayer !== "none")) drawNorthArrow(pdf, layout, bearing);
      drawControlLine(pdf, layout, bottomInsetMm);

      const sheetPlace = { region, country, nlsEnabled, lantmaterietEnabled, bounds: cell.bounds };
      drawAttribution(pdf, layout, scale, gridInfo, undefined, mapDataCredit(baseLayer, sheetPlace));
      drawDepthLegend(pdf, layout, legend, pageSources, pageZoom);
      // Once on the assembled map (sheet A1), not a white box on every sheet.
      // Its credits cover every sheet, since the box speaks for the whole map.
      if (i === 0) {
        const where = { region, country, nlsEnabled, lantmaterietEnabled, bounds: totalBounds };
        creditBoxes.push({ page: pageNo, where });
      }
      drawDeclination(declinationDiagram, pdf, layout, cell.bounds, gridInfo, bearing);
    }
    // The søkort credits depend on every sheet, so the boxes go in now.
    const lastPage = pdf.getNumberOfPages();
    for (const box of creditBoxes) {
      pdf.setPage(box.page);
      const margins = drawThirdPartyCredits(pdf, layout, box.where, depthSources);
      if (box.page === (withOverview ? 2 : 1)) firstSheetLabels?.(margins);
    }
    pdf.setPage(lastPage);
    if (lakeChartsOn(overlays)) {
      await addLakeChartPages(pdf, layout, orientation, {
        west: Math.min(...cells.map((c) => c.bounds.west)),
        east: Math.max(...cells.map((c) => c.bounds.east)),
        south: Math.min(...cells.map((c) => c.bounds.south)),
        north: Math.max(...cells.map((c) => c.bounds.north)),
      });
    }
  } finally {
    // Reset progress state even if a page render throws, so the UI does not
    // stay stuck on "Side X af Y...".
    printState.setGeneratingPage(0);
    printState.setTotalPages(0);
  }

  // Record in print history
  useHistoryStore.getState().addEntry({
    lng: mapState.viewState.longitude,
    lat: mapState.viewState.latitude,
    zoom: mapState.viewState.zoom,
    scale,
    paperFormat,
    orientation,
    baseLayer,
  });

  await downloadPdf(pdf, buildFilename(scale, paperFormat, cells.length));
}
