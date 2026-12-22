import { afterEach, expect, it, vi } from "vitest";
import sitemap from "@/app/sitemap";
import robots from "@/app/robots";
import manifest from "@/app/manifest";
import { generateSitemaps } from "@/app/ruter/sitemap";
import { getBrand } from "./brand";

vi.mock("@/lib/fonts", () => ({ brygada: {}, schibsted: {} }));
vi.mock("@/lib/ruter/server", () => ({
  fetchManifest: async () => ({ v: 1, generated: "", countries: {
    dk: { name: "Danmark", count: 1, km: 1, bbox: [8, 54, 13, 58], index: "dk/index.json.gz", source: "GeoFA" },
    // Not in the code's country list yet: no sitemap was built for it.
    xx: { name: "Ny", count: 1, km: 1, bbox: [0, 0, 1, 1], index: "xx/index.json.gz", source: "OpenStreetMap" },
  } }),
  fetchCountryIndex: async () => [],
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it.each([
  ["mahoje", "https://topokortet.dk", "Topokortet"],
  ["solaris", "https://kort.solaris.dk", "Kort.solaris.dk"],
])("uses a single canonical origin for %s", async (brand, origin, name) => {
  vi.stubEnv("NEXT_PUBLIC_BRAND", brand);
  const { metadata } = await import("@/app/layout");
  expect(String(metadata.metadataBase)).toBe(origin + "/");
  expect(metadata.alternates?.canonical).toBe("/");
  expect(metadata.openGraph?.url).toBe(origin);
  expect(metadata.itunes).toBeUndefined();
  expect(manifest()).toMatchObject({ short_name: name, start_url: "/" });
  // Topokortet also lists the route sitemaps, one per country in the catalogue.
  expect((await robots()).sitemap).toEqual(
    brand === "mahoje" ? [origin + "/sitemap.xml", origin + "/ruter/sitemap/dk.xml"] : [origin + "/sitemap.xml"]
  );
  expect(sitemap().every(({ url }) => new URL(url).origin === origin)).toBe(true);
});

it("limits the origin override to Topokortet", () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://maps.example.org/");
  expect(getBrand("mahoje").baseUrl).toBe("https://maps.example.org");
  expect(getBrand("solaris").baseUrl).toBe("https://kort.solaris.dk");
});

it("lists all map guides once and keeps the original Solaris sitemap", () => {
  const paths = () => sitemap().map(({ url }) => new URL(url).pathname).sort();
  const original = ["/", "/om", "/kilder", "/topografisk-kort-print", "/app/hjaelp", "/app/privatliv"];
  vi.stubEnv("NEXT_PUBLIC_BRAND", "solaris");
  expect(paths()).toEqual([...original].sort());
  vi.stubEnv("NEXT_PUBLIC_BRAND", "mahoje");
  expect(paths()).toEqual([...original, "/historiske-kort", "/soekort", "/ortofoto",
    "/skovkort", "/hoejdekurver", "/kort-til-print", "/4-cm-kort", "/orienteringskort",
    "/vandrekort", "/offline-kort", "/kort-app", "/ruter"].sort());
});

it("builds a route sitemap for every catalogue country without the manifest", async () => {
  vi.stubEnv("NEXT_PUBLIC_BRAND", "mahoje");
  const ids = generateSitemaps().map(({ id }) => id);
  expect(ids).toEqual(expect.arrayContaining(["dk", "de", "se", "no", "gb"]));
  // Every route sitemap robots.txt lists was generated at build time.
  const listed = ((await robots()).sitemap as string[]).filter((u) => u.includes("/ruter/sitemap/")).map((u) => u.split("/").pop()!.replace(".xml", ""));
  expect(listed.every((cc) => ids.includes(cc))).toBe(true);
  vi.stubEnv("NEXT_PUBLIC_BRAND", "solaris");
  expect(generateSitemaps()).toEqual([]);
});
