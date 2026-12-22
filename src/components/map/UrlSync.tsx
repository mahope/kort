"use client";

import { useEffect, useRef } from "react";
import { getBrand } from "@/config/brand";
import { isMoving } from "@/lib/url/moveUrl";
import { useMapStore } from "@/stores/mapStore";
import { usePrintStore } from "@/stores/printStore";
import { useRuterStore } from "@/stores/ruterStore";
import { useUiStore } from "@/stores/uiStore";
import { flyToRoute } from "@/lib/ruter/actions";
import { serializeState, deserializeState } from "@/lib/url/urlState";

export function UrlSync() {
  const initialized = useRef(false);

  // Parse URL on mount
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    const search = window.location.search;
    if (!search) return;

    // /?ruter=1 (from /ruter) opens the Ruter section.
    if (new URLSearchParams(search).get("ruter") === "1") useUiStore.getState().setFocusSection("ruter");
    const state = deserializeState(search);
    const mapStore = useMapStore.getState();
    const printStore = usePrintStore.getState();

    if (state.lng !== undefined && state.lat !== undefined && state.zoom !== undefined) {
      mapStore.setViewState({
        ...mapStore.viewState,
        longitude: state.lng,
        latitude: state.lat,
        zoom: state.zoom,
        bearing: state.bearing ?? mapStore.viewState.bearing,
      });
    }

    if (state.baseLayer) mapStore.setBaseLayer(state.baseLayer);
    if (state.style) mapStore.setStyle(state.style);
    if (state.scale) printStore.setScale(state.scale);
    if (state.paperFormat) printStore.setPaperFormat(state.paperFormat);
    if (state.orientation) printStore.setOrientation(state.orientation);
    if (state.dpi) printStore.setDpi(state.dpi);

    if (state.overlays) {
      for (const o of state.overlays) {
        mapStore.setOverlayEnabled(o.id, true);
        if (o.opacity !== undefined) mapStore.setOverlayOpacity(o.id, o.opacity);
      }
    }
    if (state.soekortVariant) mapStore.setSoekortVariant(state.soekortVariant);
    if (state.photoUnderlay !== undefined) mapStore.setPhotoUnderlay(state.photoUnderlay);
    if (state.swipe) mapStore.setSwipe({ left: state.swipe.left, position: state.swipe.position });
    if (state.showUtmGrid) mapStore.setShowUtmGrid(true);
    if (state.gridSystem) mapStore.setGridSystem(state.gridSystem);
    if (state.gridSpacing) mapStore.setGridSpacing(state.gridSpacing);
    if (state.showGridLabels === false) mapStore.setShowGridLabels(false);
    if (state.gridLabelFormat) mapStore.setGridLabelFormat(state.gridLabelFormat);
    if (state.utmZoneMode) mapStore.setUtmZoneMode(state.utmZoneMode);
    if (state.multiPage) printStore.setMultiPage(true);
    if (state.gridCols) printStore.setGridCols(state.gridCols);
    if (state.gridRows) printStore.setGridRows(state.gridRows);
    if (state.route) {
      // Open the Ruter section with the route; fly to it only when the link has no view of its own.
      useUiStore.getState().setFocusSection("ruter");
      const hasView = state.lng !== undefined;
      void useRuterStore.getState().select(state.route).then((route) => {
        if (route && !hasView) flyToRoute(route.bbox);
      });
    }

    // Rewrite the address bar now so invalid params don't linger until the next store change
    updateUrl();
  }, []);

  // Sync stores to URL (debounced)
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;

    const unsubs = [
      useMapStore.subscribe(() => {
        clearTimeout(timeout);
        timeout = setTimeout(updateUrl, 500);
      }),
      usePrintStore.subscribe(() => {
        clearTimeout(timeout);
        timeout = setTimeout(updateUrl, 500);
      }),
      useRuterStore.subscribe((s, prev) => {
        if (s.selectedKey === prev.selectedKey) return;
        clearTimeout(timeout);
        timeout = setTimeout(updateUrl, 500);
      }),
    ];

    return () => {
      clearTimeout(timeout);
      unsubs.forEach((unsub) => unsub());
    };
  }, []);

  return null;
}

function updateUrl() {
  const mapState = useMapStore.getState();
  const printState = usePrintStore.getState();

  const qs = serializeState({
    lng: mapState.viewState.longitude,
    lat: mapState.viewState.latitude,
    zoom: mapState.viewState.zoom,
    bearing: mapState.viewState.bearing,
    baseLayer: mapState.baseLayer,
    style: mapState.style,
    scale: printState.scale,
    paperFormat: printState.paperFormat,
    orientation: printState.orientation,
    dpi: printState.dpi,
    overlays: mapState.overlays
      .filter((o) => o.enabled)
      .map((o) => ({ id: o.id, opacity: o.opacity })),
    soekortVariant: mapState.soekortVariant,
    photoUnderlay: mapState.photoUnderlay ?? undefined,
    swipe: mapState.swipe ? { ...mapState.swipe, right: mapState.baseLayer } : undefined,
    showUtmGrid: mapState.showUtmGrid,
    gridSystem: mapState.gridSystem,
    gridSpacing: mapState.gridSpacing,
    showGridLabels: mapState.showGridLabels,
    gridLabelFormat: mapState.gridLabelFormat,
    utmZoneMode: mapState.utmZoneMode,
    multiPage: printState.multiPage,
    gridCols: printState.gridCols,
    gridRows: printState.gridRows,
    route: useRuterStore.getState().selectedKey ?? undefined,
  });

  const moving = isMoving(getBrand(), window.location);
  const newUrl = `${window.location.pathname}?${qs}${moving ? window.location.hash : ""}`;
  window.history.replaceState(null, "", newUrl);
  if (moving) window.dispatchEvent(new Event("kort:url"));
}
