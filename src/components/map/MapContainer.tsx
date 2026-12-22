"use client";

import { useOkort, useOkortOutlineRequested } from "@/lib/hooks/useOkort";
import { coverageInView, coverageShape } from "@/lib/map/okortCoverage";
import { OKORT_URL, OKORT_ATTRIBUTION, okortScreenLayers, withoutVegetationIn } from "@/lib/map/okort";

import { useCallback, useRef, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { getMaxParallelImageRequests, setMaxParallelImageRequests } from "maplibre-gl";
import { preconnect } from "react-dom";
import Map, {
  NavigationControl,
  ScaleControl,
  AttributionControl,
  Source,
  Layer,
  type MapRef,
  type ViewStateChangeEvent,
} from "react-map-gl/maplibre";
import { useMapStore } from "@/stores/mapStore";
import { useUiStore } from "@/stores/uiStore";
import { useDrawStore } from "@/stores/drawStore";
import { MAP_BOUNDS, transformRequest } from "@/lib/map/styles";
import {
  getBaseMapStyle,
  getRasterBaseLayers,
  KDS_MAP_ATTRIBUTION,
  NORDIC_MAP_ATTRIBUTION,
  NORDIC_TOPO_SOURCES,
  NATIONAL_TOPOS,
  nationalSource,
  isUdeOverlay,
  layerMinzoom,
  overlaySource,
  sourceZoomLimit,
  usesNordicTopo,
} from "@/lib/map/sources";
import { topoCountryAt } from "@/lib/geo/regions";
import { useMapRegion } from "@/lib/hooks/useMapRegion";
import { contourLayers, contourSourceUrl, ensurePmtilesProtocol } from "@/lib/map/contours";
import { vectorOverlayLayers, vectorOverlaySource } from "@/lib/map/vectorOverlays";
import { attachMapIcons } from "@/lib/map/seamarkIcons";
import { LakeChartPopup } from "./LakeChartPopup";
import { UdePopup } from "./UdePopup";
import { SoekortLayers } from "./SoekortLayers";
import { PrintFrame } from "./PrintFrame";
import { GeolocationButton } from "./GeolocationButton";
import { ImportedLayers } from "./ImportedLayers";
import { RouteLayers } from "./RouteLayers";
import { UtmGrid } from "./UtmGrid";
import { SwipeLayers } from "./SwipeLayers";
import { SwipeDivider } from "./SwipeDivider";
import { baseOpacity, underlayApplies } from "@/lib/map/photoUnderlay";
import { configureMaplibreWorker } from "@/lib/map/workerUrl";
import { dropTilesOutside, screenTileRetry } from "@/lib/map/tileRetry";

// terra-draw (~44 KB gz) is only needed once the user starts drawing or has
// persisted drawings to restore.
const DrawingTools = dynamic(
  () => import("./DrawingTools").then((mod) => mod.DrawingTools),
  { ssr: false }
);

// Static lookup — module scope so it isn't re-created per render or used as an
// effect dependency.
configureMaplibreWorker();

const RASTER_BASE_LAYERS = getRasterBaseLayers("screen");

/** Course-print purple: stands out from the topo map's colours and from the print frame. */
const OKORT_OUTLINE_COLOR = "#b4239f";

/** The part of the map not hidden by the bottom sheet on phones, as a lng/lat box. */
function visibleBox(map: MapRef | null, sheetPx: number) {
  const el = map?.getContainer?.();
  if (!map || !el) return null;
  const w = el.clientWidth, h = Math.max(1, el.clientHeight - sheetPx);
  const pts = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => map.unproject([x, y]));
  return {
    west: Math.min(...pts.map((p) => p.lng)), east: Math.max(...pts.map((p) => p.lng)),
    south: Math.min(...pts.map((p) => p.lat)), north: Math.max(...pts.map((p) => p.lat)),
  };
}

/**
 * MapLibre opens the compact attribution on load; on phones the open text
 * runs under the zoom buttons. Start it folded (the (i) button opens it).
 */
function collapseAttributionOnTouch(e: { target: import("maplibre-gl").Map }) {
  if (!window.matchMedia("(pointer: coarse)").matches) return;
  e.target.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
}

