import type { MetadataRoute } from "next";
import { getBrand } from "@/config/brand";
import { CATALOGUE_COUNTRIES } from "@/lib/ruter/present";
import { fetchManifest } from "@/lib/ruter/server";

// Per request, so the route sitemaps appear without a rebuild; the manifest is cached for a day.
export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const baseUrl = getBrand().baseUrl;
  // The route pages have a sitemap per country (src/app/ruter/sitemap.ts).
  const manifest = getBrand().id === "mahoje" ? await fetchManifest().catch(() => null) : null;
  // Only countries the build generated a sitemap for (a new country needs a deploy).
  const routeSitemaps = Object.keys(manifest?.countries ?? {})
    .filter((cc) => CATALOGUE_COUNTRIES.includes(cc))
    .map((cc) => `${baseUrl}/ruter/sitemap/${cc}.xml`);
  return {
    rules: {
      userAgent: "*",
      allow: "/",
    },
    sitemap: [`${baseUrl}/sitemap.xml`, ...routeSitemaps],
  };
}
