import { expect, it } from "vitest";
import { computeDeclinationInfo } from "@/lib/pdf/declinationDiagram";
import { latlngToUtm, utmCentralMeridian } from "../utm";
import { computeZonedGrid } from "../zoneGrid";

// Independent references at 2026.0 and sea level: PROJ (pyproj 3.8,
// EPSG:326xx) and pygeomag 1.1 WMM2025. Positive angles point east.
it.each([
  ...[-30.0589, -30.1755, -29.1789, -27.3662, -24.9595, -22.1228, -18.9781, -15.6178, -12.1127]
    .map((d, i) => [19 + i, 70, -68 + 6 * i, 538169.782, 7766186.151, d, 0.939704]),
  [34, 65, 22, 547155.122, 7208827.546, 10.9206, 0.906324],
  [35, 65, 28, 547155.122, 7208827.546, 13.6147, 0.906324],
  [36, 65, 31, 405698.988, 7209946.446, 14.8981, -1.812748],
])("uses zone %i at %i N and the correct diagram angles", (zone, lat, lng, e, n, d, convergence) => {
  const point = latlngToUtm(lat, lng);
  expect(point.zone).toBe(zone);
  expect(point.easting).toBeCloseTo(e, 1);
  expect(point.northing).toBeCloseTo(n, 1);
  const lines = computeZonedGrid({ west: lng - 0.06, east: lng + 0.06, south: lat - 0.03, north: lat + 0.03 }, 1000, "std", zone);
  expect(lines.some((l) => l.zone === zone && l.axis === "E" && l.value === Math.round(e / 1000) * 1000)).toBe(true);
  const info = computeDeclinationInfo(lat, lng, utmCentralMeridian(zone), new Date("2026-01-01T00:00:00Z"));
  expect(info?.declination).toBeCloseTo(d, 2);
  expect(info?.convergence).toBeCloseTo(convergence, 4);
});

it("keeps a saved Danish grid in Denmark and restores GPS zones abroad", async () => {
  const { gridForRegion } = await import("../coordinates");
  expect(gridForRegion("dktm2", "nordic")).toBe("utm");
  expect(gridForRegion("dktm2", "dk")).toBe("dktm2");
  expect(gridForRegion("mgrs", "nordic")).toBe("mgrs");
});
