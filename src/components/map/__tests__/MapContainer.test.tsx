import { afterEach, describe, expect, it, vi } from "vitest";
import { act, useEffect, useImperativeHandle, type Ref, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { useMapStore } from "@/stores/mapStore";
import { KDS_MAP_ATTRIBUTION, NORDIC_MAP_ATTRIBUTION } from "@/lib/map/sources";
import { MapContainer } from "../MapContainer";
import { requestOkortOutline } from "@/lib/hooks/useOkort";
import { DENMARK_TILE_BOUNDS } from "@/lib/tiles/routeLayers";
import { utmToLatlng } from "@/lib/geo/utm";

const flight = vi.hoisted(() => ({
  flyTo: vi.fn(),
  end: undefined as ((data: unknown) => void) | undefined,
  /** The view the mocked map reports; none means it has no getBounds. */
  bounds: null as null | { west: number; south: number; east: number; north: number },
}));
vi.mock("@/lib/map/okort", async (orig) => ({
  ...await orig<typeof import("@/lib/map/okort")>(),
  pilotCoverage: async () => ({
    minLon: 9.5, maxLon: 9.9, minLat: 56.1, maxLat: 56.85, cells: new Set(["551,6295"]),
  }),
}));

vi.mock("maplibre-gl", () => ({ default: {}, setWorkerUrl: () => {} }));
vi.mock("react-map-gl/maplibre", () => ({
  default: function Map({ children, ref, onMoveEnd }: {
    children: ReactNode; ref: Ref<unknown>; onMoveEnd?: typeof flight.end;
  }) {
    useImperativeHandle(ref, () => ({
      getMap: () => null,
      flyTo: flight.flyTo,
      getBounds: flight.bounds && (() => {
        const b = flight.bounds!;
        return { getWest: () => b.west, getSouth: () => b.south, getEast: () => b.east, getNorth: () => b.north };
      }),
    }), []);
    useEffect(() => { flight.end = onMoveEnd; }, [onMoveEnd]);
    return <div>{children}</div>;
  },
  Source: ({ id, bounds, children }: { id: string; bounds?: number[]; children: ReactNode }) => (
    <div data-source={id} data-bounds={bounds?.join(",")}>{children}</div>
  ),
  Layer: ({ id, layout, paint }: { id: string; layout?: { visibility?: string }; paint?: Record<string, unknown> }) => (
    <div data-layer={id} data-visibility={layout?.visibility} data-opacity={paint?.["raster-opacity"] as number | undefined} />
  ),
  useMap: () => ({ current: undefined }),
  NavigationControl: () => null,
  ScaleControl: () => null,
  // Like react-map-gl: the options are read once, when the control is created.
  AttributionControl: function AttributionControl({ customAttribution }: { customAttribution?: string }) {
    useEffect(() => { attributionsAtCreation.push(customAttribution); }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
  },
}));
const attributionsAtCreation = vi.hoisted(() => [] as (string | undefined)[]);
vi.mock("../PrintFrame", () => ({ PrintFrame: () => null }));
vi.mock("../GeolocationButton", () => ({ GeolocationButton: () => null }));
vi.mock("../ImportedLayers", () => ({ ImportedLayers: () => null }));
vi.mock("../RouteLayers", () => ({ RouteLayers: () => null }));
vi.mock("../UtmGrid", () => ({ UtmGrid: () => null }));
vi.mock("@/lib/map/contours", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/map/contours")>(),
  ensurePmtilesProtocol: () => {},
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  useMapStore.setState(useMapStore.getInitialState());
  flight.bounds = null;
});

it("hides and restores the raster layer while keeping the selected contours", () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const { setBaseLayer, setOverlayEnabled } = useMapStore.getState();
  const rasterLayer = '[data-source="base-raster"] [data-layer="base-raster-layer"]';
  const rasterVisibility = () => container.querySelector(rasterLayer)?.getAttribute("data-visibility");
  const contours = '[data-source="kurver5-overlay"]';

  try {
    setBaseLayer("dtk25");
    setOverlayEnabled("kurver5", true);
    act(() => root.render(<MapContainer />));
    expect(rasterVisibility()).toBe("visible");
    expect(container.querySelector(contours)).not.toBeNull();

    act(() => setBaseLayer("none"));
    expect(rasterVisibility()).toBe("none");
    expect(container.querySelector(contours)).not.toBeNull();

    act(() => setBaseLayer("dtk25"));
    expect(rasterVisibility()).toBe("visible");
    expect(container.querySelector(contours)).not.toBeNull();
  } finally {
    act(() => root.unmount());
  }
});

