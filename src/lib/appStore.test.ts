import { afterEach, vi, describe, expect, it } from "vitest";
import { getBrand } from "@/config/brand";
import { mobileAppJsonLd } from "./appStore";

afterEach(() => vi.unstubAllEnvs());

describe("mobileAppJsonLd", () => {
  it("describes the iPhone app for the mahoje brand", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_LINKS", "on");
    const ld = mobileAppJsonLd(getBrand("mahoje"));
    expect(ld).not.toBeNull();
    expect(ld).toMatchObject({
      "@context": "https://schema.org",
      "@type": "MobileApplication",
      operatingSystem: "iOS",
      installUrl: "https://apps.apple.com/dk/app/kort-topo-maps-gps-print/id6842337772",
      downloadUrl: "https://apps.apple.com/dk/app/kort-topo-maps-gps-print/id6842337772",
      author: { "@type": "Person", name: "Mads Holst Jensen" },
    });
  });

  it("has no Google Play entry while the Android app is not live", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_LINKS", "on");
    const ld = mobileAppJsonLd(getBrand("mahoje"));
    expect(ld).toMatchObject({ operatingSystem: "iOS" });
    const blob = JSON.stringify(ld);
    expect(blob).not.toContain("play.google.com");
    expect(blob).not.toContain("Android");
  });

  it("returns nothing for the solaris brand, which does not publish the app", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_LINKS", "on");
    expect(mobileAppJsonLd(getBrand("solaris"))).toBeNull();
  });
});
