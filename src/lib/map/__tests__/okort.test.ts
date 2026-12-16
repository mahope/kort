import { expect, it, vi } from "vitest";
import { PMTiles, TileType, type Header } from "pmtiles";
import { covers, pilotCoverage } from "../okort";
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
