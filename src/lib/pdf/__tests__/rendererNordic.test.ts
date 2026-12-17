import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

type Handler = (e: unknown) => void;

const { ctl, FakeMap, addSource } = vi.hoisted(() => {
  const ctl = { lastOptions: null as Record<string, unknown> | null };
  const addSource = vi.fn();
  class FakeMap {
    handlers: Record<string, Handler[]> = {};
    constructor(options: Record<string, unknown>) {
      ctl.lastOptions = options;
      setTimeout(() => this.emit("load", {}), 0);
    }
    on(n: string, h: Handler) { (this.handlers[n] ??= []).push(h); return this; }
    once(n: string, h: Handler) {
      const w: Handler = (e) => { this.handlers[n] = this.handlers[n].filter((x) => x !== w); h(e); };
      return this.on(n, w);
    }
    emit(n: string, e: unknown) { [...(this.handlers[n] ?? [])].forEach((h) => h(e)); }
    getBounds() { return { toArray: () => ctl.lastOptions!.bounds }; }
    isSourceLoaded() { return true; }
    isStyleLoaded() { return true; }
    areTilesLoaded() { return true; }
    addSource = addSource;
    addLayer() {}
    remove() {}
    getCanvas() {
      const { width, height } = (ctl.lastOptions!.container as HTMLElement).style;
      return { width: parseInt(width), height: parseInt(height), toBlob: (cb: (b: Blob | null) => void) => cb(new Blob([new Uint8Array([1])])) };
    }
  }
  return { ctl, FakeMap, addSource };
});

vi.mock("maplibre-gl", () => ({ default: { Map: FakeMap }, Map: FakeMap, setWorkerUrl: () => {}, addProtocol: () => {} }));
vi.mock("../limits", async (orig) => ({ ...(await orig<typeof import("../limits")>()), getMaxCanvasSize: () => 8192 }));

import { calculatePrintArea, groundExtentToBounds } from "@/lib/geo/calculations";
import { calculatePdfLayout } from "../layout";
import { renderMapToImage } from "../renderer";

type Opts = Parameters<typeof renderMapToImage>[0];

const JOTUNHEIMEN = { west: 8.25, east: 8.37, south: 61.6, north: 61.68 };
const KOEBENHAVN = { west: 12.5, east: 12.62, south: 55.64, north: 55.72 };
const SVINESUND = { west: 11.06, east: 11.46, south: 59.0, north: 59.2 };
const DALSLAND = { west: 12.64, east: 12.76, south: 59.01, north: 59.09 };

const base = {
  bounds: JOTUNHEIMEN,
  scale: 25000,
  canvasWidth: 100,
  canvasHeight: 100,
  style: "klassisk",
  baseLayer: "dtk25",
  overlays: [],
  pxPerMm: 300 / 25.4,
} as unknown as Opts;

async function run(opts: Partial<Opts> = {}) {
  const p = renderMapToImage({ ...base, ...opts });
  const settled = p.then((v) => ({ v }), (error: Error) => ({ error }));
  await vi.advanceTimersByTimeAsync(30000);
  return settled;
}

const ids = () => addSource.mock.calls.map(([id]) => id);

beforeEach(() => {
  vi.useFakeTimers();
  addSource.mockClear();
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});
afterEach(() => vi.useRealTimers());

