import { describe, expect, it } from "vitest";
import { gunzipSync, gzipSync } from "node:zlib";
import {
  buildIndex, climb, cleanLines, distanceM, finishRoute, isLoop, lengthKm, plainText, profileOf,
  routeFeature, routeGpx, routeSlug, samplePoints, simplifyLine, slugify, INDEX_FIELDS, KINDS,
} from "./model.mjs";

// About 1 km east-west at 56° N is 0.01607°.
const KM_LNG = 1 / (111.32 * Math.cos((56 * Math.PI) / 180));

describe("length", () => {
  it("measures a 1 km line at 56° N", () => {
    expect(distanceM([10, 56], [10 + KM_LNG, 56])).toBeCloseTo(1000, -1);
    expect(lengthKm([[[10, 56], [10 + KM_LNG, 56], [10 + 2 * KM_LNG, 56]]])).toBe(2);
  });

  it("adds separate pieces but not the gap between them", () => {
    const a = [[10, 56], [10 + KM_LNG, 56]];
    const b = [[10 + 5 * KM_LNG, 56], [10 + 6 * KM_LNG, 56]];
    expect(lengthKm([a, b])).toBe(2);
  });
});

describe("loop detection", () => {
  const square = [[10, 56], [10.02, 56], [10.02, 56.01], [10, 56.01], [10, 56.0005]];
  it("is a loop when one line ends near its start", () => {
    expect(isLoop([square])).toBe(true);
  });
  it("is not a loop when the line ends far away", () => {
    expect(isLoop([square.slice(0, 3)])).toBe(false);
  });
  it("is not a loop when the route is in pieces", () => {
    expect(isLoop([square.slice(0, 3), square.slice(2)])).toBe(false);
  });
  it("a tiny line ending at its start is not a loop", () => {
    expect(isLoop([[[10, 56], [10.0001, 56], [10, 56]]])).toBe(false);
  });
  it("lets the source decide when it says", () => {
    expect(isLoop([square.slice(0, 3)], true)).toBe(true);
    expect(isLoop([square], false)).toBe(false);
  });
});

describe("simplifyLine", () => {
  it("drops points within the tolerance and keeps the corners", () => {
    const line = [[10, 56], [10.005, 56.000001], [10.01, 56], [10.01, 56.01]];
    expect(simplifyLine(line, 2)).toEqual([[10, 56], [10.01, 56], [10.01, 56.01]]);
  });
  it("keeps a point farther away than the tolerance", () => {
    const line = [[10, 56], [10.005, 56.001], [10.01, 56]];
    expect(simplifyLine(line, 2)).toHaveLength(3);
  });
});

describe("cleanLines", () => {
  it("rounds, drops repeated points and one-point lines", () => {
    expect(cleanLines([[[10.000001, 56.000001], [10.000002, 56.000002], [10.1, 56.1]], [[11, 57]]])).toEqual([[[10, 56], [10.1, 56.1]]]);
  });
});

describe("slugs", () => {
  it("spells out Danish and German letters", () => {
    expect(slugify("Hærvejen ved Øster Ålum")).toBe("haervejen-ved-oester-aalum");
    expect(slugify("Rennsteig – Höhenweg über Großen Beerberg")).toBe("rennsteig-hoehenweg-ueber-grossen-beerberg");
  });
  it("strips other accents and punctuation", () => {
    expect(slugify("Tour du Val de Bagnes (étape 1)")).toBe("tour-du-val-de-bagnes-etape-1");
    expect(slugify("Kungsleden: Abisko–Nikkaluokta")).toBe("kungsleden-abisko-nikkaluokta");
  });
  it("never returns an empty slug and caps the length", () => {
    expect(slugify("!!!")).toBe("rute");
    expect(slugify("a".repeat(100))).toHaveLength(60);
  });
  it("adds a stable piece of the id", () => {
    expect(routeSlug("Gudenåstien", "geofa-3d34101c-fb51-11f0-a086-878253644a9c")).toBe("gudenaastien-3d34101c");
    expect(routeSlug("Kungsleden", "osm-r123")).toBe("kungsleden-r123");
  });
});

describe("plainText", () => {
  it("removes HTML and entities", () => {
    expect(plainText("<p>Skov&amp;sø</p><p>og&nbsp;eng</p>")).toBe("Skov&sø og eng");
  });
  it("returns null for empty text", () => {
    expect(plainText("<p> </p>")).toBeNull();
    expect(plainText(null)).toBeNull();
  });
  it("cuts long text at a word", () => {
    const out = plainText("ord ".repeat(400), 100);
    expect(out.length).toBeLessThanOrEqual(102);
    expect(out.endsWith(" …")).toBe(true);
  });
});

