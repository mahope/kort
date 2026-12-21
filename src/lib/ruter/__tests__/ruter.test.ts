import { describe, expect, it } from "vitest";
import { gzipSync } from "node:zlib";
// The pipeline writes the index; the app must read exactly what it writes.
import { buildIndex, finishRoute } from "../../../../scripts/ruter/model.mjs";
import { isGzip, parseIndex, printCredit, parseRouteFeature, parseRouteKey, type RouteSummary } from "../catalogue";
import { countriesNear, distanceToBboxKm, DEFAULT_FILTERS, filterRoutes, formatKm, normalize } from "../filter";
import { routePreview, worldPx } from "../preview";
import { profileData, routeNotes, summaryLine } from "../present";
import { bboxGroundSize, routePrintFit } from "../actions";
import { deserializeState, serializeState } from "@/lib/url/urlState";

const GEOFA_ID = "geofa-3d34101c-fb51-11f0-a086-878253644a9c";

function route(over: Partial<Parameters<typeof finishRoute>[0]> = {}) {
  return finishRoute({
    id: GEOFA_ID,
    name: "Søstien",
    kind: "hiking",
    network: "local",
    country: "dk",
    lines: [[[9.5, 56.1], [9.52, 56.1], [9.52, 56.12], [9.5, 56.1005]]],
    source: "GeoFA",
    sourceUrl: "https://www.geodanmark.dk/home/vejledninger/geofa/",
    owner: "Silkeborg Kommune",
    ...over,
  });
}

describe("index written by the pipeline, read by the app", () => {
  const index = buildIndex("dk", [route(), route({ id: "osm-r5", name: "Ådalsstien", kind: "mtb", owner: null, ascentM: 120 })], "2026-12-21");

  it("reads every field", () => {
    const [a, b] = parseIndex(index);
    expect(a).toMatchObject({ key: `dk/${GEOFA_ID}`, name: "Søstien", kind: "hiking", network: "local", loop: true, owner: "Silkeborg Kommune", ascentM: null, lng: 9.5, lat: 56.1 });
    expect(b).toMatchObject({ key: "dk/osm-r5", kind: "mtb", owner: null, ascentM: 120, loop: true });
    expect(a.bbox).toEqual([9.5, 56.1, 9.52, 56.12]);
  });
  it("skips rows with unknown kinds or ids and refuses other format versions", () => {
    const bad = { ...index, routes: [...index.routes, ["x", "x", "x", 0, 0, 1, null, 0, 0, 0, [0, 0, 0, 0], -1], [GEOFA_ID, "s", "n", 99, 0, 1, null, 0, 0, 0, [0, 0, 0, 0], -1]] };
    expect(parseIndex(bad)).toHaveLength(2);
    expect(() => parseIndex({ ...index, v: 2 })).toThrow();
  });
  it("recognises gzip", () => {
    expect(isGzip(new Uint8Array(gzipSync("{}")))).toBe(true);
    expect(isGzip(new TextEncoder().encode("{}"))).toBe(false);
  });
});

describe("route keys", () => {
  it("accepts GeoFA and OSM ids with a country", () => {
    expect(parseRouteKey(`dk/${GEOFA_ID}`)).toEqual({ country: "dk", id: GEOFA_ID });
    expect(parseRouteKey("se/osm-r123")).toEqual({ country: "se", id: "osm-r123" });
  });
  it("refuses anything else (no path tricks into the GPX route)", () => {
    for (const bad of ["dk", "dk/osm-r1/x", "../osm-r1", "dk/../../etc", "DK/osm-r1", "dk/osm-rx", "dk/geofa-123"]) expect(parseRouteKey(bad)).toBeNull();
  });
  it("round-trips ?rute= and drops invalid values", () => {
    expect(deserializeState(serializeState({ route: "se/osm-r42" })).route).toBe("se/osm-r42");
    expect(deserializeState("?rute=../x").route).toBeUndefined();
    expect(serializeState({ route: "nope" })).not.toContain("rute");
  });
});

describe("route file", () => {
  it("reads a feature and refuses other versions", () => {
    const f = { type: "Feature" as const, properties: { v: 1, id: GEOFA_ID, name: "Søstien" }, geometry: { type: "LineString" as const, coordinates: [[9.5, 56.1], [9.6, 56.1]] } };
    expect(parseRouteFeature("dk", f)).toMatchObject({ key: `dk/${GEOFA_ID}`, name: "Søstien" });
    expect(() => parseRouteFeature("dk", { ...f, properties: { ...f.properties, v: 9 } })).toThrow();
  });
});