it("keeps the raster base map under the depths when it is chosen after them", () => {
  // MapLibre adds a new layer on top: a base-raster mounted on choosing DTK25
  // after "no base map" covered the always-mounted depth layer.
  const container = document.createElement("div");
  const root = createRoot(container);
  const { setBaseLayer, setOverlayEnabled } = useMapStore.getState();
  const ids = () => [...container.querySelectorAll("[data-layer]")].map((l) => l.getAttribute("data-layer"));
  try {
    setBaseLayer("none");
    act(() => root.render(<MapContainer />));
    const before = ids();
    act(() => setBaseLayer("dtk25"));
    act(() => setOverlayEnabled("dybdemodel", true));
    expect(ids()).toEqual(before);
    expect(ids().indexOf("base-raster-layer")).toBeLessThan(ids().indexOf("dybdemodel-overlay-layer"));
  } finally {
    act(() => root.unmount());
  }
});

it("keeps every raster overlay mounted in the store's order, hidden while off", () => {
  // MapLibre adds a new layer on top, so mounting on toggle drew the grey
  // seabed relief over depth colours switched on earlier.
  const container = document.createElement("div");
  const root = createRoot(container);
  const ids = () => [...container.querySelectorAll("[data-layer$='-overlay-layer']")].map((l) => l.getAttribute("data-layer"));
  const visibility = (id: string) => container.querySelector(`[data-layer="${id}"]`)?.getAttribute("data-visibility");
  try {
    act(() => useMapStore.getState().setOverlayEnabled("dybdemodel", true));
    act(() => root.render(<MapContainer />));
    const before = ids();
    expect(before.indexOf("havbund-overlay-layer")).toBeGreaterThan(-1);
    expect(before.indexOf("havbund-overlay-layer")).toBeLessThan(before.indexOf("dybdemodel-overlay-layer"));
    expect(visibility("havbund-overlay-layer")).toBe("none");
    expect(visibility("dybdemodel-overlay-layer")).toBe("visible");

    act(() => useMapStore.getState().setOverlayEnabled("havbund", true));
    expect(visibility("havbund-overlay-layer")).toBe("visible");
    expect(ids()).toEqual(before);
  } finally {
    act(() => root.unmount());
  }
});

it("limits the Danish raster base map to the tile route's bounds", () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    useMapStore.getState().setBaseLayer("dtk25");
    act(() => root.render(<MapContainer />));
    const source = container.querySelector('[data-source="base-raster"]');
    expect(source?.getAttribute("data-bounds")).toBe(DENMARK_TILE_BOUNDS.join(","));
  } finally {
    act(() => root.unmount());
  }
});

it("recreates the attribution control when the map moves to another region", () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  attributionsAtCreation.length = 0;
  try {
    act(() => useMapStore.setState({ viewState: { ...useMapStore.getState().viewState, longitude: 10.5, latitude: 56 } }));
    act(() => root.render(<MapContainer />));
    expect(attributionsAtCreation).toEqual([KDS_MAP_ATTRIBUTION]);

    // Oslo
    act(() => useMapStore.setState({ viewState: { ...useMapStore.getState().viewState, longitude: 10.75, latitude: 59.91 } }));
    expect(attributionsAtCreation).toEqual([KDS_MAP_ATTRIBUTION, NORDIC_MAP_ATTRIBUTION]);
  } finally {
    act(() => root.unmount());
  }
});

