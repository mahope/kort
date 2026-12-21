import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

function fakeDom(hostname: string) {
  const dom = document;
  const appended: Array<{ src: string; defer: boolean; dataset: Record<string, string> }> = [];
  const listeners: Array<(e: unknown) => void> = [];
  vi.stubGlobal("window", { location: { hostname, href: `https://${hostname}/`, origin: `https://${hostname}` } });
  vi.stubGlobal("document", {
    createElement: () => ({ src: "", defer: false, dataset: {} }),
    head: { appendChild: (el: (typeof appended)[number]) => appended.push(el) },
    addEventListener: (_type: string, fn: (e: unknown) => void) => listeners.push(fn),
  });
  return Object.assign(appended, {
    click: (href: string, placering?: string) => {
      const wrapper = dom.createElement("span");
      if (placering) wrapper.dataset.appPlacering = placering;
      const link = dom.createElement("a");
      link.href = new URL(href, window.location.href).href;
      const target = dom.createElement("img");
      wrapper.append(link);
      link.append(target);
      listeners.forEach((fn) => fn({ target }));
    },
  });
}

it.each([
  ["mahoje", "topokortet.dk", true],
  ["mahoje", "kort.mahoje.dk", true],
  ["mahoje", "kort.solaris.dk", false],
  ["mahoje", "preview.example.org", false],
  ["solaris", "kort.solaris.dk", true],
  ["solaris", "kort.mahoje.dk", false],
  ["solaris", "topokortet.dk", false],
] as const)("counts %s visits to %s only on production", async (brand, hostname, allowed) => {
  vi.stubEnv("NEXT_PUBLIC_BRAND", brand);
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://preview.example.org");
  const appended = fakeDom(hostname);
  const { enableAnalytics } = await import("./analytics");
  await enableAnalytics();
  expect(appended).toHaveLength(allowed ? 1 : 0);
});

it("loads the Umami tracker with the brand's website id and allowed hosts", async () => {
  vi.stubEnv("NEXT_PUBLIC_BRAND", "mahoje");
  const appended = fakeDom("kort.mahoje.dk");
  const { enableAnalytics } = await import("./analytics");
  const { getBrand } = await import("@/config/brand");
  await enableAnalytics();
  await enableAnalytics();
  expect(appended).toHaveLength(1);
  expect(appended[0].src).toBe("https://stats.mahoje.dk/s.js");
  expect(appended[0].defer).toBe(true);
  expect(appended[0].dataset.websiteId).toBe(getBrand().umamiWebsiteId);
  expect(appended[0].dataset.domains).toBe("topokortet.dk,kort.mahoje.dk");
});

it("reports only the path and campaign tags, never the map state in the query", async () => {
  vi.stubEnv("NEXT_PUBLIC_BRAND", "mahoje");
  const appended = fakeDom("topokortet.dk");
  const { enableAnalytics, scrubPayload } = await import("./analytics");
  await enableAnalytics();
  expect(appended[0].dataset.beforeSend).toBe("umamiBeforeSend");
  expect((window as unknown as { umamiBeforeSend: unknown }).umamiBeforeSend).toBe(scrubPayload);
  const out = scrubPayload("event", {
    url: "/?lat=55.1&lng=12.3&q=Hjemvej+1&utm_source=x",
    referrer: "https://www.google.com/search?q=hemmelig",
  });
  expect(out).not.toBe(false);
  expect(out && out.url).toBe("/?utm_source=x");
  expect(out && out.referrer).toBe("https://www.google.com/search");
});

it("strips the map state from same-site referrers and counts a pan or zoom only once", async () => {
  vi.stubEnv("NEXT_PUBLIC_BRAND", "mahoje");
  fakeDom("topokortet.dk");
  const { scrubPayload } = await import("./analytics");
  const first = scrubPayload("event", { url: "https://topokortet.dk/?lat=55.1&lng=12.3" });
  expect(first && first.url).toBe("/");
  // Umami sends a pageview on every replaceState; same cleaned path = no new pageview.
  expect(
    scrubPayload("event", { url: "https://topokortet.dk/?lat=55.2&lng=12.4", referrer: "/?lat=55.1&lng=12.3&q=Hjemvej+1" })
  ).toBe(false);
  const next = scrubPayload("event", { url: "https://topokortet.dk/kilder", referrer: "/?lat=55.2&q=Hjemvej+1" });
  expect(next && next.url).toBe("/kilder");
  expect(next && next.referrer).toBe("/");
  // Custom events are never deduplicated.
  const ev = scrubPayload("event", { url: "https://topokortet.dk/kilder?x=1", name: "PDF Download" });
  expect(ev && ev.url).toBe("/kilder");
});

it("gives each brand its own Umami website", async () => {
  vi.stubEnv("NEXT_PUBLIC_BRAND", "mahoje");
  const mahoje = (await import("@/config/brand")).getBrand().umamiWebsiteId;
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_BRAND", "solaris");
  const solaris = (await import("@/config/brand")).getBrand().umamiWebsiteId;
  expect(mahoje).toMatch(/^[0-9a-f-]{36}$/);
  expect(solaris).toMatch(/^[0-9a-f-]{36}$/);
  expect(mahoje).not.toBe(solaris);
});

it("sends events through window.umami once enabled, and not before", async () => {
  vi.stubEnv("NEXT_PUBLIC_BRAND", "solaris");
  fakeDom("kort.solaris.dk");
  const track = vi.fn();
  const { enableAnalytics, trackEvent } = await import("./analytics");
  await trackEvent("PDF Download", { format: "A4" });
  (window as unknown as { umami: { track: typeof track } }).umami = { track };
  expect(track).not.toHaveBeenCalled();
  await enableAnalytics();
  await trackEvent("PDF Download", { format: "A4" });
  expect(track).toHaveBeenCalledWith("PDF Download", { format: "A4" });
});

it("tracks outbound link clicks like Plausible did, and ignores internal links", async () => {
  vi.stubEnv("NEXT_PUBLIC_BRAND", "mahoje");
  const dom = fakeDom("topokortet.dk");
  const track = vi.fn();
  (window as unknown as { umami: { track: typeof track } }).umami = { track };
  const { enableAnalytics } = await import("./analytics");
  await enableAnalytics();
  dom.click("https://topokortet.dk/kilder");
  dom.click("/om");
  dom.click("mailto:test@example.org");
  expect(track).not.toHaveBeenCalled();
  dom.click("https://dataforsyningen.dk/");
  expect(track).toHaveBeenCalledWith("Outbound Link: Click", { url: "https://dataforsyningen.dk/" });
  expect(track).toHaveBeenCalledTimes(1);
});

it.each([
  ["topokortet.dk", "apps.apple.com", "ios", "sidebar_bund", "sidebar_bund"],
  ["kort.mahoje.dk", "play.google.com", "android", "guide", "guide"],
  ["topokortet.dk", "apps.apple.com", "ios", "unexpected", "andet"],
])("reports both events for %s links to %s", async (host, store, butik, placement, placering) => {
  vi.stubEnv("NEXT_PUBLIC_BRAND", "mahoje");
  const dom = fakeDom(host);
  const track = vi.fn();
  Object.assign(window, { umami: { track } });
  const { enableAnalytics } = await import("./analytics");
  await enableAnalytics();
  const url = `https://${store}/app?id=123`;
  dom.click(url, placement);
  expect(track).toHaveBeenCalledTimes(2);
  expect(track).toHaveBeenCalledWith("Outbound Link: Click", { url });
  expect(track).toHaveBeenCalledWith("app_butik_klik", { butik, placering });
});
