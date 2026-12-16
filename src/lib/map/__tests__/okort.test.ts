import { expect, it } from "vitest";
import { covers } from "../okort";
import { offlineLayerIds } from "@/lib/offline/tiles";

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
  expect(offlineLayerIds("okort", [])).toEqual([]);
});
