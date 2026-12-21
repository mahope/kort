import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AppStoreLink } from "./AppStoreLink";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("AppStoreLink", () => {
  it("hides both badges when explicitly disabled", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_LINKS", "off");
    expect(renderToStaticMarkup(<AppStoreLink placering="guide" />)).toBe("");
  });

  it.each(["guide", "sidebar_bund"] as const)("tags both stores for %s by default", (placering) => {
    vi.stubEnv("NEXT_PUBLIC_BRAND", "mahoje");
    vi.stubEnv("NEXT_PUBLIC_APP_LINKS", undefined);
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(<AppStoreLink placering={placering} />);
    expect(container.firstElementChild?.getAttribute("data-app-placering")).toBe(placering);
    const a = container.querySelector("a");
    expect(a?.getAttribute("href")).toBe(
      `https://apps.apple.com/dk/app/kort-topo-maps-gps-print/id6842337772?ct=${placering}`,
    );
    expect(a?.getAttribute("target")).toBe("_blank");
    expect(a?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(a?.querySelector("img")?.alt).toContain("App Store");
    const play = container.querySelectorAll("a")[1];
    expect(play.href).toBe(`https://play.google.com/store/apps/details?id=dk.mahoje.kort&referrer=utm_source%3Dweb%26utm_content%3D${placering}`);
    expect(play.querySelector("img")?.alt).toContain("Google Play");
  });

  it("renders nothing on the solaris brand", () => {
    vi.stubEnv("NEXT_PUBLIC_BRAND", "solaris");
    vi.stubEnv("NEXT_PUBLIC_APP_LINKS", "on");
    expect(renderToStaticMarkup(<AppStoreLink placering="guide" />)).toBe("");
  });
});
