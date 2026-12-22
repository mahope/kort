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
  it("fails the sitemap when the catalogue cannot be read", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 403 })));
    await expect(sitemapFor("dk")).rejects.toMatchObject({ message: "Rute-sitemap for dk fejlede", cause: { message: "Rutekataloget svarede 403" } });
  });
  it("gives an empty sitemap for a country the manifest does not list", async () => {
    expect(await sitemapFor("se")).toEqual([]);
  });
});
