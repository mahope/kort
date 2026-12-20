import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AppStoreLink } from "./AppStoreLink";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("AppStoreLink", () => {
  it("hides both badges by default", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_LINKS", undefined);
    expect(renderToStaticMarkup(<AppStoreLink />)).toBe("");
  });

  it("links to the App Store page in a new tab on the mahoje brand", () => {
    vi.stubEnv("NEXT_PUBLIC_BRAND", "mahoje");
    vi.stubEnv("NEXT_PUBLIC_APP_LINKS", "on");
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(<AppStoreLink className="x" />);
    const a = container.querySelector("a");
    expect(a?.getAttribute("href")).toBe(
      "https://apps.apple.com/dk/app/kort-topo-maps-gps-print/id6842337772",
    );
    expect(a?.getAttribute("target")).toBe("_blank");
    expect(a?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(a?.querySelector("img")?.alt).toContain("App Store");
    const play = container.querySelectorAll("a")[1];
    expect(play.href).toBe("https://play.google.com/store/apps/details?id=dk.mahoje.kort");
    expect(play.querySelector("img")?.alt).toContain("Google Play");
  });

  it("renders nothing on the solaris brand", () => {
    vi.stubEnv("NEXT_PUBLIC_BRAND", "solaris");
    vi.stubEnv("NEXT_PUBLIC_APP_LINKS", "on");
    expect(renderToStaticMarkup(<AppStoreLink />)).toBe("");
  });
});
