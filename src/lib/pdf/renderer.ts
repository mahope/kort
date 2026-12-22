import { isOffline, OFFLINE_MESSAGE } from "@/lib/pdf/offline";
import * as maplibregl from "maplibre-gl";
import type { PrintFrameBounds } from "@/types/print";
import type { MapStyle, BaseLayer, OverlayState } from "@/types/map";
import { configureMaplibreWorker } from "@/lib/map/workerUrl";
import type { ImportedLayer } from "@/stores/importStore";
import type { DrawnFeature } from "@/stores/drawStore";
import { transformRequest } from "@/lib/map/styles";
import {
  getBaseMapStyle,
  getRasterBaseLayers,
  layerMinzoom,
  NORDIC_TOPO_SOURCES,
  OVERLAY_SOURCES,
  overlaySource,
  printTilesFor,
  printSource,
  printZoomLimit,
  usesNordicTopo,
  type RasterSourceConfig,
} from "@/lib/map/sources";
import { type topoCountryAt, mapRegionForBounds, nordicSourcesInBounds, type MapRegion } from "@/lib/geo/regions";
import { padBounds } from "@/lib/geo/bounds";
import { createPaperProjector } from "./gridProjection";
import { getMaxCanvasSize, canvasLimitMessage } from "./limits";
import { contourLayers, contourSourceUrl, ensurePmtilesProtocol, SCREEN_PX_PER_MM } from "@/lib/map/contours";
import { vectorOverlayLayers, vectorOverlaySource } from "@/lib/map/vectorOverlays";
import { attachMapIcons } from "@/lib/map/seamarkIcons";
import { isUdeKind } from "@/lib/ude/kinds";
import {
  DEFAULT_SOEKORT_VARIANT,
  SOEKORT_URL,
  soekortAnchors,
  depthZoomOffset,
  soekortLayersWithAnchors,
  type SoekortVariant,
} from "@/lib/map/soekortStyle";
import { icelandContours } from "./iceland";
import { timed } from "./timing";
import { retryTiles, type FailedTile, type TileEvent } from "@/lib/map/tileRetry";

import { covers, pilotCoverage, OKORT_URL } from "@/lib/map/okort";
import { baseOpacity } from "@/lib/map/photoUnderlay";

const PRINT_RASTER_BASE_LAYERS = getRasterBaseLayers("print");

// JPEG quality for the rendered map image embedded in the PDF.
const MAP_JPEG_QUALITY = 0.92;

// Failed tiles are retried this many times, with a growing pause, before the
// render is aborted.
export const TILE_RETRIES = 2;
const TILE_RETRY_PAUSE_MS = 1000;

function missingTilesMessage(count: number): string {
  const tiles = count === 1 ? "1 kortflise mangler" : `${count} kortfliser mangler`;
  return `${tiles}, så PDF'en ville have huller i kortet. Prøv igen.`;
}

/** Called whenever the number of requested or loaded map tiles changes. */
type TileProgress = (loaded: number, total: number) => void;

/** Tracks tiles that errored and have not (yet) loaded successfully. */
function trackFailedTiles(map: maplibregl.Map, failedSources: Set<string>) {
  const failed = new Map<string, FailedTile>();
  let anonymous = 0;
  map.on("error", (e) => {
    const ev = e as unknown as TileEvent;
    if (!ev.sourceId) return; // style/glyph errors are not tile errors
    // A source error without a tile: the source itself (e.g. the contour archive's
    // header) could not load. MapLibre then marks it loaded with no tiles, so the
    // tile wait would pass and the PDF would silently miss the layer.
    if (!ev.tile) {
      // Remote archives can fail before the first tile; a broken local import
      // (GeoJSON worker error) is not "a layer that could not be fetched".
      if (ev.sourceId.endsWith("-overlay") || ev.sourceId === "base-okort") failedSources.add(ev.sourceId);
      return;
    }
    const tileKey = ev.tile.tileID?.key;
    failed.set(`${ev.sourceId}/${tileKey ?? `anon${anonymous++}`}`, { sourceId: ev.sourceId, tileKey });
  });
  map.on("data", (e) => {
    const ev = e as unknown as TileEvent;
    if (ev.dataType === "source" && ev.tile && ev.sourceId) {
      failed.delete(`${ev.sourceId}/${ev.tile.tileID?.key}`);
    }
  });
  return failed;
}

