import { describe, expect, it } from "vitest";
import { geofaCredit, geofaRoute, geofaRoutes, GEOFA_COLUMNS } from "./geofa.mjs";
import { FORBIDDEN_COLUMNS, selectSql } from "../geofa/client.mjs";

const row = (props, coords = [[[9.5, 56.1], [9.51, 56.1], [9.51, 56.11]]]) => ({
  type: "Feature",
  geometry: { type: "MultiLineString", coordinates: coords },
  properties: {
    objekt_id: "3D34101C-FB51-11F0-A086-878253644A9C", systid_fra: "2026-01-27 07:49:10+00", cvr_navn: "Silkeborg Kommune",
    statuskode: 3, rute_ty_k: 5, navn: "  Søsti  rundt ", kategori_k: 2, rundtur: null,
    beskrivels: "<p>Langs søen</p>", link: "https://example.org/sti", ...props,
  },
});

describe("GeoFA row to route", () => {
  it("maps the fields", () => {
    expect(geofaRoute(row({}))).toMatchObject({
      id: "geofa-3d34101c-fb51-11f0-a086-878253644a9c",
      slug: "soesti-rundt-3d34101c",
      name: "Søsti rundt",
      kind: "hiking",
      network: "regional",
      country: "dk",
      owner: "Silkeborg Kommune",
      description: "Langs søen",
      link: "https://example.org/sti",
      updatedAt: "2026-01-27",
      source: "GeoFA",
      loop: false,
    });
  });
  it("maps route types to kinds and leaves the rest out", () => {
    expect(geofaRoute(row({ rute_ty_k: 4 })).kind).toBe("mtb");
    expect(geofaRoute(row({ rute_ty_k: 9 })).kind).toBe("paddle");
    expect(geofaRoute(row({ rute_ty_k: 6 })).kind).toBe("running");
    expect(geofaRoute(row({ rute_ty_k: 13 }))).toBeNull(); // car route
    expect(geofaRoute(row({ rute_ty_k: 1 }))).toBeNull(); // ski route
  });
  it("skips drafts, proposals and cancelled routes", () => {
    expect(geofaRoute(row({ statuskode: 1 }))).toBeNull();
    expect(geofaRoute(row({ statuskode: 2 }))).toBeNull();
    expect(geofaRoute(row({ statuskode: 4 }))).toBeNull();
    expect(geofaRoute(row({ statuskode: 0 }))).not.toBeNull();
  });
  it("uses the source's loop flag when set", () => {
    expect(geofaRoute(row({ rundtur: true })).loop).toBe(true);
  });
  it("counts unknown categories as local and ignores links that are not URLs", () => {
    const r = geofaRoute(row({ kategori_k: 9, link: "se folder" }));
    expect(r.network).toBe("local");
    expect(r.link).toBeNull();
  });
  it("skips routes without a name", () => {
    expect(geofaRoute(row({ navn: null }))).toBeNull();
  });
  it("keeps the newest version of a duplicated object", () => {
    const old = row({ navn: "Gammel", systid_fra: "2025-01-01" });
    const nu = row({ navn: "Ny", systid_fra: "2026-02-01" });
    const { routes } = geofaRoutes([old, nu]);
    expect(routes.map((r) => r.name)).toEqual(["Ny"]);
  });
  it("credits GeoFA and the registering body", () => {
    expect(geofaCredit("Silkeborg Kommune")).toMatch(/^Rute: GeoFA, @geodanmark, Silkeborg Kommune, CC BY 4.0/);
  });
});

describe("GeoFA client", () => {
  it("never selects the columns with personal data", () => {
    for (const c of FORBIDDEN_COLUMNS) expect(GEOFA_COLUMNS).not.toContain(c);
    expect(() => selectSql({ table: "fkg.t_5802_fac_li", columns: ["navn", "bruger_id"] })).toThrow(/personal data/);
  });
  it("builds a paged SELECT with WGS 84 geometry", () => {
    expect(selectSql({ table: "fkg.t_5802_fac_li", columns: ["navn"], where: "rute_ty_k = 5", orderBy: "objekt_id", limit: 10, offset: 20 }))
      .toBe("SELECT navn, ST_Transform(geometri, 4326) AS the_geom FROM fkg.t_5802_fac_li WHERE rute_ty_k = 5 ORDER BY objekt_id LIMIT 10 OFFSET 20");
  });
  it("rejects odd table and column names", () => {
    expect(() => selectSql({ table: "fkg.x; drop", columns: ["navn"] })).toThrow();
    expect(() => selectSql({ table: "fkg.t", columns: ["navn--"] })).toThrow();
  });
});
