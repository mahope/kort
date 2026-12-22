import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { GridSystem } from "@/lib/geo/coordinates";
import type { MapViewState, MapStyle, BaseLayer, OverlayId, OverlayState } from "@/types/map";
import { DENMARK_CENTER, DEFAULT_ZOOM, DEFAULT_STYLE, availableBaseLayer } from "@/lib/map/styles";
import type { GridSpacing, GridLabelFormat, UtmZoneMode } from "@/lib/geo/utmGrid";
import { DEFAULT_SOEKORT_VARIANT, type SoekortVariant } from "@/lib/map/soekortStyle";
import { UDE_KIND_IDS } from "@/lib/ude/kinds";
import { clampPosition, DEFAULT_SWIPE, type SwipeLeftLayer, type SwipeState } from "@/lib/map/swipe";

/** Map padding to land on, so a fly started while the sheet moves ends without a jump. */
interface FlyPadding {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const DEFAULT_OVERLAYS: OverlayState[] = [
  { id: "contours", enabled: false, opacity: 1 },
  { id: "contours25", enabled: false, opacity: 1 },
  { id: "kurver5", enabled: false, opacity: 1 },
  { id: "kurver10", enabled: false, opacity: 1 },
  { id: "hillshade", enabled: false, opacity: 0.5 },
  { id: "stednavne", enabled: false, opacity: 1 },
  { id: "matrikel", enabled: false, opacity: 1 },
  // Later overlays draw on top. The grey seabed relief goes first, so it only
  // shades the water through the depth colours and never greys them over.
  { id: "havbund", enabled: false, opacity: 0.5 },
  // The finer Danish model covers EMODnet.
  { id: "havdybder", enabled: false, opacity: 0.6 },
  { id: "dybdemodel", enabled: false, opacity: 0.75 },
  { id: "kurverNorge", enabled: false, opacity: 1 },
  // Vector points and lines on top of every raster layer. Our own søkort
  // replaces dybdemodel, havdybder and soedybder (hidden in the menu); on the
  // skærmkort its bands and lines go into the base map, under the land.
  { id: "soekort", enabled: false, opacity: 1 },
  { id: "soemaerker", enabled: false, opacity: 0.85 },
  { id: "soedybder", enabled: false, opacity: 1 },
  { id: "indsoekort", enabled: false, opacity: 1 },
  { id: "vrag", enabled: false, opacity: 1 },
  // Friluftsliv (one group in the menu): areas first, then facilities, shelters on top.
  ...UDE_KIND_IDS.map((id) => ({ id, enabled: false, opacity: 1 })),
];

interface MapStore {
  nlsEnabled: boolean;
  lantmaterietEnabled: boolean;
  viewState: MapViewState;
  style: MapStyle;
  baseLayer: BaseLayer;
  overlays: OverlayState[];
  soekortVariant: SoekortVariant;
  setSoekortVariant: (variant: SoekortVariant) => void;
  /** Orthophoto under the base map: the base map's opacity (0-1), or null when off (see photoUnderlay.ts). */
  photoUnderlay: number | null;
  setPhotoUnderlay: (opacity: number | null) => void;
  /** Then/now swipe: the left map and the divider; null when off. The right map is `baseLayer`. */
  swipe: SwipeState | null;
  setSwipe: (swipe: SwipeState | null) => void;
  setSwipeLeft: (left: SwipeLeftLayer) => void;
  setSwipePosition: (position: number) => void;
  showUtmGrid: boolean;
  gridSystem: GridSystem;
  setGridSystem: (system: GridSystem) => void;
  gridSpacing: GridSpacing;
  showGridLabels: boolean;
  gridLabelFormat: GridLabelFormat;
  utmZoneMode: UtmZoneMode;
  flyToTarget: { lng: number; lat: number; zoom: number; padding?: FlyPadding } | null;
  setViewState: (viewState: MapViewState) => void;
  setStyle: (style: MapStyle) => void;
  setBaseLayer: (baseLayer: BaseLayer) => void;
  toggleOverlay: (id: OverlayId) => void;
  setOverlayEnabled: (id: OverlayId, enabled: boolean) => void;
  setOverlayOpacity: (id: OverlayId, opacity: number) => void;
  toggleUtmGrid: () => void;
  setShowUtmGrid: (show: boolean) => void;
  setGridSpacing: (spacing: GridSpacing) => void;
  setShowGridLabels: (show: boolean) => void;
  setGridLabelFormat: (format: GridLabelFormat) => void;
  setUtmZoneMode: (mode: UtmZoneMode) => void;
  flyTo: (lng: number, lat: number, zoom?: number, padding?: FlyPadding) => void;
  clearFlyTo: () => void;
}

export const useMapStore = create<MapStore>()(persist((set) => ({
  viewState: {
    longitude: DENMARK_CENTER[0],
    latitude: DENMARK_CENTER[1],
    zoom: DEFAULT_ZOOM,
    bearing: 0,
    pitch: 0,
  },
  style: DEFAULT_STYLE,
  nlsEnabled: false,
  lantmaterietEnabled: false,
  baseLayer: "dtk25",
  overlays: DEFAULT_OVERLAYS,
  soekortVariant: DEFAULT_SOEKORT_VARIANT,
  setSoekortVariant: (soekortVariant) => set({ soekortVariant }),
  photoUnderlay: null,
  setPhotoUnderlay: (opacity) => set({ photoUnderlay: opacity === null ? null : Math.min(1, Math.max(0, opacity)) }),
  swipe: null,
  setSwipe: (swipe) => set({ swipe: swipe && { ...swipe, position: clampPosition(swipe.position) } }),
  setSwipeLeft: (left) => set((s) => ({ swipe: { ...(s.swipe ?? DEFAULT_SWIPE), left } })),
  setSwipePosition: (position) => set((s) => (s.swipe ? { swipe: { ...s.swipe, position: clampPosition(position) } } : {})),
  showUtmGrid: false,
  gridSystem: "utm",
  setGridSystem: (gridSystem) => set({ gridSystem }),
  gridSpacing: "auto",
  showGridLabels: true,
  gridLabelFormat: "short",
  utmZoneMode: "dk",
  flyToTarget: null,
  setViewState: (viewState) => set({ viewState }),
  setStyle: (style) => set({ style }),
  // Saved bookmarks and history may still hold "skaermkort" (see availableBaseLayer).
  setBaseLayer: (baseLayer) => set({ baseLayer: availableBaseLayer(baseLayer) }),
  toggleOverlay: (id) =>
    set((s) => ({
      overlays: s.overlays.map((o) =>
        o.id === id ? { ...o, enabled: !o.enabled } : o
      ),
    })),
  setOverlayEnabled: (id, enabled) =>
    set((s) => ({
      overlays: s.overlays.map((o) =>
        o.id === id ? { ...o, enabled } : o
      ),
    })),
  setOverlayOpacity: (id, opacity) =>
    set((s) => ({
      overlays: s.overlays.map((o) =>
        o.id === id ? { ...o, opacity } : o
      ),
    })),
  toggleUtmGrid: () => set((s) => ({ showUtmGrid: !s.showUtmGrid })),
  setShowUtmGrid: (showUtmGrid) => set({ showUtmGrid }),
  setGridSpacing: (gridSpacing) => set({ gridSpacing }),
  setShowGridLabels: (showGridLabels) => set({ showGridLabels }),
  setGridLabelFormat: (gridLabelFormat) => set({ gridLabelFormat }),
  setUtmZoneMode: (utmZoneMode) => set({ utmZoneMode }),
  flyTo: (lng, lat, zoom = 14, padding) => set({ flyToTarget: { lng, lat, zoom, padding } }),
  clearFlyTo: () => set({ flyToTarget: null }),
}), { name: "kort-grid", partialize: (s) => ({ gridSystem: s.gridSystem }) }));
