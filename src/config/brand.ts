export type BrandId = "mahoje" | "solaris";

export interface Brand {
  id: BrandId;
  siteName: string; // "Kort.solaris.dk"
  domain: string; // "kort.solaris.dk"
  baseUrl: string; // "https://kort.solaris.dk"
  description: string;
  ogDescription: string;
  tagline: string; // "Gratis topografisk kortudskrivning"
  keywords: string[];
  logo: { icon192: string; icon512: string; wordmark: string; favicon: string };
  themeColor: string; // manifest + <meta theme-color>
  analyticsDomain: string;
  /** Umami website id on stats.mahoje.dk (public; it is in every page's HTML). */
  umamiWebsiteId: string;
  og: { title: string; gradient: string };
  credit: { label: string; url: string; short: string };
  github: string;
  jsonLdAuthor: { name: string; url: string };
  /** Store badges and iOS metadata. Only the brand that publishes it links to it. */
  appStore?: typeof APP_LINKS;
}

const APP_LINKS = {
  appId: "6842337772",
  name: "Kort: topo maps, GPS & print",
  url: "https://apps.apple.com/dk/app/kort-topo-maps-gps-print/id6842337772",
  playUrl: "https://play.google.com/store/apps/details?id=dk.mahoje.kort",
};

const KEYWORDS = [
  "topografisk kort",
  "kort udskrivning",
  "PDF kort",
  "Danmark kort",
  "gratis kort",
  "UTM gitter",
  "orientering",
  "spejder kort",
  "vandrekort",
  "Dataforsyningen",
];

export const LEGACY_HOST = "kort.mahoje.dk";
export const TOPO_HOST = "topokortet.dk";

const BRANDS: Record<BrandId, Brand> = {
  mahoje: {
    id: "mahoje",
    siteName: "Topokortet",
    domain: TOPO_HOST,
    baseUrl: `https://${TOPO_HOST}`,
    description:
      "Gratis topografisk kort over Danmark. Se historiske kort og luftfoto, og hent et danmarkskort til print som PDF i din egen målestok.",
    ogDescription:
      "Udskriv danske topografiske kort i høj kvalitet. Vælg målestok, papirformat og download som PDF.",
    tagline: "Gratis topografisk kortudskrivning",
    keywords: KEYWORDS,
    logo: {
      icon192: "/icons/icon.svg",
      icon512: "/icons/icon.svg",
      wordmark: "",
      favicon: "/icon.svg",
    },
    themeColor: "#ffffff",
    analyticsDomain: TOPO_HOST,
    // Same website as kort.mahoje.dk, so the history continues across the move.
    umamiWebsiteId: "8d5b8450-7778-4d4d-8ce1-1b2297b2bfe0",
    og: {
      title: "Topokortet",
      gradient:
        "linear-gradient(135deg, #1e3a5f 0%, #1e40af 50%, #2563eb 100%)",
    },
    credit: {
      label: "Lavet af Mads Holst Jensen",
      url: "https://mahoje.dk",
      short: TOPO_HOST,
    },
    github: "https://github.com/mahope/kort",
    jsonLdAuthor: { name: "Mads Holst Jensen", url: "https://mahoje.dk" },
    get appStore() {
      return process.env.NEXT_PUBLIC_APP_LINKS === "off" ? undefined : APP_LINKS;
    },
  },
  solaris: {
    id: "solaris",
    siteName: "Kort.solaris.dk",
    domain: "kort.solaris.dk",
    baseUrl: "https://kort.solaris.dk",
    description:
      "Udskriv danske topografiske kort i høj kvalitet. Vælg målestok, papirformat og download som PDF. Gratis og uden login. En service fra spejderforeningen Solaris.",
    ogDescription:
      "Udskriv danske topografiske kort i høj kvalitet. Vælg målestok, papirformat og download som PDF.",
    tagline: "Gratis topografisk kortudskrivning",
    keywords: KEYWORDS,
    logo: {
      icon192: "/brand/solaris/icon-192.png",
      icon512: "/brand/solaris/icon-512.png",
      wordmark: "/brand/solaris/wordmark.png",
      favicon: "/brand/solaris/icon-192.png",
    },
    themeColor: "#f4d425",
    analyticsDomain: "kort.solaris.dk",
    umamiWebsiteId: "0ce65d23-f33b-441b-b8dd-fecac93b8dc4",
    og: {
      title: "Kort.solaris.dk",
      gradient:
        "linear-gradient(135deg, #171717 0%, #3d3a1a 55%, #f4d425 100%)",
    },
    credit: {
      label: "Bygget af mahoje.dk",
      url: "https://mahoje.dk",
      short: "kort.solaris.dk",
    },
    github: "https://github.com/mahope/kort",
    jsonLdAuthor: { name: "mahoje.dk", url: "https://mahoje.dk" },
  },
};

export function resolveBrandId(raw: string | undefined): BrandId {
  return raw === "solaris" ? "solaris" : "mahoje";
}

export function getBrand(id?: BrandId): Brand {
  const resolved = id ?? resolveBrandId(process.env.NEXT_PUBLIC_BRAND);
  const brand = BRANDS[resolved];
  const override = process.env.NEXT_PUBLIC_SITE_URL;
  if (resolved === "solaris" || !override) return brand;
  const url = new URL(override);
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Expected an HTTP(S) site URL");
  return { ...brand, domain: url.hostname, baseUrl: url.origin, credit: { ...brand.credit, short: url.host } };
}

// Solaris still credits the original producer of the derived datasets.
export const dataProducer = getBrand().id === "solaris" ? LEGACY_HOST : getBrand().siteName;
