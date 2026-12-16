import type { Brand } from "@/config/brand";

/**
 * schema.org MobileApplication for the iPhone app, or null for brands without
 * one (kort.solaris.dk). Only the platform that is live gets an entry: add an
 * Android object here when dk.mahoje.kort answers 200 on Google Play.
 */
export function mobileAppJsonLd(brand: Brand) {
  const app = brand.appStore;
  if (!app) return null;
  return {
    "@context": "https://schema.org",
    "@type": "MobileApplication",
    name: app.name,
    url: brand.baseUrl,
    operatingSystem: "iOS",
    applicationCategory: "TravelApplication",
    installUrl: app.url,
    downloadUrl: app.url,
    description:
      "Kort til navigation og udskrivning af danske topografiske kort på iPhone: position, kompas, spor, offline-kort og PDF til print.",
    offers: { "@type": "Offer", price: "0", priceCurrency: "DKK" },
    author: { "@type": "Person", ...brand.jsonLdAuthor },
    inLanguage: "da",
  };
}
