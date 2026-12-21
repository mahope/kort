import { describe, expect, it, vi } from "vitest";
import { PMTiles, TileType, type Header } from "pmtiles";
import { cellKeys, covers, OKORT_SHARP_FROM_ZOOM, okortScreenLayers, pilotCoverage, shownBaseLayer, withoutVegetation, withoutVegetationIn } from "../okort";
import { areaTilePlan, offlineLayerIds, okortOffline } from "@/lib/offline/tiles";
import { utmToLatlng } from "@/lib/geo/utm";

const coverage = {
  minLon: 9.5,
  maxLon: 9.9,
  minLat: 56.1,
  maxLat: 56.85,
  cells: new Set(["551,6295", "532,6220"]),
};

it("shows and prints the topo map while a chosen o-map's centre is outside coverage", () => {
  expect(shownBaseLayer("okort", coverage, 9.85, 56.8)).toBe("okort");
  expect(shownBaseLayer("okort", coverage, 9.7, 56.5)).toBe("dtk25");
  expect(shownBaseLayer("okort", null, 9.85, 56.8)).toBe("dtk25");
  expect(shownBaseLayer("ortofoto", coverage, 9.7, 56.5)).toBe("ortofoto");
});

it("checks header bounds and excludes the gap between the two forests", () => {
  expect(covers(coverage, 9.85, 56.8)).toBe(true);
  expect(covers(coverage, 9.53, 56.13)).toBe(true);
  expect(covers(coverage, 9.7, 56.5)).toBe(false);
  expect(covers({ ...coverage, maxLat: 56.79 }, 9.85, 56.8)).toBe(false);
  expect(covers(null, 9.85, 56.8)).toBe(false);
});

it("never saves a national archive whole for offline use", () => {
  expect(okortOffline("https://tiles.mahoje.dk/okort-20261221-c5b67a.pmtiles")).toEqual({ noOffline: true });
  expect(okortOffline("https://tiles.mahoje.dk/okort-pilot.pmtiles")).toEqual({
    offlineFile: { url: "https://tiles.mahoje.dk/okort-pilot.pmtiles", bytes: 106_010_220 },
  });
});

it("saves the pilot archive once, with its size counted once", () => {
  expect(offlineLayerIds("okort", [])).toEqual(["okort"]);
  expect(areaTilePlan({ west: 9.84, east: 9.85, north: 56.81, south: 56.8 }, ["okort", "okort"])).toEqual({
    urls: ["https://tiles.mahoje.dk/okort-pilot.pmtiles"], bytes: 106_010_220,
  });
});

it("shares an in-flight lookup and retries a failed archive on the next request", async () => {
  const header = vi.spyOn(PMTiles.prototype, "getHeader")
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue({ minLon: 9.5, maxLon: 9.9, minLat: 56.1, maxLat: 56.85, tileType: TileType.Webp } as Header);
  const metadata = vi.spyOn(PMTiles.prototype, "getMetadata").mockResolvedValue({ cells: [[551, 6295]] });
  try {
    const first = pilotCoverage();
    expect(pilotCoverage()).toBe(first);
    expect(await first).toBeNull();
    expect(covers(await pilotCoverage(), 9.85, 56.8)).toBe(true);
    await pilotCoverage();
    expect(header).toHaveBeenCalledTimes(2);
  } finally {
    header.mockRestore();
    metadata.mockRestore();
  }
});

it("marks sheets rendered without vegetation by point and by print box", () => {
  const area = { ...coverage, dtm: new Set(["551,6295"]) };
  // 9.85, 56.8 lies in sheet 551,6295 (Rold Skov); 9.53, 56.13 in 532,6220 (point cloud).
  expect(withoutVegetation(area, 9.85, 56.8)).toBe(true);
  expect(withoutVegetation(area, 9.53, 56.13)).toBe(false);
  expect(withoutVegetation(coverage, 9.85, 56.8)).toBe(false);
  expect(withoutVegetationIn(area, { west: 9.84, east: 9.86, south: 56.795, north: 56.805 })).toBe(true);
  expect(withoutVegetationIn(area, { west: 9.52, east: 9.54, south: 56.12, north: 56.14 })).toBe(false);
  expect(withoutVegetationIn(null, { west: 9.84, east: 9.86, south: 56.795, north: 56.805 })).toBe(false);
});

it("turns the print box by the bearing before looking for sheets without vegetation", () => {
  const area = { ...coverage, dtm: new Set(["551,6295"]) };
  // 250 m wide, 400 m tall, just west of the DTM sheet: turned 90° it reaches 25 m into it.
  const sw = utmToLatlng(550_700, 6_295_300, 32), ne = utmToLatlng(550_950, 6_295_700, 32);
  const box = { west: sw.lng, south: sw.lat, east: ne.lng, north: ne.lat };
  expect(withoutVegetationIn(area, box)).toBe(false);
  expect(withoutVegetationIn(area, box, 90)).toBe(true);
  expect(withoutVegetationIn(area, box, -90)).toBe(true);
  expect(withoutVegetationIn(area, box, 10)).toBe(false);
});

