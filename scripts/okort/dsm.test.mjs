// @vitest-environment node
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { expect, test } from "vitest";
import { geoTiff } from "./dsm-fixture.mjs";
import {
  FOREST, LOW, NODATA, OPEN, buildingMask, canopyCells, canopyClass, dilate, lasBuffer, readTile, smoothClasses, stepFactor,
  syntheticPoints, tiffGeo, vegetationClass,
} from "./dsm.mjs";

test("canopy height thresholds: open below 0.5 m, low up to 3 m, forest above", () => {
  expect(canopyClass(0)).toBe(OPEN);
  expect(canopyClass(0.49)).toBe(OPEN);
  expect(canopyClass(0.5)).toBe(LOW);
  expect(canopyClass(2.99)).toBe(LOW);
  expect(canopyClass(3)).toBe(FOREST);
  expect(canopyClass(NaN)).toBe(NODATA);
  expect([1, 2, 4.9, 5, 30].map(vegetationClass)).toEqual([3, 4, 4, 5, 5]);
});

test("read the georeferencing of a GeoTIFF, including PixelIsPoint", () => {
  const tif = geoTiff(new Float32Array(16), 4, 550000, 6295000, 250);
  expect(tiffGeo(tif)).toEqual({ width: 4, height: 4, dx: 250, dy: 250, left: 550000, top: 6295000 });
  // Same file with GTRasterTypeGeoKey = PixelIsPoint: the tie point is a pixel centre.
  const point = Buffer.from(tif);
  const keys = point.indexOf(Buffer.from([0x01, 0x04, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00])); // 1025, 0, 1, 1
  expect(keys).toBeGreaterThan(0);
  point.writeUInt16LE(2, keys + 6);
  expect(tiffGeo(point)).toMatchObject({ left: 549875, top: 6295125 });
  expect(() => tiffGeo(Buffer.from("not a tiff at all"))).toThrow("TIFF");
  expect(() => tiffGeo(tif.subarray(0, 60))).toThrow("TIFF header longer");
});

test("aggregate STEP metres only from a whole number of DSM pixels", () => {
  expect(stepFactor(0.8, 0.4)).toBe(2);
  expect(stepFactor(1, 0.5)).toBe(2);
  expect(stepFactor(0.4, 0.4)).toBe(1);
  expect(() => stepFactor(0.8, 0.5)).toThrow("whole multiple");
  expect(() => stepFactor(0.2, 0.4)).toThrow("whole multiple");
});

test("read a tile, keep nodata, and refuse a tile that covers another kilometre", async () => {
  const dir = await mkdtemp(tmpdir() + "/dsm-");
  try {
    const z = new Float32Array(100 * 100).fill(42.5);
    z[0] = -9999;
    await writeFile(dir + "/a.tif", geoTiff(z, 100, 550000, 6295000, 10));
    const tile = await readTile(dir + "/a.tif", [550, 6294]);
    expect(tile.size).toBe(100);
    expect(tile.res).toBe(10);
    expect([tile.z[0], tile.z[1]]).toEqual([-9999, 42.5]);
    await expect(readTile(dir + "/a.tif", [551, 6294])).rejects.toThrow("does not cover");
    // IFD and GeoKeys behind 160 KB of pixels, beyond any fixed-size header read.
    const big = new Float32Array(200 * 200).fill(7);
    await writeFile(dir + "/b.tif", geoTiff(big, 200, 550000, 6295000, 5, { ifdLast: true }));
    const late = await readTile(dir + "/b.tif", [550, 6294]);
    expect([late.size, late.res, late.z[0], late.z[39999]]).toEqual([200, 5, 7, 7]);
  } finally {
    await rm(dir, { recursive: true });
  }
});