it("draws the coverage outline only while asked for or while the orienteering map is chosen", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const line = () => container.querySelector('[data-layer="okort-coverage-line"]')?.getAttribute("data-visibility");
  try {
    await act(async () => root.render(<MapContainer />));
    expect(line()).toBe("none");
    act(() => requestOkortOutline("test", true));
    expect(line()).toBe("visible");
    act(() => requestOkortOutline("test", false));
    expect(line()).toBe("none");
    act(() => useMapStore.getState().setBaseLayer("okort"));
    expect(line()).toBe("visible");
  } finally {
    act(() => root.unmount());
  }
});

it("keeps the pilot chosen out of coverage, shows the topo map and the outline there, and the pilot again inside", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const { flyTo, setBaseLayer, setViewState, viewState } = useMapStore.getState();
  try {
    setViewState({ ...viewState, longitude: 10.5, latitude: 56 });
    await act(async () => root.render(<MapContainer />));
    act(() => {
      flyTo(9.85, 56.8, 15);
      setBaseLayer("okort");
    });
    const first = flight.flyTo.mock.lastCall![1];
    act(() => setViewState({ ...viewState, longitude: 10, latitude: 56.5 }));
    expect(useMapStore.getState().baseLayer).toBe("okort");
    act(() => {
      setViewState({ ...viewState, longitude: 9.85, latitude: 56.8 });
      flight.end!(first);
    });
    expect(container.querySelector('[data-source="okort"]')).not.toBeNull();
    act(() => flyTo(10.5, 56, 14));
    act(() => {
      flight.end!(first);
      setViewState({ ...viewState, longitude: 10.5, latitude: 56 });
    });
    expect(useMapStore.getState().baseLayer).toBe("okort");
    act(() => flight.end!(flight.flyTo.mock.lastCall![1]));
    // Out of coverage: still chosen, the topo map shows, and the outline points the way back.
    expect(useMapStore.getState().baseLayer).toBe("okort");
    expect(container.querySelector('[data-source="okort"]')).toBeNull();
    expect(container.querySelector('[data-layer="base-raster-layer"]')!.getAttribute("data-visibility")).toBe("visible");
    expect(container.querySelector('[data-layer="okort-coverage-line"]')!.getAttribute("data-visibility")).toBe("visible");
    act(() => setViewState({ ...viewState, longitude: 9.85, latitude: 56.8 }));
    expect(container.querySelector('[data-source="okort"]')).not.toBeNull();
  } finally {
    act(() => root.unmount());
  }
});

it("falls back to the topo map when the orienteering map is chosen and the map moves out of Denmark", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const { setBaseLayer, setViewState, viewState } = useMapStore.getState();
  try {
    setViewState({ ...viewState, longitude: 9.85, latitude: 56.8 });
    await act(async () => root.render(<MapContainer />));
    act(() => setBaseLayer("okort"));
    // Out of coverage in Denmark it stays chosen.
    act(() => setViewState({ ...viewState, longitude: 12.57, latitude: 55.68 }));
    expect(useMapStore.getState().baseLayer).toBe("okort");
    // Oslo: the pickers no longer offer it and the PDF renderer would refuse it.
    act(() => setViewState({ ...viewState, longitude: 10.75, latitude: 59.91 }));
    expect(useMapStore.getState().baseLayer).toBe("dtk25");
  } finally {
    act(() => root.unmount());
  }
});

it("asks for the map centre inside the outline while the centre is out of coverage", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const { setBaseLayer, setViewState, viewState } = useMapStore.getState();
  try {
    setViewState({ ...viewState, longitude: 12.57, latitude: 55.68 });
    await act(async () => root.render(<MapContainer />));
    act(() => setBaseLayer("okort"));
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      "Flyt kortets midte inden for den lilla kant for at se o-løbskortet.",
    );
  } finally {
    act(() => root.unmount());
  }
});

