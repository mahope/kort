import { afterEach, expect, it, vi } from "vitest";

const init = vi.hoisted(() => vi.fn());
vi.mock("@plausible-analytics/tracker", () => ({ init }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
  init.mockClear();
});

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
  vi.stubGlobal("window", { location: { hostname } });
  const { enableAnalytics } = await import("./analytics");
  await enableAnalytics();
  if (allowed) expect(init).toHaveBeenCalledWith(expect.objectContaining({ domain: hostname }));
  else expect(init).not.toHaveBeenCalled();
});