describe("climb", () => {
  it("counts climbs and descents above the threshold", () => {
    expect(climb([10, 20, 15, 30, 5])).toEqual({ ascentM: 25, descentM: 30 });
  });
  it("ignores noise below the threshold", () => {
    expect(climb([10, 11, 10, 11, 10, 11, 10])).toEqual({ ascentM: 0, descentM: 0 });
  });
  it("skips missing values", () => {
    expect(climb([NaN, 10, NaN, 20])).toEqual({ ascentM: 10, descentM: 0 });
  });
});

describe("samplePoints and profile", () => {
  it("samples evenly and ends at the last point", () => {
    const pts = samplePoints([[[10, 56], [10 + KM_LNG, 56]]], 250);
    const end = distanceM([10, 56], [10 + KM_LNG, 56]);
    expect(pts.map((p) => Math.round(p.km * 1000))).toEqual([0, 250, 500, 750, Math.round(end)]);
  });
  it("continues the distance across a gap without counting the gap", () => {
    const pts = samplePoints([[[10, 56], [10 + KM_LNG, 56]], [[11, 56], [11 + KM_LNG, 56]]], 500);
    expect(pts.map((p) => Math.round(p.km * 10) / 10)).toEqual([0, 0.5, 1, 1, 1.5, 2]);
  });
  it("thins a long profile and keeps the last point", () => {
    const samples = Array.from({ length: 1001 }, (_, i) => ({ km: i / 100 }));
    const ele = samples.map((_, i) => i);
    const profile = profileOf(samples, ele, 200);
    expect(profile.length).toBeLessThanOrEqual(202);
    expect(profile.at(-1)).toEqual([10, 1000]);
  });
});

const raw = {
  id: "osm-r42",
  name: "Testvej",
  kind: "hiking",
  network: "regional",
  country: "de",
  lines: [[[10, 56], [10 + KM_LNG, 56], [10 + KM_LNG, 56.01]]],
  source: "OpenStreetMap",
  sourceUrl: "https://www.openstreetmap.org/relation/42",
};

describe("finishRoute", () => {
  it("fills in the computed fields", () => {
    const r = finishRoute(raw);
    expect(r).toMatchObject({ id: "osm-r42", slug: "testvej-r42", lengthKm: 2.1, loop: false, start: [10, 56], gaps: 0, complete: true, ascentM: null });
    expect(r.bbox[0]).toBe(10);
    expect(r.bbox[3]).toBeCloseTo(56.01, 5);
  });
  it("rejects routes without a name or a line", () => {
    expect(finishRoute({ ...raw, name: "" })).toBeNull();
    expect(finishRoute({ ...raw, lines: [[[10, 56]]] })).toBeNull();
  });
});

describe("index format", () => {
  const a = finishRoute(raw);
  const b = finishRoute({ ...raw, id: "osm-r7", name: "Ådalen", owner: "Wanderverein", kind: "hiking", ascentM: 300 });
  const index = buildIndex("de", [a, b], "2026-12-21T00:00:00Z");

  it("lists fields once and one row per route, sorted by name", () => {
    expect(index.fields).toEqual(INDEX_FIELDS);
    expect(index.routes.map((r) => r[2])).toEqual(["Testvej", "Ådalen"]);
  });
  it("codes kind, network and owner by position", () => {
    const row = index.routes[1];
    const get = (f) => row[INDEX_FIELDS.indexOf(f)];
    expect(KINDS[get("kind")]).toBe("hiking");
    expect(index.networks[get("network")]).toBe("regional");
    expect(index.owners[get("owner")]).toBe("Wanderverein");
    expect(get("ascentM")).toBe(300);
    expect(get("loop")).toBe(0);
    expect(index.routes[0][INDEX_FIELDS.indexOf("owner")]).toBe(-1);
  });
  it("survives gzip unchanged", () => {
    expect(JSON.parse(gunzipSync(gzipSync(JSON.stringify(index))).toString())).toEqual(index);
  });
});

describe("route files", () => {
  const r = finishRoute({ ...raw, name: "Sti <A & B>", description: "Fin \"tur\"", lines: [raw.lines[0], [[11, 56], [11.01, 56]]] });
  it("writes a MultiLineString feature for a route in pieces", () => {
    const f = routeFeature(r, "Rute: kilde", [[0, 10]]);
    expect(f.geometry.type).toBe("MultiLineString");
    expect(f.properties).toMatchObject({ v: 1, credit: "Rute: kilde", profile: [[0, 10]], gaps: 1 });
    expect(f.properties.lines).toBeUndefined();
  });
  it("writes escaped GPX with one segment per piece", () => {
    const gpx = routeGpx(r, "Rute: kilde");
    expect(gpx).toContain("<name>Sti &lt;A &amp; B&gt;</name>");
    expect(gpx).toContain("<desc>Fin &quot;tur&quot;</desc>");
    expect(gpx.match(/<trkseg>/g)).toHaveLength(2);
    expect(gpx).toContain('<trkpt lat="56" lon="10"/>');
  });
});