export function MapContainer() {
  // MapLibre fetches tiles/style with CORS, so the connection must be opened
  // with crossOrigin to be reused. Runs in an effect: this component is
  // ssr:false, so there is no server render to hoist the hint into anyway.
  useEffect(() => {
    preconnect("https://api.dataforsyningen.dk", { crossOrigin: "anonymous" });
  }, []);
  const mapRef = useRef<MapRef>(null);
  // The ref arrives when the map is created, before any tile asks for a seamark symbol.
  const setMapRef = useCallback((ref: MapRef | null) => {
    mapRef.current = ref;
    const map = ref?.getMap();
    if (map) attachMapIcons(map);
  }, []);
  // A failed tile is asked for again instead of staying a grey square.
  const tileRetry = useMemo(() => screenTileRetry(), []);
  useEffect(() => () => tileRetry.stop(), [tileRetry]);
  const viewState = useMapStore((s) => s.viewState);
  const setViewState = useMapStore((s) => s.setViewState);
  const style = useMapStore((s) => s.style);
  const flyToTarget = useMapStore((s) => s.flyToTarget);
  const chosenBase = useMapStore((s) => s.baseLayer);
  const { available, status: okortStatus, area: okortArea } = useOkort();
  // Out of coverage the orienteering map stays chosen (and labelled in the pickers),
  // but the topo map is shown until the centre is back inside the outline.
  const baseLayer = chosenBase === "okort" && !available ? "dtk25" : chosenBase;
  // Any sheet in view drawn from the terrain model alone: say so on the map itself, not only in the legend.
  const [dtmInView, setDtmInView] = useState(false);
  const [okortInView, setOkortInView] = useState<ReturnType<typeof coverageInView>>("all");
  const updateDtmInView = useCallback(() => {
    const b = chosenBase === "okort" ? mapRef.current?.getBounds?.() : undefined;
    const box = b && { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() };
    setDtmInView(!!box && baseLayer === "okort" && withoutVegetationIn(okortArea, box));
    setOkortInView(box && okortArea ? coverageInView(okortArea, visibleBox(mapRef.current, useUiStore.getState().sheetPx) ?? box) : "all");
  }, [chosenBase, baseLayer, okortArea]);
  useEffect(updateDtmInView, [updateDtmInView]);
  const region = useMapRegion();
  // Outside Denmark the option is gone from both pickers and the PDF would refuse
  // the orienteering map, so fall back to the topo map there (after any flight).
  useEffect(() => {
    if (!flyToTarget && region !== "dk" && chosenBase === "okort") useMapStore.getState().setBaseLayer("dtk25");
  }, [flyToTarget, region, chosenBase]);
  const outlineRequested = useOkortOutlineRequested();
  const showOutline = region === "dk" && (outlineRequested || chosenBase === "okort");
  const okortNotice = region !== "dk" || chosenBase !== "okort" ? null
    : okortStatus === "failed" ? "O-løbskortet kunne ikke hentes. Prøv igen senere."
    : okortStatus === "outside" && okortInView === "none" ? "O-løbskortet findes ikke her endnu. Zoom ud for at se dækningen."
    : okortStatus === "outside" ? "Flyt kortets midte inden for den lilla kant for at se o-løbskortet."
    : okortStatus === "available" && okortInView === "some" ? "O-løbskortet dækker endnu ikke hele udsnittet"
    : null;
  if (baseLayer === "okort") ensurePmtilesProtocol();
  // Sharper o-map on high-DPI screens. Read once (the component only renders in the browser):
  // react-map-gl cannot change a live source's tile size, so a window moved to another screen keeps it.
  const [okortLayers] = useState(() =>
    okortScreenLayers(window.devicePixelRatio, (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData));
  const overlays = useMapStore((s) => s.overlays);
  const chart = overlays.some((o) => o.id === "soekort" && o.enabled);
  const soekortVariant = useMapStore((s) => s.soekortVariant);
  const clearFlyTo = useMapStore((s) => s.clearFlyTo);
  // Below md the sheet covers the bottom of the map; padding moves the map
  // centre (and with it the print frame) into the visible part.
  const sheetPx = useUiStore((s) => s.sheetPx);
  const padding = useMemo(() => ({ top: 0, left: 0, right: 0, bottom: sheetPx }), [sheetPx]);
  const needsDrawing = useDrawStore((s) => s.activeMode !== null || s.features.length > 0);
  // The chosen national map replaces the Danish base outside Denmark.
  const nordic = usesNordicTopo(baseLayer, region);

  const lantmaterietEnabled = useMapStore((s) => s.lantmaterietEnabled);
  const nlsEnabled = useMapStore((s) => s.nlsEnabled);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/nls", { signal: controller.signal })
      .then((r) => r.json())
      .then((data) => useMapStore.setState({
        nlsEnabled: data.enabled === true, lantmaterietEnabled: data.lantmaterietEnabled === true,
      }))
      .catch(() => {}); // OpenTopoMap remains available if the probe fails.
    return () => controller.abort();
  }, []);
  const selected = nordic ? nationalSource(topoCountryAt(viewState.longitude, viewState.latitude), baseLayer, nlsEnabled, lantmaterietEnabled) : undefined;
  // Reserve browser connections for place searches. A queue at the proxy
  // alone leaves every HTTP/1.1 socket occupied by waiting raster requests.
  const paced = selected?.paced;
  useEffect(() => {
    if (!paced) return;
    const previous = getMaxParallelImageRequests();
    setMaxParallelImageRequests(Math.min(previous, 3));
    return () => setMaxParallelImageRequests(previous);
  }, [paced]);
  const mapStyle = getBaseMapStyle(baseLayer, style, nordic);
  const rasterBase = RASTER_BASE_LAYERS[baseLayer === "mapant" ? "dtk25" : baseLayer];
  // What the always-mounted base-raster source is created with. It is hidden
  // while the base map is not a raster, so these tiles are not requested then.
  const mountedRaster = rasterBase ?? RASTER_BASE_LAYERS.dtk25;
  // Orthophoto under a semi-transparent base map (e.g. the o-map at 60 %).
  const photoUnderlay = useMapStore((s) => s.photoUnderlay);
  const underlayOn = photoUnderlay !== null && underlayApplies(baseLayer, region);
  const baseRasterOpacity = baseOpacity(photoUnderlay, baseLayer, region);

  const onMove = useCallback(
    (evt: ViewStateChangeEvent) => {
      setViewState({
        longitude: evt.viewState.longitude,
        latitude: evt.viewState.latitude,
        zoom: evt.viewState.zoom,
        bearing: evt.viewState.bearing ?? 0,
        pitch: evt.viewState.pitch ?? 0,
      });
    },
    [setViewState]
  );

  // Imperatively update raster tiles when base layer changes
  // (react-map-gl doesn't reliably diff the tiles prop on raster sources)
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map || !rasterBase) return;
    const source = map.getSource("base-raster");
    if (source && "setTiles" in source) {
      const raster = source as import("maplibre-gl").RasterTileSource;
      // The source is created once, so its zoom limit must follow the layer too
      // (OSM stops at 19, ortofoto goes to 20); setTiles reloads with it.
      raster.maxzoom = rasterBase.maxzoom ?? 22;
      // Likewise the bounds (the Danish layers stop at Denmark, OSM does not).
      // setTiles reloads from these options but keeps old tileBounds when the
      // new options have none, so clear them first.
      raster._options.bounds = rasterBase.bounds;
      raster.tileBounds = undefined as unknown as typeof raster.tileBounds;
      // The reload asks again for every tile held, also old OSM tiles outside
      // the new bounds (the tile route answers those with 404): drop them.
      if (rasterBase.bounds) dropTilesOutside(map, "base-raster", rasterBase.bounds);
      raster.setTiles(rasterBase.tiles);
    }
  }, [rasterBase]);

  // The attribution control is recreated per region (keyed below), and a new
  // compact control opens expanded: fold it again on touch, as on load.
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (map) collapseAttributionOnTouch({ target: map });
  }, [region]);

  useEffect(() => {
    if (flyToTarget && mapRef.current) {
      mapRef.current.flyTo({
        center: [flyToTarget.lng, flyToTarget.lat],
        zoom: flyToTarget.zoom,
        ...(flyToTarget.padding ? { padding: flyToTarget.padding } : {}),
        duration: 1500,
      }, { flyToTarget });
    }
  }, [flyToTarget]);

  // A replacement flight can end the previous one after the new target was set.
  const onMoveEnd = useCallback((event: ViewStateChangeEvent) => {
    if ("flyToTarget" in event && event.flyToTarget === useMapStore.getState().flyToTarget) clearFlyTo();
    updateDtmInView();
  }, [clearFlyTo, updateDtmInView]);
  // The coverage can arrive before the map exists, so look again once it has loaded.
  const onLoad = useCallback((event: { target: import("maplibre-gl").Map }) => {
    collapseAttributionOnTouch(event);
    // A flight asked for before the map existed (e.g. ?rute= resolving first) was never flown.
    const pending = useMapStore.getState().flyToTarget;
    if (pending) {
      event.target.jumpTo({ center: [pending.lng, pending.lat], zoom: pending.zoom, ...(pending.padding ? { padding: pending.padding } : {}) });
      clearFlyTo();
    }
    updateDtmInView();
  }, [updateDtmInView, clearFlyTo]);

  return (
    <Map
      ref={setMapRef}
      {...viewState}
      padding={padding}
      onMove={onMove}
      onMoveEnd={onMoveEnd}
      onLoad={onLoad}
      onError={tileRetry.onError}
      onSourceData={tileRetry.onSourceData}
      mapStyle={mapStyle}
      transformRequest={transformRequest}
      maxBounds={[...MAP_BOUNDS[0], ...MAP_BOUNDS[1]]}
      attributionControl={false}
      canvasContextAttributes={{ preserveDrawingBuffer: true }}
      style={{ width: "100%", height: "100%" }}
    >
      {/* Keep national sources under all overlays when switching countries. */}
      {[...NORDIC_TOPO_SOURCES, ...NATIONAL_TOPOS].map(({ id, cfg }) => (
        <Source
          key={id}
          id={id}
          type="raster"
          tiles={cfg.tiles}
          tileSize={cfg.tileSize}
          {...sourceZoomLimit(cfg)}
          {...(cfg.bounds ? { bounds: cfg.bounds } : {})}
          attribution={cfg.attribution}
        >
          <Layer
            id={`${id}-layer`}
            type="raster"
            layout={{ visibility: nordic && (selected ? selected.id === id : NORDIC_TOPO_SOURCES.some((s) => s.id === id)) ? "visible" : "none" }}
          />
        </Source>
      ))}

      {/* Orthophoto under the base map; always mounted so it stays under it. */}
      <Source
        id="photo-underlay"
        type="raster"
        tiles={RASTER_BASE_LAYERS.ortofoto.tiles}
        tileSize={RASTER_BASE_LAYERS.ortofoto.tileSize}
        {...sourceZoomLimit(RASTER_BASE_LAYERS.ortofoto)}
        {...(RASTER_BASE_LAYERS.ortofoto.bounds ? { bounds: RASTER_BASE_LAYERS.ortofoto.bounds } : {})}
        attribution={RASTER_BASE_LAYERS.ortofoto.attribution}
      >
        <Layer id="photo-underlay-layer" type="raster" layout={{ visibility: underlayOn ? "visible" : "none" }} />
      </Source>

      {/* Raster base layer (ortofoto, dtk25, osm, historiske kort) */}
      {/* Hidden, not unmounted, outside Denmark and under a vector or no base
          map: mounted later it would be added on top of the raster overlays,
          which are always mounted, and cover them. Tiles follow via setTiles. */}
      <Source
        id="base-raster"
        type="raster"
        tiles={mountedRaster.tiles}
        tileSize={mountedRaster.tileSize}
        {...sourceZoomLimit(mountedRaster)}
        {...(mountedRaster.bounds ? { bounds: mountedRaster.bounds } : {})}
        attribution={mountedRaster.attribution}
      >
        <Layer
          id="base-raster-layer"
          type="raster"
          layout={{ visibility: rasterBase && !nordic ? "visible" : "none" }}
          paint={{ "raster-opacity": baseRasterOpacity }}
        />
      </Source>

      {/* Left map of the then/now swipe, over the base map and under every overlay. */}
      <SwipeLayers region={region} />

      {baseLayer === "okort" && !nordic && (
        // The later (deeper) layer lands above the earlier one: both go just below base-raster-layer.
        okortLayers.map(({ tileSize, minzoom, maxzoom }, i) => {
          const id = i ? `okort-${tileSize}` : "okort";
          return (
            <Source key={id} id={id} type="raster" url={OKORT_URL} tileSize={tileSize} attribution={OKORT_ATTRIBUTION}>
              <Layer id={`${id}-layer`} type="raster" beforeId="base-raster-layer" paint={{ "raster-opacity": baseRasterOpacity }} {...(minzoom !== undefined ? { minzoom } : {})} {...(maxzoom !== undefined ? { maxzoom } : {})} />
            </Source>
          );
        })
      )}

      {/* Overlays (generic loop). Raster overlays are always mounted and only
          hidden when off (hidden layers request no tiles): MapLibre puts a
          newly added layer on top, so mounting on toggle would draw e.g. the
          grey seabed relief over the depth colours, or the depths over the
          wrecks. Mounted once, they keep the store's order. */}
      {overlays.map((overlay) => {
        const cfg = overlaySource(overlay.id, region, chart);
        const vector = cfg.vector;
        if (!overlay.enabled && (vector || cfg.contourInterval || cfg.soekort)) return null;
        if (cfg.soekort) return <SoekortLayers key={overlay.id} opacity={overlay.opacity} variant={soekortVariant} />;
        if (vector) {
          const sourceId = vector === "soemaerker" ? "marks-vector-overlay" : `${overlay.id}-overlay`;
          return (
            <Source
              key={sourceId}
              id={sourceId}
              {...vectorOverlaySource(vector)}
              attribution={cfg.attribution}
            >
              {vectorOverlayLayers(vector, sourceId, overlay.opacity).map((layer) => (
                <Layer key={layer.id} {...layer} />
              ))}
            </Source>
          );
        }
        const interval = cfg.contourInterval;
        if (interval) {
          ensurePmtilesProtocol();
          const sourceId = `${overlay.id}-overlay`;
          return (
            <Source
              key={overlay.id}
              id={sourceId}
              type="vector"
              url={contourSourceUrl()}
              attribution={cfg.attribution}
            >
              {contourLayers(sourceId, interval, overlay.opacity).map((layer) => (
                <Layer key={layer.id} {...layer} />
              ))}
            </Source>
          );
        }
        return (
        <Source
          key={overlay.id}
          id={`${overlay.id}-overlay`}
          type="raster"
          tiles={cfg.tiles}
          tileSize={cfg.tileSize}
          {...sourceZoomLimit(cfg)}
          {...(cfg.bounds ? { bounds: cfg.bounds } : {})}
          attribution={cfg.attribution}
        >
          <Layer
            id={`${overlay.id}-overlay-layer`}
            type="raster"
            {...layerMinzoom(cfg)}
            layout={{ visibility: overlay.enabled ? "visible" : "none" }}
            paint={{ "raster-opacity": overlay.opacity, ...cfg.paint }}
          />
        </Source>
        );
      })}

      <RouteLayers interactive={!needsDrawing} />
      <ImportedLayers />
      {overlays.some((o) => o.id === "indsoekort" && o.enabled) && !needsDrawing && <LakeChartPopup />}
      {overlays.some((o) => isUdeOverlay(o.id) && o.enabled) && !needsDrawing && <UdePopup />}
      {needsDrawing && <DrawingTools />}
      <UtmGrid />
      <PrintFrame />
      {/* Coverage of the orienteering map: an outline on screen only; the PDF renderer builds its own map without it. */}
      {okortArea && region === "dk" && (
        <Source id="okort-coverage" type="geojson" data={coverageShape(okortArea)}>
          <Layer
            id="okort-coverage-fill"
            type="fill"
            filter={["==", ["get", "part"], "fill"]}
            // No tint over the orienteering map itself: its colours carry meaning.
            layout={{ visibility: showOutline && baseLayer !== "okort" ? "visible" : "none" }}
            paint={{ "fill-color": OKORT_OUTLINE_COLOR, "fill-opacity": 0.08, "fill-antialias": false }}
          />
          <Layer
            id="okort-coverage-line"
            type="line"
            filter={["==", ["get", "part"], "outline"]}
            layout={{ visibility: showOutline ? "visible" : "none", "line-cap": "round", "line-join": "round" }}
            paint={{ "line-color": OKORT_OUTLINE_COLOR, "line-width": ["interpolate", ["linear"], ["zoom"], 6, 1.25, 14, 2.5], "line-opacity": 0.9 }}
          />
        </Source>
      )}
      {(dtmInView || okortNotice) && (
        <div className="pointer-events-none absolute left-3 top-[4.25rem] z-10 flex max-w-[14rem] flex-col items-start gap-1 md:top-16 md:max-w-[calc(100%-1.5rem)]">
          {okortNotice && (
            <p role="status" className="rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground shadow-sm md:text-sm">
              {okortNotice}
            </p>
          )}
          {dtmInView && (
            <p role="status" className="rounded-md border border-amber-700/60 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 shadow-sm md:whitespace-nowrap md:text-sm">
              Uden vegetation i dele af kortet
            </p>
          )}
        </div>
      )}

      <SwipeDivider region={region} />

      <NavigationControl position="bottom-right" />
      <ScaleControl position="bottom-right" unit="metric" />
      {/* Keyed: react-map-gl reads customAttribution only when it creates the control. */}
      <AttributionControl
        key={region}
        position="bottom-left"
        compact
        customAttribution={region === "nordic" ? NORDIC_MAP_ATTRIBUTION : KDS_MAP_ATTRIBUTION}
      />
      <GeolocationButton mapRef={mapRef} />
    </Map>
  );
}