describe("renderMapToImage in Norway and Sweden", () => {
  it("draws Kartverket instead of DTK25 inside Norway, without OpenTopoMap requests", async () => {
    expect(await run()).toHaveProperty("v");
    expect(ids()).toEqual(["nordic-kartverket"]);
  });

  it("draws OpenTopoMap under Kartverket across the border", async () => {
    await run({ bounds: SVINESUND });
    expect(ids()).toEqual(["nordic-opentopomap", "nordic-kartverket"]);
  });

  it("asks Kartverket nothing for a print in Sweden", async () => {
    await run({ bounds: DALSLAND });
    expect(ids()).toEqual(["nordic-opentopomap"]);
  });

  it("asks Kartverket's WMS at the paper resolution", async () => {
    await run();
    const kartverket = addSource.mock.calls.find(([id]) => id === "nordic-kartverket")?.[1];
    expect(kartverket.tiles[0]).toContain("MAP_RESOLUTION=300");
    expect(kartverket.bounds).toEqual([4.0, 57.8, 31.3, 71.3]);
    // Above it the WMS would draw Geovekst (FKB) data; MapLibre enlarges N50 instead.
    expect(kartverket.maxzoom).toBe(17);
  });

  it("replaces the vector Skærmkort as well", async () => {
    await run({ baseLayer: "skaermkort" });
    expect(ctl.lastOptions?.style).toMatchObject({ sources: {}, layers: [{ type: "background" }] });
    expect(ids()).toEqual(["nordic-kartverket"]);
  });

  it("keeps OpenStreetMap when the user chose it", async () => {
    await run({ baseLayer: "osm" });
    expect(ids()).toEqual(["base-osm"]);
  });

  it("prints only Norwegian contours without a base map", async () => {
    await run({ baseLayer: "none", overlays: [{ id: "kurverNorge", enabled: true, opacity: 1 }] });
    expect(ids()).toEqual(["kurverNorge-overlay"]);
    expect(addSource.mock.calls[0][1].tiles[0]).toContain("MAP_RESOLUTION=300");
  });

  it("follows the region it is given (one for all sheets of a multi-page print)", async () => {
    await run({ bounds: KOEBENHAVN, region: "nordic" });
    expect(ids()).toEqual(["nordic-opentopomap"]);
  });

  it("leaves Denmark on DTK25", async () => {
    await run({ bounds: KOEBENHAVN });
    expect(ids()).toEqual(["base-dtk25"]);
  });
});

it.each([
  ["gl", -51.72, 64.18, "dtk25", false],
  ["fo", -6.77, 62.01, "dtk25", false],
  ["fi-open", 24.94, 60.17, "dtk25", false],
  ["fi", 24.94, 60.17, "dtk25", true],
  ["mapant", 24.94, 60.17, "mapant", true],
] as const)("only requests %s for the PDF", async (id, west, south, baseLayer, nlsEnabled) => {
  const bounds = { west, south, east: west + 0.01, north: south + 0.01 };
  expect(await run({ bounds, baseLayer, nlsEnabled })).toHaveProperty("v");
  expect(ids()).toEqual([`nordic-${id}`]);
});

it.each([
  ["portrait", 100000, true],
  ["landscape", 100000, true],
  ["portrait", 100001, false],
  ["landscape", 100001, false],
] as const)("limits Icelandic contours on A4 %s at 1:%i", async (orientation, scale, detailed) => {
  const { groundWidthM, groundHeightM } = calculatePrintArea("A4", orientation, scale);
  const bounds = groundExtentToBounds(-19.06, 64, groundWidthM, groundHeightM);
  const { canvasWidth, canvasHeight, mapWidthMm } = calculatePdfLayout("A4", orientation, 300);
  const request = vi.fn().mockResolvedValue(Response.json({ numberMatched: 0, features: [] }));
  vi.stubGlobal("fetch", request);
  try {
    expect(await run({ bounds, scale, canvasWidth, canvasHeight, pxPerMm: canvasWidth / mapWidthMm })).toHaveProperty("v");
    expect(ids()).toEqual(detailed ? ["nordic-is", "is-contours"] : ["nordic-is"]);
    expect(request).toHaveBeenCalledTimes(detailed ? 1 : 0);
  } finally { vi.unstubAllGlobals(); }
});

it("prints IS 50V heights in metres over the Icelandic raster", async () => {
  const request = vi.fn().mockResolvedValue(Response.json({
    numberMatched: 1, features: [{
      properties: { haeddypimetrar: 600 },
      geometry: { type: "MultiLineString", coordinates: [[[-2121800, 9349000], [-2121700, 9349100]]] },
    }],
  }));
  vi.stubGlobal("fetch", request);
  try {
    expect(await run({ bounds: { west: -19.065, east: -19.055, south: 63.99, north: 63.994 } })).toHaveProperty("v");
    expect(ids()).toEqual(["nordic-is", "is-contours"]);
    expect(decodeURIComponent(request.mock.calls[0][0])).toContain("IS_50V:haedarlinur");
    const feature = addSource.mock.calls[1][1].data.features[0];
    expect(feature.properties.h).toBe(600);
    expect(feature.geometry.coordinates[0][0][0]).toBeCloseTo(-19.06, 1);
  } finally { vi.unstubAllGlobals(); }
});

it("uses the Swedish proxy for a configured Swedish sheet", async () => {
  expect(await run({ bounds: DALSLAND, lantmaterietEnabled: true })).toHaveProperty("v");
  expect(ids()).toEqual(["nordic-se"]);
  expect(addSource.mock.calls[0][1].tiles[0]).toContain("/api/tiles/se/{z}/{x}/{y}.png");
});
