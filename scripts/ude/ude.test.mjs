// @vitest-environment node
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { manifestFor, mergeKinds, readOsm, serialise } from "./build.mjs";
import { kindQueries } from "./geofa.mjs";
import { KIND_IDS, UDE_KINDS, osmKind } from "./kinds.mjs";
import { areaM2, fromGeofa, fromOsm, geofaSeason, mergeWithOsm, shortDescription, tidyGeometry } from "./normalise.mjs";

// A GeoFA point row as the SQL API returns it (padded text, MultiPoint, ISO timestamps).
const SHELTER_ROW = {
  objekt_id: "5ba29f66-ea29-11f0-b2b1-4169a6124683",
  navn: "Shelter ved Mossø                     ",
  beskrivels: "To shelters og bålplads. Kontakt skovfogeden på 12 34 56 78 eller skov@example.dk.   ",
  link: "https://naturstyrelsen.dk/shelter   ",
  cvr_navn: "Naturstyrelsen",
  saeson_k: 2,
  saeson_st: "0001-04-01",
  saeson_sl: "0001-10-31",
  systid_fra: "2026-01-07T08:25:26.666Z",
  geometri: { type: "MultiPoint", coordinates: [[9.8512345678, 56.8012345678]] },
};

const shelter = (id, lng, lat, source = "GeoFA") => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [lng, lat] },
  properties: { id, kind: "shelter", source },
});

describe("GeoFA rows", () => {
  test("become the small schema, without contact details", () => {
    const f = fromGeofa(SHELTER_ROW, "shelter");
    expect(f.geometry).toEqual({ type: "Point", coordinates: [9.85123, 56.80123] });
    expect(f.properties).toEqual({
      id: "geofa:5ba29f66-ea29-11f0-b2b1-4169a6124683",
      kind: "shelter",
      name: "Shelter ved Mossø",
      description: "To shelters og bålplads. Kontakt skovfogeden på eller",
      source: "GeoFA, Naturstyrelsen",
      url: "https://naturstyrelsen.dk/shelter",
      updatedAt: "2026-01-07",
      season: "04-01/10-31",
    });
    expect(JSON.stringify(f)).not.toMatch(/12 34|example\.dk/);
  });

  test("blank text, bad links and missing geometry are dropped", () => {
    const f = fromGeofa({ ...SHELTER_ROW, navn: "   ", beskrivels: "  ", link: "javascript:alert(1)", saeson_k: 1 }, "shelter");
    expect(f.properties.name).toBeUndefined();
    expect(f.properties.description).toBeUndefined();
    expect(f.properties.url).toBeUndefined();
    expect(f.properties.season).toBeUndefined();
    expect(fromGeofa({ ...SHELTER_ROW, geometri: null }, "shelter")).toBeNull();
    // GeoFA has rows whose authority is the text "Nan".
    expect(fromGeofa({ ...SHELTER_ROW, cvr_navn: "Nan" }, "shelter").properties.source).toBe("GeoFA");
  });

  test("season only for 'sæsonåbent' with both dates", () => {
    expect(geofaSeason({ saeson_k: 2, saeson_st: "0001-05-01", saeson_sl: "0001-09-30" })).toBe("05-01/09-30");
    // Helårsåbent with dates filled in anyway: open all year.
    expect(geofaSeason({ saeson_k: 1, saeson_st: "0001-05-01", saeson_sl: "0001-09-30" })).toBeUndefined();
    expect(geofaSeason({ saeson_k: 2, saeson_st: null, saeson_sl: "0001-09-30" })).toBeUndefined();
  });

  test("descriptions are cut at a word with an ellipsis", () => {
    const long = "Ord ".repeat(80);
    const d = shortDescription(long);
    expect(d.length).toBeLessThanOrEqual(161);
    expect(d.endsWith("…")).toBe(true);
    expect(shortDescription("Ring +4540345601 ved ankomst")).toBe("Ring ved ankomst");
    expect(shortDescription("Plads til 10 personer og 2 telte")).toBe("Plads til 10 personer og 2 telte");
  });

  test("single polygons are unwrapped, multipolygons kept", () => {
    const sq = [[[0, 0], [1, 0], [1, 1], [0, 0]]];
    expect(tidyGeometry({ type: "MultiPolygon", coordinates: [sq] }).type).toBe("Polygon");
    expect(tidyGeometry({ type: "MultiPolygon", coordinates: [sq, sq] }).type).toBe("MultiPolygon");
  });

  test("queries ask only for current, public objects, and the state areas only from Naturstyrelsen", () => {
    const state = UDE_KINDS.find((k) => k.id === "statsnatur");
    const [q] = kindQueries(state);
    expect(q).toContain("fkg.t_5801_fac_fl");
    expect(q).toContain("statuskode = 3 and off_kode = 1");
    expect(q).toContain("facil_ty_k in (2041)");
    expect(q).toContain("cvr_navn = 'Naturstyrelsen'");
    expect(q).toContain("st_simplifypreservetopology");
    const parking = kindQueries(UDE_KINDS.find((k) => k.id === "parkering"));
    expect(parking).toHaveLength(2);
    expect(parking[1]).toContain("st_pointonsurface");
    // Military has no GeoFA source.
    expect(kindQueries(UDE_KINDS.find((k) => k.id === "militaer"))).toEqual([]);
  });
});

