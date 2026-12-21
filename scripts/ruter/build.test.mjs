import { describe, expect, it } from "vitest";
import { crossBorderKeep, diffRoutes, routeHash, zoomFilter } from "./build.mjs";
import { routeElevation } from "./elevation.mjs";

describe("cross-border routes", () => {
  it("keeps the longest copy", () => {
    const seen = new Map([["osm-r1", [{ country: "ch", lengthKm: 0.2, complete: false }, { country: "de", lengthKm: 80, complete: true }]]]);
    expect([...crossBorderKeep(seen)]).toEqual(["de/osm-r1"]);
  });
  it("keeps real sections of an incomplete international route in each country", () => {
    const seen = new Map([["osm-r2", [
      { country: "de", lengthKm: 900, complete: false },
      { country: "at", lengthKm: 300, complete: false },
      { country: "ch", lengthKm: 3, complete: false },
    ]]]);
    expect([...crossBorderKeep(seen)].sort()).toEqual(["at/osm-r2", "de/osm-r2"]);
  });
  it("breaks a tie by the country order", () => {
    const seen = new Map([["osm-r3", [{ country: "se", lengthKm: 10, complete: true }, { country: "de", lengthKm: 10, complete: true }]]]);
    expect([...crossBorderKeep(seen)]).toEqual(["de/osm-r3"]);
  });
});

describe("change detection", () => {
  const route = (id, name, source = "OpenStreetMap") => ({ id, name, source, lines: [[[10, 56], [10.1, 56]]], updatedAt: null });

  it("counts added, changed and removed routes", () => {
    const a = route("a", "A"), b = route("b", "B");
    const previous = { a: [routeHash(a), "2026-01-01"], b: ["old", "2026-01-01"], gone: ["x", "2026-01-01"] };
    const c = route("c", "C");
    const diff = diffRoutes([a, b, c], previous, "2026-12-21");
    expect([diff.added, diff.changed, diff.removed]).toEqual([1, 1, ["gone"]]);
  });
  it("keeps the old date of an unchanged OSM route and dates a changed one today", () => {
    const a = route("a", "A"), b = route("b", "B");
    diffRoutes([a, b], { a: [routeHash(a), "2026-01-01"], b: ["old", "2026-01-01"] }, "2026-12-21");
    expect(a.updatedAt).toBe("2026-01-01");
    expect(b.updatedAt).toBe("2026-12-21");
  });
  it("keeps GeoFA's own date", () => {
    const g = { ...route("g", "G", "GeoFA"), updatedAt: "2025-05-05" };
    diffRoutes([g], {}, "2026-12-21");
    expect(g.updatedAt).toBe("2025-05-05");
  });
  it("ignores the date in the hash", () => {
    expect(routeHash({ ...route("a", "A"), updatedAt: "x" })).toBe(routeHash({ ...route("a", "A"), updatedAt: "y" }));
  });
});

describe("route elevation", () => {
  const line = [[[10, 56], [10.02, 56]]];
  it("computes climb and a profile from sampled heights", async () => {
    const heights = async (pts) => pts.map((p) => (p.lng - 10) * 5000); // 0 -> 100 m
    const elev = await routeElevation(line, heights);
    expect(elev.ascentM).toBeGreaterThanOrEqual(95);
    expect(elev.descentM).toBe(0);
    expect(elev.profile[0]).toEqual([0, 0]);
    expect(elev.profile.at(-1)[1]).toBe(100);
  });
  it("gives up when the terrain model has too many holes", async () => {
    const heights = async (pts) => pts.map((_, i) => (i % 3 ? NaN : 10));
    expect(await routeElevation(line, heights)).toBeNull();
  });
});

describe("tile zoom filter", () => {
  it("shows international routes from zoom 3 and local ones from zoom 9", () => {
    const f = JSON.parse(zoomFilter()).ruter;
    expect(f[0]).toBe("any");
    expect(f[1]).toEqual(["all", ["==", "net", 0], [">=", "$zoom", 3]]);
    expect(f[4]).toEqual(["all", ["==", "net", 3], [">=", "$zoom", 9]]);
  });
});
