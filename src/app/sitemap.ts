import { guides } from "@/config/guides";
import type { MetadataRoute } from "next";
import { getBrand } from "@/config/brand";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = getBrand().baseUrl;

  return [
    ...(getBrand().id === "mahoje" ? guides.map(({ slug }) => ({ url: `${baseUrl}/${slug}` })) : []),
    // The route pages themselves are in /ruter/sitemap/<country>.xml.
    ...(getBrand().id === "mahoje" ? [{ url: `${baseUrl}/ruter`, changeFrequency: "weekly" as const, priority: 0.8 }] : []),
    {
      url: baseUrl,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${baseUrl}/om`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/kilder`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${baseUrl}/topografisk-kort-print`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/app/hjaelp`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.4,
    },
    {
      url: `${baseUrl}/app/privatliv`,
      lastModified: new Date(),
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];
}
