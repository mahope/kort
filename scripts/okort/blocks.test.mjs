// @vitest-environment node
import { expect, test } from "vitest";
import { plan } from "./blocks.mjs";

test("assign each DDKN cell once and count shared neighbours once per block", () => {
  const blocks = plan([[549, 6299, 10], [548, 6299, 20], [550, 6300, 40], [549, 6300, 80], [551, 6301, 160]]);
  expect(blocks).toHaveLength(3);
  const sw = blocks.find(b => b.id === "6290_540");
  expect(sw.sheets).toEqual([[548, 6299, 20], [549, 6299, 10]]);
  expect(sw.ring).toEqual([[549, 6300, 80], [550, 6300, 40]]);
  expect(sw.bytes).toBe(150);
  expect(sw.cpuSeconds).toBe(72);
  expect(blocks.flatMap(b => b.sheets)).toHaveLength(5);
});

test("omit ocean cells and support a bounded test grid", () => {
  const [first, second] = plan([[551, 6294, 10], [552, 6294, 12]], 2);
  expect(first.id).toBe("6294_550");
  expect(second.ring).toEqual(first.sheets);
  expect(first.bytes).toBe(22);
});

test("reject ambiguous sizes and duplicate coordinates", () => {
  for (const input of [[], [[2, 3]], [[2, 3, 0]], [[2, 3, 1], [2, 3, 2]]])
    expect(() => plan(input)).toThrow();
});

test("split only oversized blocks without losing neighbours at either boundary", () => {
  const catalog = [[544, 6294, 1e9], [545, 6294, 1e9], [549, 6294, 1], [550, 6294, 1]];
  const blocks = plan(catalog, 10, 10e9);
  expect(blocks.map(b => b.size)).toEqual([5, 5, 10]);
  expect(blocks[1].ring).toEqual([catalog[0], catalog[3]]);
  expect(blocks.flatMap(b => b.sheets)).toEqual(catalog);
  expect(blocks[0].requiredBytes).toBe(20030000000);
});
