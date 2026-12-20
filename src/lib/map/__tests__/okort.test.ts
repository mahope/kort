import { expect, it, vi } from "vitest";
import { PMTiles, TileType, type Header } from "pmtiles";
import { covers, pilotCoverage, withoutVegetation, withoutVegetationIn } from "../okort";
import { areaTilePlan, offlineLayerIds } from "@/lib/offline/tiles";

const coverage = {
  minLon: 9.5,
  maxLon: 9.9,
  minLat: 56.1,
  maxLat: 56.85,
  cells: new Set(["551,6295", "532,6220"]),
};

it("checks header bounds and excludes the gap between the two forests", () => {
  expect(covers(coverage, 9.85, 56.8)).toBe(true);
  expect(covers(coverage, 9.53, 56.13)).toBe(true);
  expect(covers(coverage, 9.7, 56.5)).toBe(false);
  expect(covers({ ...coverage, maxLat: 56.79 }, 9.85, 56.8)).toBe(false);
  expect(covers(null, 9.85, 56.8)).toBe(false);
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
