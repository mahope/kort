import { describe, expect, it } from "vitest";
import { cellKeys } from "../okort";
import { coverageEdges, coverageGeoJson, coverageInView, coverageRects } from "../okortCoverage";
import { utmToLatlng } from "@/lib/geo/utm";

const sortRects = (r: number[][]) => [...r].sort((a, b) => a[1] - b[1] || a[0] - b[0]);

describe("coverage rectangles", () => {
  it("joins a row's cells into one run, from cell runs and from pairs alike", () => {
    const fromRuns = cellKeys([[500, 6200, 3]], undefined)!;
    const fromPairs = cellKeys(undefined, [[502, 6200], [500, 6200], [501, 6200]])!;
    expect(coverageRects(fromRuns)).toEqual([[500, 6200, 503, 6201]]);
    expect(coverageRects(fromPairs)).toEqual([[500, 6200, 503, 6201]]);
  });

  it("splits a row at a gap", () => {
    expect(coverageRects(cellKeys([[500, 6200, 2], [503, 6200, 1]], undefined)!)).toEqual([
      [500, 6200, 502, 6201],
      [503, 6200, 504, 6201],
    ]);
  });

  it("stacks rows only when the runs have the same ends and the rows touch", () => {
    // Rows 6200 and 6201 match; 6202 is one cell wider; 6204 matches again but row 6203 is missing.
    const cells = cellKeys([[10, 6200, 3], [10, 6201, 3], [10, 6202, 4], [10, 6204, 3]], undefined)!;
    expect(sortRects(coverageRects(cells))).toEqual([
      [10, 6200, 13, 6202],
      [10, 6202, 14, 6203],
      [10, 6204, 13, 6205],
    ]);
  });

  it("does not bridge a missing row between two equal runs", () => {
    const cells = cellKeys([[10, 6200, 3], [10, 6202, 3]], undefined)!;
    expect(sortRects(coverageRects(cells))).toEqual([
      [10, 6200, 13, 6201],
      [10, 6202, 13, 6203],
    ]);
  });

  it("covers every cell exactly once", () => {
    const cells = cellKeys([[0, 0, 5], [2, 1, 4], [0, 2, 5], [1, 3, 1], [3, 3, 2]], undefined)!;
    const seen: string[] = [];
    for (const [w, s, e, n] of coverageRects(cells)) for (let x = w; x < e; x++) for (let y = s; y < n; y++) seen.push(`${x},${y}`);
    expect(seen.sort()).toEqual([...cells].sort());
  });
});

describe("coverage outline", () => {
  it("draws a 2×2 block as four straight sides, not eight unit edges", () => {
    const cells = new Set(["0,0", "1,0", "0,1", "1,1"]);
    expect(coverageEdges(cells).sort()).toEqual(
      [[0, 0, 2, 0], [0, 2, 2, 2], [0, 0, 0, 2], [2, 0, 2, 2]].sort(),
    );
  });

  it("outlines a hole, and leaves no line between neighbouring cells", () => {
    // A 3×3 ring with the centre missing: outer square plus inner square.
    const cells = new Set(["0,0", "1,0", "2,0", "0,1", "2,1", "0,2", "1,2", "2,2"]);
    const edges = coverageEdges(cells);
    const length = edges.reduce((sum, [x0, y0, x1, y1]) => sum + Math.abs(x1 - x0) + Math.abs(y1 - y0), 0);
    expect(length).toBe(12 + 4);
    expect(edges).toContainEqual([1, 1, 2, 1]);
    expect(edges).not.toContainEqual([1, 0, 1, 1]); // between cells 0,0 and 1,0
  });
});