const summary = (over: Partial<RouteSummary>): RouteSummary => ({
  key: "dk/osm-r1", country: "dk", id: "osm-r1", slug: "x-r1", name: "X", kind: "hiking", network: "local",
  lengthKm: 10, ascentM: null, loop: false, lng: 9.5, lat: 56.1, bbox: [9.5, 56.1, 9.6, 56.2], owner: null, ...over,
});

describe("filtering", () => {
  const routes = [
    summary({ key: "dk/osm-r1", name: "Himmelbjergruten", lengthKm: 12, loop: true, bbox: [9.68, 56.1, 9.7, 56.12], owner: "Skanderborg Kommune" }),
    summary({ key: "dk/osm-r2", name: "Gudenåstien", lengthKm: 40, bbox: [9.4, 56.1, 9.6, 56.3], ascentM: 300 }),
    summary({ key: "dk/osm-r3", name: "Søsti", lengthKm: 3, loop: true, kind: "running", bbox: [12.5, 55.6, 12.6, 55.7] }),
    summary({ key: "se/osm-r4", country: "se", name: "Kungsleden", lengthKm: 440, bbox: [13, 63, 19, 68.4], ascentM: 4000 }),
  ];
  const silkeborg: [number, number] = [9.55, 56.17];
  const run = (f: Partial<typeof DEFAULT_FILTERS>) => filterRoutes(routes, { ...DEFAULT_FILTERS, ...f }, silkeborg).hits.map((h) => h.name);

  it("lists hiking routes nearest the map centre first", () => {
    expect(run({})).toEqual(["Gudenåstien", "Himmelbjergruten", "Kungsleden"]);
  });
  it("filters by kind, length, loop, climb and country", () => {
    expect(run({ kind: "running" })).toEqual(["Søsti"]);
    expect(run({ kind: "all", length: "short" })).toEqual(["Søsti"]);
    expect(run({ length: "medium" })).toEqual(["Himmelbjergruten"]);
    expect(run({ loopOnly: true })).toEqual(["Himmelbjergruten"]);
    expect(run({ climb: "hilly" })).toEqual(["Gudenåstien"]);
    expect(run({ country: "se" })).toEqual(["Kungsleden"]);
  });
  it("hides routes without climb data when a climb band is chosen", () => {
    expect(run({ climb: "flat" })).toEqual([]);
  });
  it("searches names and owners without caring about case or æøå spelling", () => {
    expect(run({ query: "gudenaa" })).toEqual(["Gudenåstien"]);
    expect(run({ query: "GUDENÅ" })).toEqual(["Gudenåstien"]);
    expect(run({ query: "skanderborg" })).toEqual(["Himmelbjergruten"]);
    expect(run({ query: "kungsleden himmel" })).toEqual([]);
  });
  it("ranks names starting with the search first", () => {
    const r = [summary({ key: "dk/osm-r8", name: "Rundt om Kungsleden", bbox: [9.5, 56.1, 9.6, 56.2] }), routes[3]];
    expect(filterRoutes(r, { ...DEFAULT_FILTERS, query: "kungs" }, silkeborg).hits.map((h) => h.name)).toEqual(["Kungsleden", "Rundt om Kungsleden"]);
  });
  it("reports the total beyond the limit", () => {
    const many = Array.from({ length: 60 }, (_, i) => summary({ key: `dk/osm-r${i}`, name: `R${i}` }));
    const { hits, total } = filterRoutes(many, DEFAULT_FILTERS, silkeborg, 40);
    expect([hits.length, total]).toEqual([40, 60]);
  });
  it("measures distance to the box, zero inside", () => {
    expect(distanceToBboxKm(9.55, 56.15, [9.5, 56.1, 9.6, 56.2])).toBe(0);
    expect(distanceToBboxKm(9.55, 56.3, [9.5, 56.1, 9.6, 56.2])).toBeCloseTo(11.1, 0);
  });
  it("finds the countries near the map centre", () => {
    const c = { dk: { bbox: [8, 54.5, 15.2, 57.8] as [number, number, number, number] }, se: { bbox: [11, 55.3, 24.2, 69] as [number, number, number, number] } };
    expect(countriesNear(c, 9.5, 56.1)).toEqual(["dk"]);
    expect(countriesNear(c, 12.6, 55.7)).toEqual(["dk", "se"]);
  });
  it("normalises and formats like Danish text", () => {
    expect(normalize("  Ærø  Rundt ")).toBe("aeroe rundt");
    expect(formatKm(12.34)).toBe("12,3 km");
    expect(formatKm(1234)).toBe("1.234 km");
  });
});

