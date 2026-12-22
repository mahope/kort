// @vitest-environment node
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildIndex, finishRoute } from "../../../../scripts/ruter/model.mjs";

const GENERATED = "2026-12-22T17:16:38.034Z";
const COUNTRY = { name: "", count: 1, km: 1, bbox: [8, 54, 13, 58], index: "", source: "GeoFA" };
const route = finishRoute({
  id: "geofa-3d34101c-fb51-11f0-a086-878253644a9c",
  name: "Søstien",
  kind: "hiking",
  network: "local",
  country: "dk",
  lines: [[[9.5, 56.1], [9.52, 56.1], [9.52, 56.12]]],
  source: "GeoFA",
  sourceUrl: "https://example.test/",
  owner: null,
})!;

/** The CDN in #151: dk's bare index URL is a stored 404 from before the upload; `it` really has no index. */
function cdn(input: string | URL | Request): Promise<Response> {
  const url = new URL(String(input));
  if (url.pathname.endsWith("/manifest.json")) {
    return Promise.resolve(Response.json({ v: 1, generated: GENERATED, countries: { dk: COUNTRY, it: COUNTRY } }));
  }
  if (url.pathname.endsWith("/dk/index.json.gz") && url.searchParams.get("v") === GENERATED) {
    return Promise.resolve(new Response(new Uint8Array(gzipSync(JSON.stringify(buildIndex("dk", [route], GENERATED))))));
  }
  return Promise.resolve(new Response("", { status: 404 }));
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_BRAND", "mahoje");
  vi.stubGlobal("fetch", vi.fn(cdn));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("route index behind a CDN that stored a 404", () => {
  const sitemapFor = async (id: string) => (await import("@/app/ruter/sitemap")).default({ id: Promise.resolve(id) });

  it("gives the routes in the sitemap", async () => {
    expect((await sitemapFor("dk")).map((e) => e.url)).toEqual([`https://topokortet.dk/ruter/dk/${route.slug}`]);
  });
  it("gives the routes in the map panel", async () => {
    const { loadCountry } = await import("../load");
    expect((await loadCountry("dk")).map((r) => r.name)).toEqual(["Søstien"]);
  });
  it("fails the sitemap instead of emptying it when a listed index is missing", async () => {
    await expect(sitemapFor("it")).rejects.toMatchObject({ message: "Rute-sitemap for it fejlede", cause: { message: "Rutekataloget mangler indekset for it" } });
  });
  it.each([
    [403, "Rutekataloget svarede 403"],
    [404, "Rutekataloget mangler manifest.json"],
  ])("fails the sitemap when the manifest answers %i", async (status, message) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status })));
    await expect(sitemapFor("dk")).rejects.toMatchObject({ message: "Rute-sitemap for dk fejlede", cause: { message } });
  });
  it("is rendered per request, so a build never reads the catalogue", async () => {
    expect((await import("@/app/ruter/sitemap")).dynamic).toBe("force-dynamic");
  });
  it("gives an empty sitemap for a country the manifest does not list", async () => {
    expect(await sitemapFor("se")).toEqual([]);
  });
});

describe("route index in memory", () => {
  const indexReads = () => vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes("/index.json.gz")).length;

  it("reads an index once per catalogue build, also for simultaneous requests", async () => {
    const { fetchCountryIndex } = await import("../server");
    await Promise.all([fetchCountryIndex("dk"), fetchCountryIndex("dk")]);
    expect(await fetchCountryIndex("dk")).toHaveLength(1);
    expect(indexReads()).toBe(1);
  });
  it("reads the index again when the manifest has a new build", async () => {
    const { fetchCountryIndex } = await import("../server");
    await fetchCountryIndex("dk");
    const next = "2026-12-29T17:00:00.000Z";
    vi.stubGlobal("fetch", vi.fn(async (input: string) => input.endsWith("/manifest.json")
      ? Response.json({ v: 1, generated: next, countries: { dk: COUNTRY } })
      : Response.json(buildIndex("dk", [], next))));
    expect(await fetchCountryIndex("dk")).toEqual([]);
    expect(indexReads()).toBe(1);
  });
  it("tries again after a failed read", async () => {
    const { fetchCountryIndex } = await import("../server");
    vi.stubGlobal("fetch", vi.fn(async (input: string) => input.endsWith("/manifest.json") ? cdn(input) : new Response("", { status: 403 })));
    await expect(fetchCountryIndex("dk")).rejects.toThrow("Rutekataloget svarede 403");
    vi.stubGlobal("fetch", vi.fn(cdn));
    expect(await fetchCountryIndex("dk")).toHaveLength(1);
  });
});
