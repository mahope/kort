import type { MetadataRoute } from "next";
import { getBrand } from "@/config/brand";
import { routePagePath } from "@/lib/ruter/catalogue";
import { CATALOGUE_COUNTRIES } from "@/lib/ruter/present";
import { fetchCountryIndex } from "@/lib/ruter/server";

// One sitemap per country (/ruter/sitemap/<cc>.xml), listed in robots.txt.
// Danish routes are all in; abroad only international, national and regional
// routes, so the sitemap leads to the trails people look for, not every local loop.
// The ids come from the fixed country list, not the live manifest, so a build that
// cannot reach the catalogue still has every sitemap robots.txt points at.
// Rendered per request: a failed read is a logged 500 that crawlers retry, never an
// empty sitemap kept for a day. The parsed index is kept in memory (src/lib/ruter/server.ts).
export const dynamic = "force-dynamic";

export function generateSitemaps(): { id: string }[] {
  if (getBrand().id !== "mahoje") return [];
  return CATALOGUE_COUNTRIES.map((id) => ({ id }));
}

export default async function sitemap({ id }: { id: Promise<string> }): Promise<MetadataRoute.Sitemap> {
  const country = await id;
  if (getBrand().id !== "mahoje") return [];
  const index = await fetchCountryIndex(country).catch((cause) => {
    throw new Error(`Rute-sitemap for ${country} fejlede`, { cause });
  });
  const routes = index ?? [];
  const baseUrl = getBrand().baseUrl;
  return routes
    .filter((r) => r.country === "dk" || r.network !== "local")
    .slice(0, 50000)
    .map((r) => ({ url: baseUrl + routePagePath(r), changeFrequency: "monthly" as const, priority: 0.6 }));
}