/** Counts distinct tiles that started loading and those that arrived, to drive the progress display. */
function trackTileProgress(map: maplibregl.Map, onProgress: TileProgress) {
  const requested = new Set<string>();
  const loaded = new Set<string>();
  const key = (ev: TileEvent) => `${ev.sourceId}/${ev.tile?.tileID?.key}`;
  map.on("dataloading", (e) => {
    const ev = e as unknown as TileEvent;
    if (ev.dataType !== "source" || !ev.tile || !ev.sourceId) return;
    requested.add(key(ev));
    onProgress(loaded.size, requested.size);
  });
  map.on("data", (e) => {
    const ev = e as unknown as TileEvent;
    if (ev.dataType !== "source" || !ev.tile || !ev.sourceId) return;
    const k = key(ev);
    requested.add(k);
    loaded.add(k);
    onProgress(loaded.size, requested.size);
  });
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function getDashArray(lineStyle: string): number[] | undefined {
  switch (lineStyle) {
    case "dashed": return [4, 3];
    case "dotted": return [1, 2];
    default: return undefined;
  }
}

interface RenderOptions {
  /** Scale denominator on paper, before rounding the canvas dimensions. */
  scale: number;
  bounds: PrintFrameBounds;
  canvasWidth: number;
  canvasHeight: number;
  style: MapStyle;
  baseLayer: BaseLayer;
  overlays: OverlayState[];
  importedLayers?: ImportedLayer[];
  drawnFeatures?: DrawnFeature[];
  bearing?: number;
  /** Canvas pixels per millimetre on paper, for vector line widths (contours). */
  pxPerMm?: number;
  onTileProgress?: TileProgress;
  /** Source family; defaults to the one at the centre of `bounds` (multi-page passes one for all sheets). */
  region?: MapRegion;
  country?: ReturnType<typeof topoCountryAt>;
  nlsEnabled?: boolean;
  lantmaterietEnabled?: boolean;
  soekortVariant?: SoekortVariant;
  /** Orthophoto under the base map, drawn at this opacity (0-1); see lib/map/photoUnderlay.ts. */
  photoUnderlay?: number | null;
  /** Called with the `src` values (ddm, emodnet, novana) the søkort tiles of this print hold, for the credits. */
  onSoekortSources?: (sources: Set<string>, screenZoom: number) => void;
}

/** Renders the map at target resolution and returns it as JPEG bytes. */
export async function renderMapToImage({
  scale,
  bounds,
  canvasWidth,
  canvasHeight,
  style,
  baseLayer,
  overlays,
  importedLayers = [],
  drawnFeatures = [],
  bearing = 0,
  pxPerMm = SCREEN_PX_PER_MM,
  onTileProgress,
  region,
  country, nlsEnabled, lantmaterietEnabled,
  soekortVariant = DEFAULT_SOEKORT_VARIANT,
  photoUnderlay = null,
  onSoekortSources,
}: RenderOptions): Promise<Uint8Array> {
  if (isOffline()) throw new Error(OFFLINE_MESSAGE);

  if (baseLayer === "okort") {
    const area = await pilotCoverage();
    const width = canvasWidth / pxPerMm;
    const height = canvasHeight / pxPerMm;
    const projector = createPaperProjector(bounds, { marginMm: 0, mapWidthMm: width, mapHeightMm: height }, bearing);
    const covered = [0, width].every(x => [0, height].every(y => {
      const { lng, lat } = projector.fromMm(x, y);
      return covers(area, lng, lat);
    }));
    if (!covered) {
      throw new Error("Orienteringskortet dækker ikke hele udskriften. Vælg et mindre udsnit eller et andet basiskort.");
    }
  }

  const maxSize = getMaxCanvasSize();
  if (Math.max(canvasWidth, canvasHeight) > maxSize) {
    throw new Error(canvasLimitMessage(canvasWidth, canvasHeight, maxSize));
  }

  // Create hidden container at target resolution
  const container = document.createElement("div");
  container.style.position = "absolute";
  container.style.left = "-9999px";
  container.style.top = "-9999px";
  container.style.width = `${canvasWidth}px`;
  container.style.height = `${canvasHeight}px`;
  document.body.appendChild(container);

  let map: maplibregl.Map | undefined;
  try {
    // The frame centre decides (as on screen) unless given: outside Denmark the Nordic topo replaces the Danish base maps.
    const nordic = usesNordicTopo(baseLayer, region ?? mapRegionForBounds(bounds));
    const mapStyle = getBaseMapStyle(baseLayer, style, nordic);
    // Paper resolution, for WMS servers that scale symbols by it (Kartverket).
    const dpi = pxPerMm * 25.4;
    const rasterSourceSpec = (cfg: RasterSourceConfig) => ({
      type: "raster" as const,
      tiles: printTilesFor(cfg, dpi),
      tileSize: cfg.tileSize,
      ...printZoomLimit(cfg, dpi),
      ...(cfg.bounds ? { bounds: cfg.bounds } : {}),
    });

    const centerLng = (bounds.west + bounds.east) / 2;
    const centerLat = (bounds.north + bounds.south) / 2;

    const mapOptions: maplibregl.MapOptions = {
      container,
      style: mapStyle,
      transformRequest,
      interactive: false,
      attributionControl: false,
      pixelRatio: 1,
      // MapLibre's own default (4096 px) silently scales a larger canvas down,
      // which made A2 at 300 dpi and A1/A0 fail. Allow what the GPU can do.
      maxCanvasSize: [maxSize, maxSize],
      canvasContextAttributes: { preserveDrawingBuffer: true },
    };

    if (bearing !== 0) {
      // With bearing, use center/zoom instead of bounds
      // MapLibre uses 512 px tiles: ground resolution = (cos(lat) * 40075016.686) / (512 * 2^zoom)
      // We need: canvasWidth px = groundWidth m, so zoom = log2(cos(lat) * 40075016.686 * canvasWidth / (512 * groundWidth))
      const groundWidthM = bounds.east - bounds.west;
      const latRad = (centerLat * Math.PI) / 180;
      const metersPerDegreeLng = 111320 * Math.cos(latRad);
      const groundWidthMeters = groundWidthM * metersPerDegreeLng;
      const groundResolution = groundWidthMeters / canvasWidth; // meters per pixel
      const zoom = Math.log2((Math.cos(latRad) * 40075016.686) / (512 * groundResolution));

      mapOptions.center = [centerLng, centerLat];
      mapOptions.zoom = zoom;
      mapOptions.bearing = bearing;
    } else {
      mapOptions.bounds = [
        [bounds.west, bounds.south],
        [bounds.east, bounds.north],
      ];
      mapOptions.fitBoundsOptions = { padding: 0 };
    }

    configureMaplibreWorker();
    map = new maplibregl.Map(mapOptions);
    const failedSources = new Set<string>();
    const failedTiles = trackFailedTiles(map, failedSources);
    if (onTileProgress) trackTileProgress(map, onTileProgress);

    await waitForMapLoad(map);
    // Where the depth layers go in the base map, read before anything is added on top.
    const soekortOn = overlays.some((o) => o.enabled && OVERLAY_SOURCES[o.id].soekort);
    const anchors = soekortOn ? soekortAnchors(map.getStyle().layers) : null;

    // Add raster base layer if not skaermkort
    const rasterSource = PRINT_RASTER_BASE_LAYERS[baseLayer === "mapant" ? "dtk25" : baseLayer];
    const selected = nordic && printSource(baseLayer, { country, bounds, nlsEnabled, lantmaterietEnabled });
    // Bound the WFS query to detailed sheets. getBounds includes rotated corners.
    const drawContours = selected && selected.id === "nordic-is" && scale <= 100000;
    if (selected) {
      map.addSource(selected.id, rasterSourceSpec(selected.cfg));
      map.addLayer({ id: `${selected.id}-layer`, type: "raster", source: selected.id });
      if (drawContours) {
        map.addSource("is-contours", { type: "geojson", data: await icelandContours(map.getBounds()) });
        for (const layer of contourLayers("is-contours", 20, 1, pxPerMm)) map.addLayer(layer);
      }
    } else if (nordic) {
      // Only the sources this print can show: no Kartverket requests for a
      // print in Sweden, no OpenTopoMap ones inside Norway. Padded, since a
      // rotated map shows more than the frame's bounding box.
      const shown = nordicSourcesInBounds(padBounds(bounds, 0.5));
      const wanted = { "nordic-opentopomap": shown.openTopoMap, "nordic-kartverket": shown.kartverket };
      for (const { id, cfg } of NORDIC_TOPO_SOURCES) {
        if (!wanted[id as keyof typeof wanted]) continue;
        map.addSource(id, rasterSourceSpec(cfg));
        map.addLayer({ id: `${id}-layer`, type: "raster", source: id });
      }
    } else {
      // As on screen: the orthophoto under a semi-transparent base map.
      const opacity = baseOpacity(photoUnderlay, baseLayer, region ?? mapRegionForBounds(bounds));
      if (opacity < 1) {
        map.addSource("photo-underlay", rasterSourceSpec(PRINT_RASTER_BASE_LAYERS.ortofoto));
        map.addLayer({ id: "photo-underlay-layer", type: "raster", source: "photo-underlay" });
      }
      const paint = { "raster-opacity": opacity };
      if (baseLayer === "okort") {
        ensurePmtilesProtocol();
        map.addSource("base-okort", { type: "raster", url: OKORT_URL, tileSize: 256 });
        map.addLayer({ id: "base-okort-layer", type: "raster", source: "base-okort", paint });
      } else if (rasterSource) {
        map.addSource(`base-${baseLayer}`, rasterSourceSpec(rasterSource));
        map.addLayer({ id: `base-${baseLayer}-layer`, type: "raster", source: `base-${baseLayer}`, paint });
      }
    }

    // Add active overlays
    const soekortLayerIds: string[] = [];
    const vectorSources: string[] = [];
    const activeOverlays = overlays.filter((o) => o.enabled);
    for (const overlay of activeOverlays) {
      const sourceConfig = overlaySource(overlay.id, region ?? mapRegionForBounds(bounds), soekortOn);
      const sourceId = `${overlay.id}-overlay`;
      if (sourceConfig.vector) {
        vectorSources.push(sourceId);
        // Seamarks and the Friluftsliv facilities draw our own icons.
        if (sourceConfig.vector === "soemaerker" || isUdeKind(sourceConfig.vector)) attachMapIcons(map);
        map.addSource(sourceId, vectorOverlaySource(sourceConfig.vector));
        for (const layer of vectorOverlayLayers(sourceConfig.vector, sourceId, overlay.opacity, pxPerMm)) map.addLayer(layer);
        continue;
      }
      if (sourceConfig.soekort) {
        ensurePmtilesProtocol();
        map.addSource(sourceId, { type: "vector", url: `pmtiles://${SOEKORT_URL}` });
        const layers = soekortLayersWithAnchors(sourceId, anchors, { variant: soekortVariant, opacity: overlay.opacity, pxPerMm });
        for (const { layer, beforeId } of layers) {
          map.addLayer(layer, beforeId);
          // queryRenderedFeatures also returns features drawn at opacity 0: at 0 % nothing shows, so nothing is credited.
          if (overlay.opacity > 0) soekortLayerIds.push(layer.id);
        }
        continue;
      }
      if (sourceConfig.contourInterval) {
        ensurePmtilesProtocol();
        map.addSource(sourceId, { type: "vector", url: contourSourceUrl() });
        for (const layer of contourLayers(sourceId, sourceConfig.contourInterval, overlay.opacity, pxPerMm)) map.addLayer(layer);
        continue;
      }
      map.addSource(sourceId, rasterSourceSpec(sourceConfig));
      map.addLayer({
        id: `${sourceId}-layer`,
        type: "raster",
        source: sourceId,
        ...layerMinzoom(sourceConfig, dpi),
        paint: { "raster-opacity": overlay.opacity, ...sourceConfig.paint },
      });
    }

    // Add imported layers
    for (const layer of importedLayers.filter((l) => l.visible)) {
      const sourceId = `pdf-import-${layer.id}`;
      map.addSource(sourceId, { type: "geojson", data: layer.geojson });
      map.addLayer({
        id: `${sourceId}-fill`,
        type: "fill",
        source: sourceId,
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: {
          "fill-color": layer.style.fillColor,
          "fill-opacity": layer.style.fillOpacity,
        },
      });
      const dash = getDashArray(layer.style.lineStyle);
      map.addLayer({
        id: `${sourceId}-line`,
        type: "line",
        source: sourceId,
        filter: ["any", ["==", ["geometry-type"], "LineString"], ["==", ["geometry-type"], "Polygon"]],
        paint: {
          "line-color": layer.style.lineColor,
          "line-width": layer.style.lineWidth,
          ...(dash ? { "line-dasharray": dash } : {}),
        },
      });
      map.addLayer({
        id: `${sourceId}-point`,
        type: "circle",
        source: sourceId,
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-color": layer.style.fillColor,
          "circle-radius": layer.style.lineWidth + 2,
          "circle-stroke-color": layer.style.lineColor,
          "circle-stroke-width": 2,
        },
      });
    }

    // Add drawn features — one source+layer set per feature to preserve individual styles
    for (let i = 0; i < drawnFeatures.length; i++) {
      const f = drawnFeatures[i];
      const ds = f.style;
      const sourceId = `pdf-drawn-${i}`;
      map.addSource(sourceId, {
        type: "geojson",
        data: { type: "FeatureCollection", features: [f.geojson] },
      });
      map.addLayer({
        id: `${sourceId}-fill`,
        type: "fill",
        source: sourceId,
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "fill-color": ds.fillColor, "fill-opacity": ds.fillOpacity },
      });
      map.addLayer({
        id: `${sourceId}-line`,
        type: "line",
        source: sourceId,
        filter: ["any", ["==", ["geometry-type"], "LineString"], ["==", ["geometry-type"], "Polygon"]],
        paint: { "line-color": ds.lineColor, "line-width": ds.lineWidth },
      });
      map.addLayer({
        id: `${sourceId}-point`,
        type: "circle",
        source: sourceId,
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-color": ds.fillColor,
          "circle-radius": ds.lineWidth + 2,
          "circle-stroke-color": ds.lineColor,
          "circle-stroke-width": 2,
        },
      });
    }

    // UTM grid is drawn as vector lines in the PDF generator (drawUtmGrid),
    // not baked into the raster image, for crisp output at any zoom level.

    // Wait for all tiles (including raster overlays) to load
    const tileMap = map;
    // A paced MapAnt sheet can exceed the normal minute even with no failures.
    const tileTimeout = selected && selected.paced ? 180000 : 60000;
    if (drawContours) vectorSources.push("is-contours");
    if (baseLayer === "okort") vectorSources.push("base-okort");
    await timed("tiles", async () => {
      // A GeoJSON source has no tiles until its file has arrived, so the tile
      // check alone would pass before the wrecks or lake depths are drawn.
      await waitForSourcesLoaded(tileMap, vectorSources, failedSources);
      await waitForTilesLoaded(tileMap, tileTimeout);
      for (let attempt = 1; failedTiles.size > 0 && attempt <= TILE_RETRIES; attempt++) {
        if (isOffline()) break;
        await sleep(TILE_RETRY_PAUSE_MS * attempt);
        retryTiles(tileMap, failedTiles);
        await waitForTilesLoaded(tileMap, tileTimeout);
      }
    });
    if (failedTiles.size > 0) {
      throw new Error(isOffline() ? OFFLINE_MESSAGE : missingTilesMessage(failedTiles.size));
    }
    if (failedSources.size > 0) {
      throw new Error(isOffline() ? OFFLINE_MESSAGE : "Et kortlag kunne ikke hentes, så PDF'en ville mangle det. Prøv igen.");
    }

    if (onSoekortSources && soekortOn) {
      onSoekortSources(soekortSourcesIn(map, soekortLayerIds), map.getZoom() - depthZoomOffset(pxPerMm));
    }

    // WebGL silently clamps oversized canvases; never deliver a downscaled map.
    const canvas = map.getCanvas();
    if (canvas.width !== canvasWidth || canvas.height !== canvasHeight) {
      throw new Error(
        `Kortbilledet blev ${canvas.width} x ${canvas.height} px i stedet for ${canvasWidth} x ${canvasHeight} px. ` +
          canvasLimitMessage(canvasWidth, canvasHeight, Math.min(maxSize, Math.max(canvas.width, canvas.height)))
      );
    }

    // Encode straight from the map's own canvas (preserveDrawingBuffer keeps it
    // valid) before cleanup. toBlob encodes off the main thread, unlike
    // toDataURL, which blocked the page for the whole encode.
    await timed("gpu", () => waitForGpu(canvas));
    return await timed("encode", () => encodeJpeg(canvas));
  } finally {
    // Always release the WebGL context, even if load/tile waits time out —
    // otherwise repeated failures exhaust the browser's ~16 context limit.
    map?.remove();
    document.body.removeChild(container);
  }
}