describe("presentation", () => {
  it("summarises a result in one line", () => {
    expect(summaryLine(summary({ lengthKm: 7.5, loop: true, owner: "Silkeborg Kommune", ascentM: 80 }), 3.2)).toBe("7,5 km · rundtur · ↑ 80 m · Silkeborg Kommune · 3,2 km væk");
    expect(summaryLine(summary({ country: "se" }))).toBe("10 km · Sverige");
  });
  it("turns the route profile into chart data", () => {
    const p = profileData({ profile: [[0, 10], [1.5, 40], [3, 20]], ascentM: 30, descentM: 20 });
    expect(p).toMatchObject({ distanceM: 3000, minEle: 10, maxEle: 40, ascentM: 30 });
    expect(p?.points[1]).toEqual({ dist: 1500, ele: 40 });
    expect(profileData({ profile: null, ascentM: null, descentM: null })).toBeNull();
  });
  it("explains pieces and parts outside the country", () => {
    expect(routeNotes({ complete: false, gaps: 2, country: "de" } as never)).toEqual([
      "Kun den del af ruten, der ligger i Tyskland, er med.",
      "Ruten er 3 stykker i kildens data, så der kan mangle en forbindelse mellem dem.",
    ]);
  });
});

describe("print fit", () => {
  it("picks the most detailed scale that fits and the orientation of the route", () => {
    // About 8 km east-west, 2 km north-south near Silkeborg.
    const bbox: [number, number, number, number] = [9.5, 56.1, 9.63, 56.118];
    expect(bboxGroundSize(bbox).widthM).toBeCloseTo(8070, -2);
    expect(routePrintFit(bbox, "A4")).toEqual({ scale: 50000, orientation: "landscape" });
    expect(routePrintFit(bbox, "A3")).toEqual({ scale: 25000, orientation: "landscape" });
    expect(routePrintFit([9.5, 56.1, 9.51, 56.11], "A4")).toEqual({ scale: 10000, orientation: "portrait" });
  });
  it("falls back to the smallest preset scale for very long trails", () => {
    expect(routePrintFit([5, 45, 20, 70], "A4").scale).toBe(500000);
  });
  it("drops URLs from the credit for the PDF margin", () => {
    expect(printCredit("Rute: GeoFA, @geodanmark, Silkeborg Kommune, CC BY 4.0 (https://www.geodanmark.dk/x/)")).toBe("Rute: GeoFA, @geodanmark, Silkeborg Kommune, CC BY 4.0");
  });
});

describe("static map preview", () => {
  it("projects like Web Mercator", () => {
    expect(worldPx(0, 0, 0)).toEqual([128, 128]);
    expect(worldPx(180, 0, 1)[0]).toBe(512);
  });
  it("uses DTK25 tiles in Denmark when zoomed in and OSM otherwise", () => {
    const dk = routePreview([9.5, 56.1, 9.52, 56.12], [[[9.5, 56.1], [9.52, 56.12]]]);
    expect(dk.credit).toBe("kds");
    expect(dk.tiles[0].href).toMatch(/^\/api\/tiles\/dtk25\/\d+\/\d+\/\d+\.jpg$/);
    const se = routePreview([13, 63, 19, 68.4], [[[13, 63], [19, 68.4]]]);
    expect(se.credit).toBe("osm");
    expect(se.tiles[0].href).toMatch(/^https:\/\/tile\.openstreetmap\.org\//);
  });
  it("covers the whole picture with tiles and keeps the route inside it", () => {
    const p = routePreview([9.5, 56.1, 9.52, 56.12], [[[9.5, 56.1], [9.52, 56.12]]]);
    const xs = p.tiles.map((t) => t.x), ys = p.tiles.map((t) => t.y);
    expect(Math.min(...xs)).toBeLessThanOrEqual(p.x);
    expect(Math.max(...xs) + 256).toBeGreaterThanOrEqual(p.x + p.width);
    expect(Math.min(...ys)).toBeLessThanOrEqual(p.y);
    expect(Math.max(...ys) + 256).toBeGreaterThanOrEqual(p.y + p.height);
    expect(p.start[0]).toBeGreaterThan(p.x);
    expect(p.start[0]).toBeLessThan(p.x + p.width);
  });
});
