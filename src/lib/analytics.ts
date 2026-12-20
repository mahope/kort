import { getBrand, LEGACY_HOST } from "@/config/brand";

/** Self-hosted Umami (stats.mahoje.dk): cookieless, no personal data. */
export const UMAMI_ORIGIN = "https://stats.mahoje.dk";
const UMAMI_SCRIPT = `${UMAMI_ORIGIN}/s.js`;

type Umami = { track: (event: string, data?: Record<string, string>) => void };

let initialized = false;

/** Production hostnames that report for the current brand. */
function productionHosts(): string[] {
  const brand = getBrand();
  return brand.id === "mahoje" ? [brand.analyticsDomain, LEGACY_HOST] : [brand.analyticsDomain];
}

export async function enableAnalytics() {
  if (initialized || typeof window === "undefined") return;
  // Only count visits on the brand's own production domain, so local
  // development and self-hosted copies never report to our Umami.
  const hosts = productionHosts();
  if (!hosts.includes(window.location.hostname)) return;
  initialized = true;

  const script = document.createElement("script");
  script.defer = true;
  script.src = UMAMI_SCRIPT;
  script.dataset.websiteId = getBrand().umamiWebsiteId;
  // Umami's own guard: the tracker stays silent on any other host.
  script.dataset.domains = hosts.join(",");
  document.head.appendChild(script);
}

export async function trackEvent(
  event: string,
  props?: Record<string, string>
) {
  if (typeof window === "undefined" || !initialized) return;
  (window as unknown as { umami?: Umami }).umami?.track(event, props);
}