/**
 * The `src` values the print's depth layers drew on the canvas. Rendered
 * features, not the loaded tiles: those reach past the frame and hold layers
 * the style leaves out (bands over a raster base map), and a source is only
 * credited for data the print shows.
 */
function soekortSourcesIn(map: maplibregl.Map, layerIds: string[]): Set<string> {
  const found = new Set<string>();
  if (layerIds.length === 0) return found;
  for (const f of map.queryRenderedFeatures({ layers: layerIds })) {
    const src = f.properties?.src;
    if (typeof src === "string") found.add(src);
  }
  return found;
}

// Reading pixels back while the GPU still has the render queued blocks the main
// thread until it is done (seconds with software WebGL). Fence the queue and poll
// instead, so the page stays responsive and the readback that follows is quick.
const GPU_WAIT_TIMEOUT_MS = 60000;
const GPU_POLL_MS = 20;

async function waitForGpu(canvas: HTMLCanvasElement): Promise<void> {
  if (typeof canvas.getContext !== "function") return;
  const gl = canvas.getContext("webgl2") as WebGL2RenderingContext | null; // returns the map's own context
  const sync = gl?.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!gl || !sync) return;
  gl.flush();
  try {
    // Hidden tabs throttle timers to ~1 s, so polling would stretch the render.
    // Nobody sees a frozen page there, so let the readback block instead.
    if (typeof document !== "undefined" && document.hidden) return;
    const deadline = performance.now() + GPU_WAIT_TIMEOUT_MS;
    while (performance.now() < deadline) {
      const status = gl.clientWaitSync(sync, 0, 0);
      if (status !== gl.TIMEOUT_EXPIRED) return;
      if (document.hidden) return;
      await sleep(GPU_POLL_MS);
    }
  } finally {
    gl.deleteSync(sync);
  }
}

