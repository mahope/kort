import { expect, it } from "vitest";
import { moveUrl } from "./MoveBanner";

it("keeps the complete map state on the old host only", () => {
  const url = new URL("https://kort.mahoje.dk/om?c=55,10,12&l=hh#kort");
  expect(moveUrl("mahoje", url)).toBe("https://topokortet.dk/om?c=55,10,12&l=hh#kort");
  expect(moveUrl("solaris", url)).toBeNull();
  for (const hostname of ["topokortet.dk", "kort.solaris.dk", "localhost", "kort.mahoje.dk.example.org"]) {
    url.hostname = hostname;
    expect(moveUrl("mahoje", url)).toBeNull();
  }
});
