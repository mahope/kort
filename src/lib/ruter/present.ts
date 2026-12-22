import type { ElevationProfileData } from "@/lib/geo/elevation";
import { KIND_LABELS, NETWORK_LABELS, type RouteDetail, type RouteSummary } from "./catalogue";
import { formatKm } from "./filter";

/** Country names in Danish for the codes the catalogue uses. */
const COUNTRY_LABELS: Record<string, string> = {
  dk: "Danmark", de: "Tyskland", se: "Sverige", no: "Norge", fi: "Finland", nl: "Holland",
  ch: "Schweiz", at: "Østrig", it: "Italien", fr: "Frankrig", es: "Spanien", gb: "Storbritannien",
};

/** Every country the catalogue can hold; the route sitemaps are generated for all of them at build time. */
export const CATALOGUE_COUNTRIES = Object.keys(COUNTRY_LABELS);

export const countryLabel = (cc: string) => COUNTRY_LABELS[cc] ?? cc.toUpperCase();

/** The route's profile in the shape the profile chart draws, or null without one. */
export function profileData(route: Pick<RouteDetail, "profile" | "ascentM" | "descentM">): ElevationProfileData | null {
  const p = route.profile;
  if (!p || p.length < 2) return null;
  const eles = p.map(([, e]) => e);
  return {
    points: p.map(([km, ele]) => ({ dist: km * 1000, ele })),
    distanceM: p[p.length - 1][0] * 1000,
    minEle: Math.min(...eles),
    maxEle: Math.max(...eles),
    ascentM: route.ascentM ?? 0,
    descentM: route.descentM ?? 0,
  };
}

/** "↑ 320 m" or null when the source has no climb. */
function climbText(ascentM: number | null): string | null {
  return ascentM == null ? null : `↑ ${ascentM.toLocaleString("da-DK")} m`;
}

/** One line under a result: length, loop, climb, owner or country, distance. */
export function summaryLine(r: RouteSummary, distanceKm?: number): string {
  const parts = [formatKm(r.lengthKm)];
  if (r.loop) parts.push("rundtur");
  const climb = climbText(r.ascentM);
  if (climb) parts.push(climb);
  parts.push(r.owner && r.country === "dk" ? r.owner : countryLabel(r.country));
  if (distanceKm != null) parts.push(distanceKm < 0.5 ? "her" : `${formatKm(distanceKm)} væk`);
  return parts.join(" · ");
}

/** Plain-language facts for the detail view and the route page. */
export function routeFacts(r: RouteDetail): { label: string; value: string }[] {
  const facts = [
    { label: "Længde", value: formatKm(r.lengthKm) },
    { label: "Type", value: `${KIND_LABELS[r.kind]}, ${NETWORK_LABELS[r.network].toLowerCase()}` },
    { label: "Form", value: r.loop ? "Rundtur" : "Fra A til B" },
    {
      label: "Stigning",
      value:
        r.ascentM == null
          ? "Ikke oplyst"
          : `↑ ${r.ascentM.toLocaleString("da-DK")} m${r.descentM != null ? `, ↓ ${r.descentM.toLocaleString("da-DK")} m` : ""}${r.elevationSource === "osm" ? " (ifølge OpenStreetMap)" : ""}`,
    },
    { label: "Land", value: countryLabel(r.country) },
  ];
  if (r.owner) facts.push({ label: r.source === "GeoFA" ? "Registreret af" : "Vedligeholdes af", value: r.owner });
  return facts;
}

/** Caveats about the geometry: pieces and parts outside the country. */
export function routeNotes(r: RouteDetail): string[] {
  const notes: string[] = [];
  if (!r.complete) notes.push(`Kun den del af ruten, der ligger i ${countryLabel(r.country)}, er med.`);
  if (r.gaps > 0) notes.push(`Ruten er ${r.gaps + 1} stykker i kildens data, så der kan mangle en forbindelse mellem dem.`);
  return notes;
}