it("words the banner after how much of the view the orienteering map covers", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const { setBaseLayer, setViewState, viewState } = useMapStore.getState();
  const cell = utmToLatlng(551_500, 6_295_500, 32);
  const show = (lng: number, lat: number, half: number) => {
    flight.bounds = { west: lng - half, south: lat - half, east: lng + half, north: lat + half };
    act(() => {
      setViewState({ ...viewState, longitude: lng, latitude: lat });
      flight.end!({});
    });
    return container.querySelector('[role="status"]')?.textContent ?? null;
  };
  try {
    flight.bounds = { west: cell.lng - 0.05, south: cell.lat - 0.05, east: cell.lng + 0.05, north: cell.lat + 0.05 };
    setViewState({ ...viewState, longitude: cell.lng, latitude: cell.lat });
    await act(async () => root.render(<MapContainer />));
    act(() => setBaseLayer("okort"));
    // Centre in the covered cell, the view wider than it.
    expect(show(cell.lng, cell.lat, 0.05)).toBe("O-løbskortet dækker endnu ikke hele udsnittet");
    // Centre outside, the covered cell still in view.
    expect(show(cell.lng + 0.03, cell.lat, 0.05)).toBe("Flyt kortets midte inden for den lilla kant for at se o-løbskortet.");
    // Nothing covered in view.
    expect(show(12.57, 55.68, 0.05)).toBe("O-løbskortet findes ikke her endnu. Zoom ud for at se dækningen.");
  } finally {
    act(() => root.unmount());
  }
});

describe("then/now swipe and orthophoto under the base map", () => {
  const render = () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() => root.render(<MapContainer />));
    const ids = () => [...container.querySelectorAll("[data-layer]")].map((l) => l.getAttribute("data-layer")!);
    const attr = (id: string, name: string) => container.querySelector(`[data-layer="${id}"]`)?.getAttribute(name);
    return { ids, attr, unmount: () => act(() => root.unmount()) };
  };

  it("brackets each left map with its clip layers, above the base map and under every overlay", () => {
    const { ids, unmount } = render();
    try {
      const order = ids();
      const base = order.indexOf("base-raster-layer");
      const firstOverlay = order.findIndex((id) => id.endsWith("-overlay-layer"));
      for (const left of ["historisk_hoeje", "historisk_lave", "dtk25", "ortofoto", "osm"]) {
        const at = order.indexOf(`swipe-${left}-layer`);
        expect(order.slice(at - 1, at + 2)).toEqual([`swipe-${left}-clip-start`, `swipe-${left}-layer`, `swipe-${left}-clip-end`]);
        expect(at).toBeGreaterThan(base);
        expect(at).toBeLessThan(firstOverlay);
      }
    } finally {
      unmount();
    }
  });

  it("shows only the chosen left map, and none outside Denmark", () => {
    const { attr, unmount } = render();
    try {
      expect(attr("swipe-historisk_hoeje-layer", "data-visibility")).toBe("none");
      act(() => useMapStore.getState().setSwipe({ left: "historisk_hoeje", position: 40 }));
      expect(attr("swipe-historisk_hoeje-layer", "data-visibility")).toBe("visible");
      expect(attr("swipe-historisk_lave-layer", "data-visibility")).toBe("none");
      act(() => useMapStore.getState().setViewState({ ...useMapStore.getState().viewState, longitude: 10.75, latitude: 59.91 }));
      expect(attr("swipe-historisk_hoeje-layer", "data-visibility")).toBe("none");
    } finally {
      unmount();
    }
  });

  it("draws the orthophoto under a semi-transparent raster base map", () => {
    const { ids, attr, unmount } = render();
    try {
      expect(attr("photo-underlay-layer", "data-visibility")).toBe("none");
      expect(attr("base-raster-layer", "data-opacity")).toBe("1");
      act(() => useMapStore.getState().setPhotoUnderlay(0.6));
      expect(attr("photo-underlay-layer", "data-visibility")).toBe("visible");
      expect(attr("base-raster-layer", "data-opacity")).toBe("0.6");
      expect(ids().indexOf("photo-underlay-layer")).toBeLessThan(ids().indexOf("base-raster-layer"));
      // The orthophoto as base map: nothing to put under it.
      act(() => useMapStore.getState().setBaseLayer("ortofoto"));
      expect(attr("photo-underlay-layer", "data-visibility")).toBe("none");
      expect(attr("base-raster-layer", "data-opacity")).toBe("1");
    } finally {
      unmount();
    }
  });
});
