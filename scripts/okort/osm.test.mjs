// @vitest-environment node
import { expect, test } from "vitest";
import { envelope, sheetsFor } from "./osm.mjs";

test("envelope covers nested line coordinates", () => {
  expect(envelope([[550100, 6294900], [550300, 6294950]])).toEqual([550100, 6294900, 550300, 6294950]);
  expect(envelope([[[1, 2], [3, 4]], [[-1, 5]]])).toEqual([-1, 2, 3, 5]);
});

test("a line reaches every sheet within the 5 m bleed", () => {
  // Inside one sheet, clear of the edges.
  expect(sheetsFor([550100, 6294100, 550300, 6294900])).toEqual(["6294_550"]);
  // 3 m from the east edge also belongs to the eastern neighbour, as with the WFS bbox.
  expect(sheetsFor([550100, 6294100, 550997, 6294900])).toEqual(["6294_550", "6294_551"]);
  // Crossing a corner touches four sheets.
  expect(sheetsFor([550990, 6294990, 551010, 6295010]).sort()).toEqual(["6294_550", "6294_551", "6295_550", "6295_551"]);
});
