import { expect, it, vi } from "vitest";
import { getBrand } from "@/config/brand";
import { moveUrl } from "./moveUrl";

it("keeps the complete map state on the old host only", () => {
  const url = new URL("https://kort.mahoje.dk/om?c=55,10,12&l=hh#kort");
  expect(moveUrl(getBrand("mahoje"), url)).toBe("https://topokortet.dk/om?c=55,10,12&l=hh#kort");
  expect(moveUrl(getBrand("solaris"), url)).toBeNull();
  for (const hostname of ["topokortet.dk", "kort.solaris.dk", "localhost", "kort.mahoje.dk.example.org"]) {
    url.hostname = hostname;
    expect(moveUrl(getBrand("mahoje"), url)).toBeNull();
  }
});

it("uses the configured canonical origin for the move", () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.org/");
  try {
    expect(moveUrl(getBrand("mahoje"), new URL("https://kort.mahoje.dk/om?l=dtk#tur")))
      .toBe("https://example.org/om?l=dtk#tur");
  } finally {
    vi.unstubAllEnvs();
  }
});
