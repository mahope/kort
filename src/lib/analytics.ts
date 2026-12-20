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
  // The map state lives in the query string (position, search); report only the path and campaign tags.
  (window as unknown as { umamiBeforeSend: typeof scrubPayload }).umamiBeforeSend = scrubPayload;
  script.dataset.beforeSend = "umamiBeforeSend";
  document.head.appendChild(script);
  document.addEventListener("click", trackOutboundClick, { capture: true });
}

type Payload = { url?: string; referrer?: string } & Record<string, unknown>;

/** Umami before-send hook: keep the path plus utm_ and ref parameters only, like Plausible did. */
export function scrubPayload(_type: string, payload: Payload): Payload {
  try {
    if (payload.url) {
      const url = new URL(payload.url, window.location.origin);
      const keep = new URLSearchParams();
      url.searchParams.forEach((value, key) => {
        if (/^utm_/i.test(key) || key === "ref") keep.set(key, value);
      });
      const query = keep.toString();
      payload.url = url.pathname + (query ? `?${query}` : "");
    }
    if (payload.referrer) {
      const ref = new URL(payload.referrer);
      payload.referrer = ref.origin + ref.pathname;
    }
  } catch {
    // Leave the payload as it is rather than drop the event.
  }
  return payload;
}

/** Same event name and prop as Plausible's outbound-link tracking, so imported history lines up. */
export const OUTBOUND_EVENT = "Outbound Link: Click";

function trackOutboundClick(event: Event) {
  const target = event.target as Element | null;
  const link = target?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!link) return;
  let url: URL;
  try {
    url = new URL(link.href, window.location.href);
  } catch {
    return;
  }
  if (!url.protocol.startsWith("http") || url.hostname === window.location.hostname) return;
  void trackEvent(OUTBOUND_EVENT, { url: url.href });
}

export async function trackEvent(
  event: string,
  props?: Record<string, string>
) {
  if (typeof window === "undefined" || !initialized) return;
  (window as unknown as { umami?: Umami }).umami?.track(event, props);
}
