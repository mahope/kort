import { describe, expect, it } from "vitest";
import {
  assembleRelation, chainWays, flattenWays, isHikingRoute, oplUnescape, osmName, osmRoute, parseMetres, parseOplLine,
} from "./osm.mjs";

describe("OPL parsing", () => {
  it("reads a way with node locations", () => {
    const w = parseOplLine("w5 Thighway=path Nn1x10.1y56.1,n2x10.2y56.2,n3x10.3y56.3");
    expect(w.id).toBe(5);
    expect(w.nodes).toEqual([1, 3]);
    expect([...w.coords]).toEqual([10.1, 56.1, 10.2, 56.2, 10.3, 56.3]);
  });
  it("skips nodes without a location but keeps their ids for joining", () => {
    const w = parseOplLine("w5 T Nn1x10.1y56.1,n2xy,n3x10.3y56.3");
    expect(w.nodes).toEqual([1, 3]);
    expect([...w.coords]).toEqual([10.1, 56.1, 10.3, 56.3]);
  });
  it("reads a relation with escaped tags and members", () => {
    const r = parseOplLine("r9 Tname=Gürbetaler%20%Höhenweg,network=lwn,route=hiking,type=route Mw1@,w2@forward,r3@,n4@guidepost");
    expect(r.tags.name).toBe("Gürbetaler Höhenweg");
    expect(r.members).toEqual([
      { type: "w", ref: 1, role: "" }, { type: "w", ref: 2, role: "forward" },
      { type: "r", ref: 3, role: "" }, { type: "n", ref: 4, role: "guidepost" },
    ]);
  });
  it("unescapes commas, equals signs and non-BMP characters", () => {
    expect(oplUnescape("a%2c%b%3d%c%1f600%")).toBe("a,b=c😀");
  });
  it("ignores nodes and blank lines", () => {
    expect(parseOplLine("n1 x1y2")).toBeNull();
    expect(parseOplLine("")).toBeNull();
  });
});

const way = (first, last, coords) => ({ nodes: [first, last], coords });

describe("chainWays", () => {
  const A = way(1, 2, [[0, 0], [1, 0]]);
  const B = way(2, 3, [[1, 0], [2, 0]]);
  const C = way(3, 4, [[2, 0], [3, 0]]);
  const rev = (w) => way(w.nodes[1], w.nodes[0], w.coords.slice().reverse());

  it("joins sorted ways into one line", () => {
    expect(chainWays([A, B, C])).toEqual([[[0, 0], [1, 0], [2, 0], [3, 0]]]);
  });
  it("turns ways that point the wrong way", () => {
    expect(chainWays([A, rev(B), C])).toEqual([[[0, 0], [1, 0], [2, 0], [3, 0]]]);
  });
  it("turns the first way when the second joins its start", () => {
    expect(chainWays([rev(A), B, C])).toEqual([[[0, 0], [1, 0], [2, 0], [3, 0]]]);
  });
  it("orders unsorted members", () => {
    expect(chainWays([B, C, A])).toEqual([[[0, 0], [1, 0], [2, 0], [3, 0]]]);
    expect(chainWays([C, A, B])).toEqual([[[0, 0], [1, 0], [2, 0], [3, 0]]]);
  });
  it("keeps a gap as separate lines", () => {
    const far = way(8, 9, [[5, 0], [6, 0]]);
    expect(chainWays([A, B, far])).toEqual([[[0, 0], [1, 0], [2, 0]], [[5, 0], [6, 0]]]);
  });
  it("closes a loop without repeating ways", () => {
    const back = way(4, 1, [[3, 0], [0, 0]]);
    const lines = chainWays([A, B, C, back]);
    expect(lines).toHaveLength(1);
    expect(lines[0][0]).toEqual(lines[0].at(-1));
    expect(lines[0]).toHaveLength(5);
  });
});