test("rasterise buildings at pixel centres, keep courtyards open and grow by the pad", () => {
  const square = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
  // 10 x 10 grid of 1 m from (0, 10): an 8 m block with a 4 m courtyard.
  const mask = buildingMask([{ geometry: { type: "Polygon", coordinates: [square(1, 1, 9, 9), square(3, 3, 7, 7)] } }], 0, 10, 10, 1, 0);
  const row = r => [...mask.slice(r * 10, r * 10 + 10)].join("");
  expect(row(0)).toBe("0000000000");
  expect(row(1)).toBe("0111111110");
  expect(row(5)).toBe("0110000110");
  const grown = buildingMask([{ geometry: { type: "MultiPolygon", coordinates: [[square(4, 4, 6, 6)]] } }], 0, 10, 10, 1, 1);
  expect([...grown.slice(30, 40)].join("")).toBe("0001111000");
  expect(buildingMask([{ geometry: { type: "LineString", coordinates: [[0, 0], [9, 9]] } }], 0, 10, 10, 1).some(Boolean)).toBe(false);
  // One pixel at row 1, column 1 of a 4 x 4 grid grows into the 3 x 3 square around it.
  expect([...dilate(Uint8Array.from([0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 4, 1)].join("")).toBe("1110111011100000");
});

test("canopy cells: mean ground, highest surface, zero on buildings and water, NaN without ground", () => {
  // 4 x 4 pixels -> 2 x 2 cells.
  const dtm = Float32Array.from([10, 10, 20, 20, 10, 10, 20, 20, 30, 30, -9999, -9999, 30, 30, -9999, -9999]);
  const dsm = Float32Array.from([10, 25, 29, 21, 12, 10, 20, 20, 30, 30, 5, 5, -9999, -9999, 5, 5]);
  const mask = new Uint8Array(16);
  mask[3] = 1; // a building pixel in the top-right cell
  const { ground, canopy, n } = canopyCells(dtm, dsm, mask, 4, 2);
  expect(n).toBe(2);
  expect([...ground].map(v => Number.isNaN(v) ? "nan" : v)).toEqual([10, 20, 30, "nan"]);
  expect([...canopy].map(v => Number.isNaN(v) ? "nan" : v)).toEqual([15, 0, 0, "nan"]);
});

test("synthetic points: ground everywhere, a first return over vegetation, nothing without ground", () => {
  const sheet = { n: 2, ground: Float32Array.from([10, 20, 30, NaN]), canopy: Float32Array.from([15, 0.2, 2, NaN]) };
  const p = syntheticPoints(sheet, 600000, 6001000, 0.8);
  expect(p.count).toBe(5);
  expect([...p.z]).toEqual([25, 10, 20, 32, 30]);
  expect([...p.cls]).toEqual([5, 2, 2, 4, 2]);
  // return number | number of returns << 3
  expect([...p.ret]).toEqual([17, 18, 9, 17, 18]);
  expect([p.x[0], p.y[0], p.x[2], p.y[3]]).toEqual([600000.4, 6000999.6, 600001.2, 6000998.8]);
});

test("LAS 1.2 point format 1 with header bounds, counts and centimetre coordinates", () => {
  const sheet = { n: 2, ground: Float32Array.from([10, 20, 30, 40]), canopy: Float32Array.from([15, 0, 0, 0]) };
  const p = syntheticPoints(sheet, 600000, 6001000, 0.8);
  const buf = lasBuffer(p, [600000, 6000000, 0]);
  expect(buf.toString("latin1", 0, 4)).toBe("LASF");
  expect([buf[24], buf[25], buf[104], buf.readUInt16LE(105)]).toEqual([1, 2, 1, 28]);
  expect(buf.readUInt32LE(96)).toBe(227);
  expect(buf.readUInt32LE(107)).toBe(5);
  expect([0, 1, 2, 3, 4].map(k => buf.readUInt32LE(111 + 4 * k))).toEqual([4, 1, 0, 0, 0]);
  expect(buf.length).toBe(227 + 5 * 28);
  const d = k => buf.readDoubleLE(131 + 8 * k);
  expect([d(0), d(3), d(4)]).toEqual([0.01, 600000, 6000000]);
  expect([d(6), d(7), d(8), d(9), d(10), d(11)]).toEqual([600001.2, 600000.4, 6000999.6, 6000998.8, 40, 10]);
  // First point: canopy return at 25 m, return 1 of 2, class 5.
  expect([buf.readInt32LE(227), buf.readInt32LE(231), buf.readInt32LE(235), buf[241], buf[242]]).toEqual([40, 99960, 2500, 17, 5]);
});

test("majority smoothing removes isolated cells and leaves nodata alone", () => {
  const classes = Uint8Array.from([FOREST, FOREST, FOREST, FOREST, OPEN, FOREST, FOREST, FOREST, NODATA]);
  expect([...smoothClasses(classes, 3, 1)]).toEqual([FOREST, FOREST, FOREST, FOREST, FOREST, FOREST, FOREST, FOREST, NODATA]);
});