async function encodeJpeg(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await canvasToJpegBlob(canvas);
  if (!blob) throw new Error("Kortbilledet kunne ikke gemmes som JPEG. Prøv igen med lavere opløsning.");
  return new Uint8Array(await blob.arrayBuffer());
}

function canvasToJpegBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", MAP_JPEG_QUALITY));
}

function waitForMapLoad(map: maplibregl.Map): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error("Kort-rendering timeout (60s)"));
    }, 60000);

    map.once("load", () => {
      clearTimeout(timeout);
      resolve();
    });
  });
}

/** Resolves once every listed source has its data (or has failed, which is reported after). */
function waitForSourcesLoaded(map: maplibregl.Map, sourceIds: string[], failed: Set<string>): Promise<void> {
  if (sourceIds.length === 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      clearInterval(check);
      reject(new Error("Tile-loading timeout (60s)"));
    }, 60000);
    const check = setInterval(() => {
      if (sourceIds.every((id) => failed.has(id) || map.isSourceLoaded(id))) {
        clearInterval(check);
        clearTimeout(timeout);
        resolve();
      }
    }, 100);
  });
}

function waitForTilesLoaded(map: maplibregl.Map, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      clearInterval(checkInterval);
      reject(new Error(`Tile-loading timeout (${timeoutMs / 1000}s)`));
    }, timeoutMs);

    const checkInterval = setInterval(() => {
      if (map.isStyleLoaded() && map.areTilesLoaded()) {
        clearInterval(checkInterval);
        // Extra delay for final render
        setTimeout(() => {
          clearTimeout(timeout);
          resolve();
        }, 500);
      }
    }, 100);
  });
}
