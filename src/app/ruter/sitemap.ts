import type { MetadataRoute } from "next";
import { getBrand } from "@/config/brand";
import { routePagePath } from "@/lib/ruter/catalogue";
import { CATALOGUE_COUNTRIES } from "@/lib/ruter/present";
import { fetchCountryIndex } from "@/lib/ruter/server";

// One sitemap per country (/ruter/sitemap/<cc>.xml), listed in robots.txt.
// Danish routes are all in; abroad only international, national and regional
// routes, so the sitemap leads to the trails people look for, not every local loop.
// Next only serves the ids generateSitemaps returns at build time, so they come
// from the fixed country list, not the live manifest: a build that cannot reach
// the manifest must not drop the sitemaps robots.txt points at. A country with
// no data yet gives an empty urlset until the next revalidation.
export const revalidate = 86400;

export function generateSitemaps(): { id: string }[] {
  if (getBrand().id !== "mahoje") return [];
  return CATALOGUE_COUNTRIES.map((id) => ({ id }));
}

export default async function sitemap({ id }: { id: Promise<string> }): Promise<MetadataRoute.Sitemap> {
  const country = await id;
  if (getBrand().id !== "mahoje") return [];
  const routes = (await fetchCountryIndex(country).catch(() => null)) ?? [];
  const baseUrl = getBrand().baseUrl;
  return routes
    .filter((r) => r.country === "dk" || r.network !== "local")
    .slice(0, 50000)
    .map((r) => ({ url: baseUrl + routePagePath(r), changeFrequency: "monthly" as const, priority: 0.6 }));
}