function fixture() {
  const ways = new Map([
    [1, { nodes: [1, 2], coords: new Float64Array([10, 56, 10.01, 56]) }],
    [2, { nodes: [3, 2], coords: new Float64Array([10.02, 56, 10.01, 56]) }],
    [3, { nodes: [3, 4], coords: new Float64Array([10.02, 56, 10.03, 56]) }],
    [4, { nodes: [9, 10], coords: new Float64Array([10.5, 56, 10.51, 56]) }],
  ]);
  const relations = new Map([
    [100, { tags: { type: "route", route: "hiking", network: "rwn", name: "Etape 1" }, members: [{ type: "w", ref: 2, role: "" }, { type: "w", ref: 1, role: "" }] }],
    [101, { tags: { type: "route", route: "hiking", network: "rwn", name: "Etape 2" }, members: [{ type: "w", ref: 3, role: "" }, { type: "w", ref: 99, role: "" }] }],
    [200, { tags: { type: "superroute", route: "hiking", network: "iwn", ref: "E1", name: "Europäischer Fernwanderweg", roundtrip: "no", ascent: "1 200 m" }, members: [{ type: "r", ref: 100, role: "" }, { type: "r", ref: 101, role: "" }, { type: "w", ref: 4, role: "alternative" }, { type: "r", ref: 200, role: "" }] }],
  ]);
  return { ways, relations };
}

describe("relation assembly", () => {
  it("flattens child relations, skips side roles and counts missing members", () => {
    const { ways, relations } = fixture();
    expect(flattenWays(200, relations, ways)).toEqual({ wayIds: [2, 1, 3], missing: 1 });
  });
  it("assembles an unsorted super-route into one line", () => {
    const { ways, relations } = fixture();
    const { lines, missing } = assembleRelation(200, relations, ways);
    expect(missing).toBe(1);
    expect(lines).toHaveLength(1);
    // Way 2 runs 10.02 -> 10.01, way 1 is reversed onto it, way 3 joins the start.
    expect(lines[0].map((c) => c[0])).toEqual([10.03, 10.02, 10.01, 10]);
  });
  it("makes a route with ref in front of the name, OSM link and completeness", () => {
    const { ways, relations } = fixture();
    const r = osmRoute(200, relations, ways, "de", "2026-12-20");
    expect(r).toMatchObject({
      id: "osm-r200", name: "E1 Europäischer Fernwanderweg", network: "international", kind: "hiking",
      country: "de", sourceUrl: "https://www.openstreetmap.org/relation/200", complete: false, loop: false,
    });
    expect(r.lengthKm).toBeCloseTo(1.9, 1);
  });
  it("reads climb from the ascent tag only when it is a plain number", () => {
    expect(parseMetres("1200")).toBe(1200);
    expect(parseMetres("1.2 km")).toBe(1200);
    expect(parseMetres("850 m")).toBe(850);
    expect(parseMetres("1 200 m")).toBeNull();
    expect(parseMetres("steep")).toBeNull();
  });
});

describe("route filter and names", () => {
  it("needs a hiking or foot route in a known network with a name or ref", () => {
    expect(isHikingRoute({ type: "route", route: "hiking", network: "lwn", name: "x" })).toBe(true);
    expect(isHikingRoute({ type: "route", route: "foot", network: "nwn;rwn", ref: "GR 5" })).toBe(true);
    expect(isHikingRoute({ type: "route", route: "bicycle", network: "lcn", name: "x" })).toBe(false);
    expect(isHikingRoute({ type: "route", route: "hiking", name: "x" })).toBe(false);
    expect(isHikingRoute({ type: "route", route: "hiking", network: "lwn" })).toBe(false);
    expect(isHikingRoute({ type: "route", route: "hiking", network: "lwn", name: "x", state: "proposed" })).toBe(false);
  });
  it("leaves out legs of node networks", () => {
    expect(isHikingRoute({ type: "route", route: "hiking", network: "lwn", name: "12-34", "network:type": "node_network" })).toBe(false);
    expect(isHikingRoute({ type: "route", route: "hiking", network: "lwn", name: "x", "network:type": "basic_network" })).toBe(false);
  });
  it("puts a short ref in front unless the name already has it", () => {
    expect(osmName({ name: "Kungsleden" })).toBe("Kungsleden");
    expect(osmName({ ref: "GR 20", name: "Fra li monti" })).toBe("GR 20 Fra li monti");
    expect(osmName({ ref: "E1", name: "E1 Nordsee" })).toBe("E1 Nordsee");
    expect(osmName({ ref: "GR 10" })).toBe("GR 10");
  });
});
