// @vitest-environment node
import { expect, test } from "vitest";
import { fromRuns, toRuns } from "./cellruns.mjs";

test("pack cells into runs per row and back", () => {
  const cells = [[552, 6295], [549, 6293], [550, 6293], [551, 6293], [532, 6220], [553, 6293], [551, 6295]];
  const runs = toRuns(cells);
  expect(runs).toEqual([[532, 6220, 1], [549, 6293, 3], [553, 6293, 1], [551, 6295, 2]]);
  expect(fromRuns(runs)).toEqual([...cells].sort((a, b) => a[1] - b[1] || a[0] - b[0]));
});

test("reject duplicates and malformed runs", () => {
  expect(() => toRuns([[1, 2], [1, 2]])).toThrow("Duplicate");
  expect(() => fromRuns([[1, 2, 0]])).toThrow();
  expect(() => fromRuns([[1, 2]])).toThrow();
  expect(() => fromRuns("1,2")).toThrow();
  expect(() => fromRuns([[550, 6295, 1_000_000_000]])).toThrow("too many");
  expect(() => fromRuns(Array.from({ length: 101 }, (_, i) => [0, i, 1000]))).toThrow("too many");
});
