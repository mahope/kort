import { afterEach, expect, it, vi } from "vitest";
import sitemap from "@/app/sitemap";
import robots from "@/app/robots";
import manifest from "@/app/manifest";
import { getBrand } from "./brand";

vi.mock("@/lib/fonts", () => ({ brygada: {}, schibsted: {} }));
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
  expect(manifest()).toMatchObject({ short_name: name, start_url: "/" });
  expect(robots().sitemap).toBe(origin + "/sitemap.xml");
  expect(sitemap().every(({ url }) => new URL(url).origin === origin)).toBe(true);
});

it("limits the origin override to Topokortet", () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://maps.example.org/");
  expect(getBrand("mahoje").baseUrl).toBe("https://maps.example.org");
  expect(getBrand("solaris").baseUrl).toBe("https://kort.solaris.dk");
});
