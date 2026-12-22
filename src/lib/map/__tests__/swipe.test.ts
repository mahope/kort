import { describe, it, expect } from "vitest";
import { clampPosition, isSwipeLeftLayer, positionAfterKey, positionFromPointer, roundPosition, scissorBox, SWIPE_BIG_STEP, SWIPE_STEP } from "../swipe";
import { baseOpacity, underlayApplies } from "../photoUnderlay";

describe("swipe divider math", () => {
  it("maps the pointer to percent of the map width", () => {
    expect(positionFromPointer(300, 100, 800)).toBe(25);
    expect(positionFromPointer(100, 100, 800)).toBe(0);
    expect(positionFromPointer(900, 100, 800)).toBe(100);
  });

  it("clamps a pointer dragged past either edge", () => {
    expect(positionFromPointer(-50, 100, 800)).toBe(0);
    expect(positionFromPointer(2000, 100, 800)).toBe(100);
  });

  it("falls back to the middle for a map with no width", () => {
    expect(positionFromPointer(10, 0, 0)).toBe(50);
  });

  it("moves with arrow keys, Shift for the big step", () => {
    expect(positionAfterKey(50, "ArrowLeft")).toBe(50 - SWIPE_STEP);
    expect(positionAfterKey(50, "ArrowRight")).toBe(50 + SWIPE_STEP);
    expect(positionAfterKey(50, "ArrowRight", true)).toBe(50 + SWIPE_BIG_STEP);
    expect(positionAfterKey(50, "PageDown")).toBe(50 - SWIPE_BIG_STEP);
    expect(positionAfterKey(50, "Home")).toBe(0);
    expect(positionAfterKey(50, "End")).toBe(100);
  });

  it("stops at the edges and ignores other keys", () => {
    expect(positionAfterKey(1, "ArrowLeft")).toBe(0);
    expect(positionAfterKey(99, "ArrowUp")).toBe(100);
    expect(positionAfterKey(50, "Enter")).toBeNull();
  });

  it("scissors the left part of the drawing buffer, origin bottom left", () => {
    // A 400 x 300 css px map at device pixel ratio 2.
    expect(scissorBox(25, 800, 600)).toEqual([0, 0, 200, 600]);
    expect(scissorBox(0, 800, 600)).toEqual([0, 0, 0, 600]);
    expect(scissorBox(100, 800, 600)).toEqual([0, 0, 800, 600]);
    expect(scissorBox(150, 800, 600)).toEqual([0, 0, 800, 600]);
  });

  it("clamps and rounds positions", () => {
    expect(clampPosition(NaN)).toBe(50);
    expect(clampPosition(-3)).toBe(0);
    expect(roundPosition(33.5)).toBe(34);
  });

  it("offers only raster maps without a coverage lookup on the left", () => {
    expect(isSwipeLeftLayer("historisk_hoeje")).toBe(true);
    expect(isSwipeLeftLayer("okort")).toBe(false);
    expect(isSwipeLeftLayer("none")).toBe(false);
    expect(isSwipeLeftLayer("skaermkort")).toBe(false);
  });
});

describe("orthophoto under the base map", () => {
  it("applies to the Danish raster maps in Denmark only", () => {
    expect(underlayApplies("okort", "dk")).toBe(true);
    expect(underlayApplies("dtk25", "dk")).toBe(true);
    expect(underlayApplies("ortofoto", "dk")).toBe(false);
    expect(underlayApplies("none", "dk")).toBe(false);
    expect(underlayApplies("dtk25", "nordic")).toBe(false);
  });

  it("draws the base map at the chosen opacity only where it applies", () => {
    expect(baseOpacity(0.6, "okort", "dk")).toBe(0.6);
    expect(baseOpacity(null, "okort", "dk")).toBe(1);
    expect(baseOpacity(0.6, "ortofoto", "dk")).toBe(1);
    expect(baseOpacity(0.6, "okort", "nordic")).toBe(1);
  });
});
