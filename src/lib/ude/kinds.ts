/**
 * The "Friluftsliv" layers: outdoor facilities and access areas in Denmark,
 * built by scripts/ude (GeoFA first, OpenStreetMap where GeoFA has nothing).
 * Labels and rules must match scripts/ude/kinds.mjs (a test checks it), since
 * the phone app reads them from the manifest the script writes.
 *
 * No runtime imports from maplibre-gl here: sources.ts (and so /kilder) imports this.
 */
import { dataProducer } from "@/config/brand";

export const UDE_KIND_IDS = [
  "statsnatur",
  "militaer",
  "friteltning",
  "hundeskov",
  "parkering",
  "toilet",
  "drikkevand",
  "lejrplads",
  "baalplads",
  "shelter",
] as const;
export type UdeKindId = (typeof UDE_KIND_IDS)[number];

export function isUdeKind(id: string): id is UdeKindId {
  return (UDE_KIND_IDS as readonly string[]).includes(id);
}

const PRIVATE_FOREST_RULE = "Private skove: kun på veje og stier, fra kl. 6 til solnedgang. Hunde i snor.";

export interface UdeKindInfo {
  /** Menu label. */
  label: string;
  /** One item, for a popup without a name. */
  singular: string;
  /** Drawn as areas (fill and outline) as well as icons. */
  areas: boolean;
  /** Where the access rule comes from: shown in the popup. */
  rule?: string;
  infoUrl?: string;
}

export const UDE_KINDS: Record<UdeKindId, UdeKindInfo> = {
  shelter: { label: "Shelters", singular: "Shelter", areas: false },
  baalplads: { label: "Bålpladser og bålhytter", singular: "Bålplads", areas: false },
  lejrplads: { label: "Teltpladser og primitiv overnatning", singular: "Teltplads", areas: false },
  friteltning: {
    label: "Fri teltning",
    singular: "Fri teltning",
    areas: true,
    rule:
      "Her må du sove i telt uden at spørge: én nat på samme sted, højst to små telte til højst tre personer hver. " +
      "Ikke på strande og i åbne lysninger. Skiltet på stedet gælder, og området kan være lukket midlertidigt.",
    infoUrl: "https://eng.naturstyrelsen.dk/experience-nature/sleeping-outside-in-nature",
  },
  drikkevand: { label: "Drikkevand", singular: "Drikkevand", areas: false },
  toilet: { label: "Toiletter", singular: "Toilet", areas: false },
  parkering: { label: "P-pladser ved naturen", singular: "P-plads", areas: false },
  hundeskov: {
    label: "Hundeskove",
    singular: "Hundeskov",
    areas: true,
    rule: "Her må hunden løbe uden snor, hvis den er under kontrol. Uden for hundeskoven skal den i snor.",
  },
  statsnatur: {
    label: "Statens natur (adgang overalt)",
    singular: "Statens natur",
    areas: true,
    rule:
      "Statens skov og natur: du må gå overalt, også uden for stierne, hele døgnet, medmindre skilte siger andet. " +
      "Cykel og hest kun på veje og stier. Hunde i snor uden for hundeskove. Skovene lukkes ikke under jagt. " +
      PRIVATE_FOREST_RULE,
  },
  militaer: {
    label: "Forsvarets øvelses- og skydeterræner",
    singular: "Forsvarets område",
    areas: true,
    rule:
      "Forsvarets område: du er velkommen mange steder, men ikke under skydning og øvelser. " +
      "Hold øje med skilte og røde balloner eller flag. Skydetider står på Forsvarets side om øvelsesaktiviteter (ikke som åbne data).",
    infoUrl: "https://www.forsvaret.dk/da/arealer/",
  },
};

/** Forsvaret's planned shooting, published as a PDF per area. */
export const SHOOTING_SCHEDULE_URL = "https://www.forsvaret.dk/da/oevelsesaktiviteter/";

/** GeoDanmark's terms page, which its CC BY 4.0 credit ("@geodanmark") links to. */
export const GEOFA_TERMS_URL = "https://www.geodanmark.dk/home/vejledninger/vilkaar-for-data-anvendelse/";

/** Date of the snapshot in public/data/ude (scripts/ude/build.mjs); also in its manifest.json. */
export const UDE_RETRIEVED = "2026-12-21";

/**
 * Where the files are: our own snapshot in public/data/ude, or the published
 * copy that scripts/ude/refresh.sh keeps fresh (NEXT_PUBLIC_UDE_URL, e.g.
 * https://tiles.mahoje.dk/ude) once that is set up.
 */
const UDE_DATA_URL = (process.env.NEXT_PUBLIC_UDE_URL || "/data/ude").replace(/\/$/, "");

export function udeDataUrl(kind: UdeKindId): string {
  return `${UDE_DATA_URL}/${kind}.geojson`;
}

/** On the map: GeoDanmark's own credit form, plus OpenStreetMap, which fills the gaps. */
export const UDE_ATTRIBUTION =
  `Friluftsliv: <a href='${GEOFA_TERMS_URL}'>@geodanmark</a> (GeoFA, CC BY 4.0), ` +
  "&copy; <a href='https://www.openstreetmap.org/copyright'>OpenStreetMap</a>-bidragydere";

/** On the PDF. */
export const UDE_CREDIT =
  "Friluftsliv: GeoDanmark (GeoFA), data fra kommunerne og Naturstyrelsen, CC BY 4.0; suppleret fra OpenStreetMap-bidragydere (ODbL)";

export const UDE_MILITARY_ATTRIBUTION =
  "Forsvarets områder: &copy; <a href='https://www.openstreetmap.org/copyright'>OpenStreetMap</a>-bidragydere";
export const UDE_MILITARY_CREDIT = "Forsvarets områder: OpenStreetMap-bidragydere (ODbL)";

export const UDE_NOTE =
  `Data fra GeoFA (kommunerne og Naturstyrelsen) og OpenStreetMap, samlet af ${dataProducer}. ` +
  "Steder kan være ændret eller nedlagt; skiltene på stedet gælder.";

/**
 * Season "MM-DD/MM-DD": the days a facility is open (both included). A season
 * may run over new year ("11-01/03-31"). True when `date` is outside it.
 */
export function closedOn(season: string | undefined, date: Date): boolean {
  if (!season) return false;
  const m = /^(\d{2}-\d{2})\/(\d{2}-\d{2})$/.exec(season);
  if (!m) return false;
  const [, from, to] = m;
  const today = monthDay(date);
  const open = from <= to ? today >= from && today <= to : today >= from || today <= to;
  return !open;
}

/** "MM-DD" in Danish time, which is what "i dag" means for someone standing in a Danish forest. */
export function monthDay(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Copenhagen", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("month")}-${get("day")}`;
}

const MONTHS = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];

/** "05-01/09-30" -> "1. maj til 30. september" */
export function seasonText(season: string): string {
  const fmt = (md: string) => {
    const [mm, dd] = md.split("-").map(Number);
    return `${dd}. ${MONTHS[mm - 1] ?? ""}`;
  };
  const [from, to] = season.split("/");
  return `${fmt(from)} til ${fmt(to)}`;
}