describe("coverage GeoJSON", () => {
  const cells = cellKeys([[532, 6220, 2], [532, 6221, 2]], undefined)!;
  const shape = coverageGeoJson(cells);

  it("puts the corners of the merged block where the UTM cells are", () => {
    const [fill, outline] = shape.features;
    expect(fill.geometry.type).toBe("MultiPolygon");
    expect(outline.geometry.type).toBe("MultiLineString");
    const polygons = fill.geometry.coordinates as number[][][][];
    expect(polygons).toHaveLength(1);
    const ring = polygons[0][0];
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    const sw = utmToLatlng(532_000, 6_220_000, 32), ne = utmToLatlng(534_000, 6_222_000, 32);
    expect(ring[0][0]).toBeCloseTo(sw.lng, 5);
    expect(ring[0][1]).toBeCloseTo(sw.lat, 5);
    expect(ring).toContainEqual([expect.closeTo(ne.lng, 5), expect.closeTo(ne.lat, 5)]);
    expect((outline.geometry.coordinates as number[][][])).toHaveLength(4);
  });

  it("adds points along long sides so they follow the UTM line", () => {
    const wide = coverageGeoJson(cellKeys([[450, 6200, 100]], undefined)!);
    const lines = wide.features[1].geometry.coordinates as number[][][];
    expect(lines.map((l) => l.length).sort((a, b) => a - b)).toEqual([2, 2, 21, 21]); // 100 km in 5 km steps; 1 km ends
    const bottom = lines.find((l) => l.length === 21 && l[0][1] < 56)!;
    const mid = utmToLatlng(500_000, 6_200_000, 32);
    expect(bottom).toContainEqual([expect.closeTo(mid.lng, 5), expect.closeTo(mid.lat, 5)]);
  });
});

describe("coverage in view", () => {
  const sw = utmToLatlng(532_000, 6_220_000, 32), ne = utmToLatlng(534_000, 6_222_000, 32);
  const area = { minLon: 0, maxLon: 20, minLat: 50, maxLat: 60, cells: new Set(["532,6220", "533,6220", "532,6221", "533,6221"]) };
  const inset = 0.002;

  it("tells a fully covered view from a partly covered one and an empty one", () => {
    const inside = { west: sw.lng + inset, south: sw.lat + inset, east: ne.lng - inset, north: ne.lat - inset };
    expect(coverageInView(area, inside)).toBe("all");
    expect(coverageInView(area, { ...inside, east: ne.lng + 0.05 })).toBe("some");
    expect(coverageInView(area, { west: 12.5, south: 55.6, east: 12.6, north: 55.7 })).toBe("none");
    expect(coverageInView(null, inside)).toBe("none");
  });

  it("finds a small patch between the sample points of a wide view", () => {
    expect(coverageInView(area, { west: sw.lng - 1, south: sw.lat - 0.73, east: ne.lng + 1, north: ne.lat + 0.71 })).toBe("some");
  });

  it("finds a single missing cell between any sample points of a wide view", () => {
    const block = new Set<string>();
    for (let e = 489; e <= 510; e++) for (let n = 6205; n <= 6227; n++) block.add(`${e},${n}`);
    const view = { west: 8.85, south: 56, east: 9.15, north: 56.15 };
    const full = { ...area, cells: block };
    expect(coverageInView(full, view)).toBe("all");
    const holed = new Set(block);
    holed.delete("501,6214");
    expect(coverageInView({ ...area, cells: holed }, view)).toBe("some");
    // A missing cell just outside the view does not count.
    const outside = new Set(block);
    outside.delete("489,6205");
    expect(coverageInView({ ...area, cells: outside }, view)).toBe("all");
  });

  // A thin strip that crosses a cell from side to side: no corner of the cell is
  // in the view and no corner of the view is in the cell.
  const s = utmToLatlng(532_800, 6_220_200, 32), n = utmToLatlng(536_200, 6_220_800, 32);
  const strip = { west: s.lng, south: s.lat, east: n.lng, north: n.lat };

  it("finds a missing cell that the view only crosses from side to side", () => {
    const cells = new Set(["532,6220", "534,6220", "535,6220", "536,6220"]);
    expect(coverageInView({ ...area, cells }, strip)).toBe("some");
    cells.add("533,6220");
    expect(coverageInView({ ...area, cells }, strip)).toBe("all");
  });

  it("finds a covered cell that the view only crosses from side to side", () => {
    expect(coverageInView({ ...area, cells: new Set(["533,6220"]) }, strip)).toBe("some");
    expect(coverageInView({ ...area, cells: new Set(["533,6222"]) }, strip)).toBe("none");
  });
});