it("reads dtmCells from the archive and ignores invalid ones", async () => {
  const header = vi.spyOn(PMTiles.prototype, "getHeader")
    .mockResolvedValue({ minLon: 9.5, maxLon: 9.9, minLat: 56.1, maxLat: 56.85, tileType: TileType.Png } as Header);
  const metadata = vi.spyOn(PMTiles.prototype, "getMetadata")
    .mockResolvedValueOnce({ cells: [[551, 6295], [532, 6220]], dtmCells: [[551, 6295]] });
  try {
    // The module caches the first successful lookup; a fresh import starts clean.
    vi.resetModules();
    const fresh = await import("../okort");
    const area = await fresh.pilotCoverage();
    expect(fresh.withoutVegetation(area, 9.85, 56.8)).toBe(true);
    expect(fresh.withoutVegetation(area, 9.53, 56.13)).toBe(false);
    expect(fresh.loadedCoverage()).toBe(area);
    metadata.mockResolvedValueOnce({ cells: [[551, 6295]], dtmCells: "all" });
    vi.resetModules();
    const again = await import("../okort");
    expect((await again.pilotCoverage())?.dtm).toBeUndefined();
  } finally {
    header.mockRestore();
    metadata.mockRestore();
  }
});

it("expands the national archive's cell runs and prefers them over pairs", () => {
  expect([...cellKeys([[549, 6293, 3], [551, 6295, 1]], undefined)!]).toEqual(["549,6293", "550,6293", "551,6293", "551,6295"]);
  expect([...cellKeys(undefined, [[551, 6295]])!]).toEqual(["551,6295"]);
  expect([...cellKeys([[1, 2, 1]], [[551, 6295]])!]).toEqual(["1,2"]);
  expect(cellKeys([[549, 6293, 0]], undefined)).toBeNull();
  expect(cellKeys([[549, 6293]], [[551, 6295]])).toBeNull();
  expect(cellKeys(undefined, undefined)).toBeNull();
});

it("rejects cell runs that would expand past the size of Denmark", () => {
  expect(cellKeys([[550, 6295, 1_000_000_000]], undefined)).toBeNull();
  expect(cellKeys(Array.from({ length: 101 }, (_, i) => [0, i, 1000]), undefined)).toBeNull();
  expect(cellKeys([[550, 6295, 1.5]], undefined)).toBeNull();
  expect(cellKeys([[550, 6295, 1000]], undefined)!.size).toBe(1000);
});

it("reads cellRuns and dtmCellRuns from a national WebP archive and refuses vector tiles", async () => {
  const header = vi.spyOn(PMTiles.prototype, "getHeader")
    .mockResolvedValue({ minLon: 9.5, maxLon: 9.9, minLat: 56.1, maxLat: 56.85, tileType: TileType.Webp } as Header);
  // What scripts/okort/pack.mjs writes with TILE_FORMAT=webp.
  const metadata = vi.spyOn(PMTiles.prototype, "getMetadata")
    .mockResolvedValue({ cellRuns: [[532, 6220, 1], [550, 6295, 2]], dtmCellRuns: [[551, 6295, 1]], format: "webp" });
  try {
    vi.resetModules();
    const fresh = await import("../okort");
    const area = await fresh.pilotCoverage();
    expect(fresh.covers(area, 9.53, 56.13)).toBe(true);
    expect(fresh.withoutVegetation(area, 9.85, 56.8)).toBe(true);
    expect(fresh.withoutVegetation(area, 9.53, 56.13)).toBe(false);
    header.mockResolvedValue({ minLon: 9.5, maxLon: 9.9, minLat: 56.1, maxLat: 56.85, tileType: TileType.Mvt } as Header);
    vi.resetModules();
    expect(await (await import("../okort")).pilotCoverage()).toBeNull();
  } finally {
    header.mockRestore();
    metadata.mockRestore();
  }
});

describe("okortScreenLayers", () => {
  it("keeps one 256 px layer on ordinary screens", () => {
    for (const dpr of [0.75, 1, 1.25, 1.49]) expect(okortScreenLayers(dpr)).toEqual([{ tileSize: 256 }]);
  });

  it("adds 128 px tiles (one zoom level deeper) from 1.5× and up, when zoomed in", () => {
    for (const dpr of [1.5, 2, 2.625, 3]) {
      expect(okortScreenLayers(dpr)).toEqual([
        { tileSize: 256, maxzoom: OKORT_SHARP_FROM_ZOOM },
        { tileSize: 128, minzoom: OKORT_SHARP_FROM_ZOOM - 0.5 },
      ]);
    }
  });

  it("overlaps the two layers, so every zoom shows at least one", () => {
    const [coarse, sharp] = okortScreenLayers(2);
    expect(coarse.maxzoom!).toBeGreaterThan(sharp.minzoom!);
  });

  it("shows only the sharp layer where the search lands (zoom 14)", () => {
    const [coarse, sharp] = okortScreenLayers(2);
    expect(coarse.maxzoom!).toBeLessThanOrEqual(14);
    expect(sharp.minzoom!).toBeLessThanOrEqual(14);
  });

  it("keeps the cheap layer when the browser asks to save data", () => {
    expect(okortScreenLayers(3, true)).toEqual([{ tileSize: 256 }]);
  });
});