describe("OpenStreetMap features", () => {
  test("are sorted into kinds by their tags", () => {
    expect(osmKind({ amenity: "shelter", shelter_type: "lean_to" })?.id).toBe("shelter");
    expect(osmKind({ tourism: "camp_site", shelter_type: "lean_to" })?.id).toBe("shelter");
    // Bus stops and picnic roofs are not shelters to sleep in.
    expect(osmKind({ amenity: "shelter", shelter_type: "public_transport" })).toBeUndefined();
    expect(osmKind({ amenity: "shelter", shelter_type: "picnic_shelter" })).toBeUndefined();
    expect(osmKind({ leisure: "firepit" })?.id).toBe("baalplads");
    expect(osmKind({ tourism: "camp_site", camp_site: "basic" })?.id).toBe("lejrplads");
    // Commercial campsites are not primitive overnight sites.
    expect(osmKind({ tourism: "camp_site", camp_site: "serviced" })).toBeUndefined();
    expect(osmKind({ amenity: "drinking_water" })?.id).toBe("drikkevand");
    expect(osmKind({ leisure: "dog_park" })?.id).toBe("hundeskov");
    expect(osmKind({ landuse: "military", military: "range" })?.id).toBe("militaer");
  });

  test("private facilities are left out, ids and links point at OSM", () => {
    const node = { properties: { osm_id: "123", leisure: "firepit", name: "Bålsted" }, geometry: { type: "Point", coordinates: [9, 56] } };
    expect(fromOsm(node, "2026-12-21").properties).toEqual({
      id: "osm:node/123",
      kind: "baalplads",
      name: "Bålsted",
      source: "OpenStreetMap",
      url: "https://www.openstreetmap.org/node/123",
      updatedAt: "2026-12-21",
    });
    expect(fromOsm({ ...node, properties: { ...node.properties, access: "private" } }, "x")).toBeNull();
    expect(fromOsm({ ...node, properties: { ...node.properties, access: "customers" } }, "x")).toBeNull();
  });

  test("military areas get a plain name for the kind of area", () => {
    const area = {
      properties: { osm_way_id: "9", landuse: "military", military: "range" },
      geometry: { type: "Polygon", coordinates: [[[9, 56], [9.01, 56], [9.01, 56.01], [9, 56]]] },
    };
    expect(fromOsm(area, "d").properties.name).toBe("Skydeterræn");
    expect(fromOsm(area, "d").properties.id).toBe("osm:way/9");
  });

  test("readOsm keeps areas only for area kinds and drops small military plots", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ude-osm-"));
    try {
      const big = [[[9, 56], [9.02, 56], [9.02, 56.02], [9, 56.02], [9, 56]]]; // about 2.6 km²
      const small = [[[9, 56], [9.0005, 56], [9.0005, 56.0005], [9, 56]]]; // under 1 ha
      const line = (props, geometry) => JSON.stringify({ type: "Feature", properties: props, geometry });
      await writeFile(join(dir, "osm-points.geojsonl"), line({ osm_id: "1", leisure: "firepit" }, { type: "Point", coordinates: [9, 56] }) + "\n");
      await writeFile(join(dir, "osm-areas-as-points.geojsonl"), line({ osm_way_id: "2", amenity: "shelter", shelter_type: "lean_to" }, { type: "Point", coordinates: [9.1, 56] }) + "\n");
      await writeFile(
        join(dir, "osm-areas.geojsonl"),
        [
          line({ osm_way_id: "3", landuse: "military" }, { type: "Polygon", coordinates: big }),
          line({ osm_way_id: "4", landuse: "military" }, { type: "Polygon", coordinates: small }),
          line({ osm_way_id: "5", leisure: "dog_park" }, { type: "Polygon", coordinates: small }),
        ].join("\n") + "\n"
      );
      const osm = await readOsm(dir, "2026-12-21");
      expect(osm.baalplads.map((f) => f.properties.id)).toEqual(["osm:node/1"]);
      expect(osm.shelter.map((f) => f.properties.id)).toEqual(["osm:way/2"]);
      expect(osm.militaer.map((f) => f.properties.id)).toEqual(["osm:way/3"]);
      expect(osm.hundeskov.map((f) => f.properties.id)).toEqual(["osm:way/5"]);
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});

describe("merging", () => {
  test("an OSM feature near a GeoFA one of the same kind is a duplicate", () => {
    const official = [shelter("geofa:a", 9.85, 56.8)];
    const near = shelter("osm:node/1", 9.8505, 56.8002, "OpenStreetMap"); // about 40 m away
    const far = shelter("osm:node/2", 9.86, 56.8, "OpenStreetMap"); // about 610 m away
    const merged = mergeWithOsm(official, [near, far], 75);
    expect(merged.features.map((f) => f.properties.id)).toEqual(["geofa:a", "osm:node/2"]);
    expect(merged.dropped).toBe(1);
  });

  test("duplicates are found across grid cells", () => {
    // 0.01° cell edge between the two points.
    const official = [shelter("geofa:a", 9.8599, 56.8)];
    const merged = mergeWithOsm(official, [shelter("osm:node/1", 9.8601, 56.8, "OpenStreetMap")], 75);
    expect(merged.added).toBe(0);
  });

  test("kinds without OSM keep GeoFA only; military is OSM only", () => {
    const merged = mergeKinds(
      { toilet: [shelter("geofa:t", 9, 56)], shelter: [] },
      { toilet: [shelter("osm:node/9", 9, 56, "OpenStreetMap")], militaer: [shelter("osm:way/1", 9, 56, "OpenStreetMap")] }
    );
    expect(merged.toilet.features).toHaveLength(1);
    expect(merged.militaer).toMatchObject({ geofa: 0, osm: 1 });
    expect(Object.keys(merged)).toEqual(KIND_IDS);
  });
});

describe("output", () => {
  test("is sorted by id, so an unchanged source gives the same bytes", () => {
    const a = serialise([shelter("osm:node/2", 1, 1), shelter("geofa:b", 2, 2)]);
    const b = serialise([shelter("geofa:b", 2, 2), shelter("osm:node/2", 1, 1)]);
    expect(a).toBe(b);
    expect(JSON.parse(a).features[0].properties.id).toBe("geofa:b");
  });

  test("the manifest lists every kind with file, hash, counts and the closure notes", () => {
    const merged = mergeKinds({}, {});
    const files = Object.fromEntries(KIND_IDS.map((id) => [id, { file: `${id}.geojson`, bytes: 10, sha256: "x" }]));
    const m = manifestFor(merged, files, { generatedAt: "2026-12-21T00:00:00Z", geofaDate: "2026-12-21", osmDate: "2026-12-20" });
    expect(m.schema).toBe(1);
    expect(m.kinds.map((k) => k.id)).toEqual(KIND_IDS);
    expect(m.sources.geofa.licence).toBe("CC BY 4.0");
    expect(m.sources.osm.licence).toBe("ODbL 1.0");
    expect(m.kinds.find((k) => k.id === "statsnatur").rule).toMatch(/uden for stierne/);
    expect(m.kinds.find((k) => k.id === "militaer").infoUrl).toMatch(/^https:\/\/www\.forsvaret\.dk\//);
    expect(m.closures.hunting).toMatch(/lukkes ikke/);
  });
});

test("area in square metres is about right in Denmark", () => {
  // 0.01° x 0.01° at 56° N: about 1113 m x 622 m.
  const a = areaM2({ type: "Polygon", coordinates: [[[9, 56], [9.01, 56], [9.01, 56.01], [9, 56.01], [9, 56]]] });
  expect(a).toBeGreaterThan(680_000);
  expect(a).toBeLessThan(720_000);
});
