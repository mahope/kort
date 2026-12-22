// @vitest-environment node
import { expect, test } from "vitest";
import { GREEN, OTHER, WHITE, YELLOW, agreement, classify, majority, vegClass } from "./vegscore.mjs";

test("class Karttapullautin's vegetation colours and ignore the symbols on top", () => {
  expect(vegClass(255, 255, 255)).toBe(WHITE);
  expect(vegClass(255, 219, 166)).toBe(YELLOW);
  expect(vegClass(250, 214, 170)).toBe(YELLOW); // lossy WebP
  for (const shade of [[200, 254, 200], [100, 217, 100], [0, 180, 0], [64, 121, 0]]) expect(vegClass(...shade)).toBe(GREEN);
  expect(vegClass(166, 85, 43)).toBe(OTHER); // contour brown
  expect(vegClass(210, 170, 149)).toBe(OTHER); // brown blended into white
  expect(vegClass(23, 23, 23)).toBe(OTHER); // roads, buildings
  expect(vegClass(29, 190, 255)).toBe(OTHER); // water
  expect(vegClass(85, 188, 239)).toBe(OTHER); // lake fill
});

test("score only pixels classed in both images", () => {
  const reference = new Uint8Array([WHITE, YELLOW, GREEN, GREEN, OTHER]);
  const candidate = new Uint8Array([WHITE, YELLOW, WHITE, OTHER, GREEN]);
  const result = agreement(reference, candidate);
  expect(result.pixels).toBe(3);
  expect(result.score).toBeCloseTo(2 / 3);
  expect(result.confusion).toEqual([[1, 0, 0], [0, 1, 0], [1, 0, 0]]);
  expect(result.reference).toEqual({ white: 1 / 3, yellow: 1 / 3, green: 1 / 3 });
  expect(result.candidate).toEqual({ white: 2 / 3, yellow: 1 / 3, green: 0 });
  expect(() => agreement(reference, candidate.slice(1))).toThrow("size");
});

test("cell majority ignores unclassed pixels and covers ragged edges", () => {
  // 3 x 2 image, 2 px cells: left cell has two greens and a white over one other pixel.
  const classes = new Uint8Array([GREEN, GREEN, OTHER, WHITE, OTHER, YELLOW]);
  expect([...majority(classes, 3, 2, 2)]).toEqual([GREEN, YELLOW]);
  expect([...majority(new Uint8Array([OTHER, OTHER]), 2, 1, 2)]).toEqual([OTHER]);
});

test("classify RGBA and RGB rows", () => {
  expect([...classify(new Uint8Array([255, 255, 255, 255, 255, 219, 166, 255]), 4)]).toEqual([WHITE, YELLOW]);
  expect([...classify(new Uint8Array([0, 180, 0, 0, 0, 0]), 3)]).toEqual([GREEN, OTHER]);
});
