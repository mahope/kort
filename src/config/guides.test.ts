import { MercatorCoordinate } from "maplibre-gl";
import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { deserializeState } from "@/lib/url/urlState";
import { guides } from "./guides";

// Landmark coordinates from data/stednavne.tsv.gz, independent of the map centres.
const church = [10.38907, 55.39538] as const;
const castle = [10.46686, 56.27456] as const;
const summit = [10.53662, 56.23044] as const;
const rold = [9.82769, 56.80449] as const;
const cases: [string, string, readonly [number, number], number, string[], number?, string?][] = [
  ["Høje Målebordsblade", "historisk_hoeje", church, 14, []],
  ["Lave Målebordsblade", "historisk_lave", church, 14, []],
  ["Luftfoto i dag", "ortofoto", church, 14, []],
  ["Før og nu med skillelinje", "ortofoto", church, 14, []],
  ["Se Svendborg Sund", "dtk25", [10.60353, 55.04681], 13, ["soekort", "soemaerker"]],
  ["Se Kalø fra luften", "ortofoto", castle, 13, []],
  ["Sammenlign med kortet", "dtk25", castle, 13, []],
  ["Åbn Rold Skov", "dtk25", rold, 14, [], 25000],
  ["Kurver for hver 2,5 m", "dtk25", summit, 14, ["contours25", "hillshade"]],
  ["Kurver for hver 0,5 m", "none", summit, 16, ["contours", "hillshade"]],
  ["Indstil dit print", "dtk25", [9.68545, 56.10405], 13, [], 25000, "A4"],
  ["Åbn kortet i 1:25.000", "dtk25", [9.58305, 56.12934], 13, [], 25000],
  ["Rold Skov", "okort", rold, 15, [], 10000],
  ["Silkeborg Vesterskov", "okort", [9.51995, 56.13624], 15, [], 10000],
  ["O-kort over luftfoto", "okort", [9.53, 56.135], 15, [], 10000],
  ["Se stierne ved Almindsø", "dtk25", [9.54263, 56.14978], 14, ["contours25"], 25000],
  ["Vælg område i Mols Bjerge", "dtk25", [10.54802, 56.21867], 14, []],
  ["Se Rebild Bakker", "dtk25", [9.836, 56.82831], 14, ["contours25"]],
];

const links = guides.flatMap((guide) => guide.maps);

it("covers every guide link", () => {
  expect(links.map(([label]) => label).sort()).toEqual(cases.map(([label]) => label).sort());
});

it.each(guides.map(({ slug }) => slug))("%s has a map cutout and a share image", (slug) => {
  expect(existsSync(`public/guides/${slug}.webp`)).toBe(true);
  expect(existsSync(`public/guides/${slug}-og.jpg`)).toBe(true);
});

it.each(cases)("%s shows its landmark and intended layers", (label, base, landmark, zoom, overlays, scale, paper) => {
  const [, query] = links.find(([name]) => name === label)!;
  const state = deserializeState("?" + query);
  expect(state.baseLayer).toBe(base);
  expect(state.overlays?.map(({ id }) => id) ?? []).toEqual(overlays);
  expect(state.scale).toBe(scale);
  expect(state.paperFormat).toBe(paper);
  const center = MercatorCoordinate.fromLngLat([state.lng!, state.lat!]);
  const point = MercatorCoordinate.fromLngLat([...landmark]);
  const world = 512 * 2 ** state.zoom!;
  // Keep the landmark clear of the edges and bottom sheet on a 390 x 844 phone.
  expect(Math.abs(center.x - point.x) * world).toBeLessThan(175);
  expect(Math.abs(center.y - point.y) * world).toBeLessThan(190);
  expect(state.zoom).toBe(zoom);
});

it("opens the then/now and o-map-over-photo links in their mode", () => {
  const query = (label: string) => "?" + links.find(([name]) => name === label)![1];
  expect(deserializeState(query("Før og nu med skillelinje")).swipe).toEqual({ left: "historisk_hoeje", right: "ortofoto", position: 50 });
  expect(deserializeState(query("O-kort over luftfoto")).photoUnderlay).toBe(0.6);
});
