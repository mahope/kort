// The outdoor ("ude") kinds: which GeoFA facility codes and OpenStreetMap tags
// feed each file, and the plain-Danish label and rule the manifest carries for
// the apps. The web app keeps its own copy of labels and rules in
// src/lib/ude/kinds.ts; a test checks the two agree.
//
// GeoFA codes (facil_ty_k) from fkg.t_5800_fac_pkt / t_5801_fac_fl, GeoFA
// specification 2.9: https://github.com/GeoDanmarkGeoFA/Vejledninger

/**
 * @typedef {{
 *   id: string,
 *   label: string,
 *   group: "facilitet" | "adgang",
 *   points?: number[],          // GeoFA point codes
 *   areas?: number[],           // GeoFA area codes
 *   areaOwner?: string,         // only areas registered by this cvr_navn
 *   osm?: (tags: Record<string, string>) => boolean,
 *   keepAreas?: boolean,        // draw areas as areas (else each area becomes a point on its surface)
 *   dedupeMetres?: number,      // an OSM feature this close to a GeoFA one of the same kind is a duplicate
 *   rule?: string,              // shown in the popup and in the manifest
 * }} UdeKind
 */

export const PRIVATE_FOREST_RULE =
  "Private skove: kun på veje og stier, fra kl. 6 til solnedgang. Hunde i snor.";

/** @type {UdeKind[]} */
export const UDE_KINDS = [
  {
    id: "shelter",
    label: "Shelters",
    group: "facilitet",
    points: [3012],
    areas: [3012],
    // Danish mappers tag shelter sites as amenity=shelter or tourism=camp_site, both with shelter_type=lean_to.
    osm: (t) =>
      t.shelter_type === "lean_to" ||
      (t.amenity === "shelter" && t.shelter_type === "basic_hut") ||
      t.tourism === "wilderness_hut",
    dedupeMetres: 75,
  },
  {
    id: "baalplads",
    label: "Bålpladser og bålhytter",
    group: "facilitet",
    points: [1022, 3091],
    areas: [1022],
    osm: (t) => t.leisure === "firepit",
    dedupeMetres: 50,
  },
  {
    id: "lejrplads",
    label: "Teltpladser og primitiv overnatning",
    group: "facilitet",
    // Teltplads, kano/kajak-overnatningsplads, hængekøjelund.
    points: [3031, 3022, 3081],
    areas: [3031],
    osm: (t) => t.tourism === "camp_site" && (t.backcountry === "yes" || t.camp_site === "basic"),
    dedupeMetres: 100,
  },
  {
    id: "friteltning",
    label: "Fri teltning",
    group: "facilitet",
    points: [3071],
    areas: [3071],
    keepAreas: true,
    rule:
      "Her må du sove i telt uden at spørge: én nat på samme sted, højst to små telte til højst tre personer hver. " +
      "Ikke på strande og i åbne lysninger. Skiltet på stedet gælder, og området kan være lukket midlertidigt.",
  },
  {
    id: "drikkevand",
    label: "Drikkevand",
    group: "facilitet",
    points: [1222],
    osm: (t) => t.amenity === "drinking_water" || (t.amenity === "water_point" && t.drinking_water !== "no"),
    dedupeMetres: 30,
  },
  {
    id: "toilet",
    label: "Toiletter",
    group: "facilitet",
    points: [1012],
  },
  {
    id: "parkering",
    label: "P-pladser ved naturen",
    group: "facilitet",
    // Parkeringsplads and holdeplads (Naturstyrelsen's car parks at the forests).
    points: [1351, 1291],
    areas: [1351, 1291],
  },
  {
    id: "hundeskov",
    label: "Hundeskove",
    group: "facilitet",
    points: [1191],
    areas: [1191],
    keepAreas: true,
    osm: (t) => t.leisure === "dog_park",
    dedupeMetres: 200,
    rule: "Her må hunden løbe uden snor, hvis den er under kontrol. Uden for hundeskoven skal den i snor.",
  },
  {
    id: "statsnatur",
    label: "Statens natur (adgang overalt)",
    group: "adgang",
    areas: [2041],
    areaOwner: "Naturstyrelsen",
    keepAreas: true,
    rule:
      "Statens skov og natur: du må gå overalt, også uden for stierne, hele døgnet, medmindre skilte siger andet. " +
      "Cykel og hest kun på veje og stier. Hunde i snor uden for hundeskove. Skovene lukkes ikke under jagt. " +
      PRIVATE_FOREST_RULE,
  },
  {
    id: "militaer",
    label: "Forsvarets øvelses- og skydeterræner",
    group: "adgang",
    keepAreas: true,
    osm: (t) => t.landuse === "military",
    rule:
      "Forsvarets område: du er velkommen mange steder, men ikke under skydning og øvelser. " +
      "Hold øje med skilte og røde balloner eller flag. Skydetider står på Forsvarets side om øvelsesaktiviteter (ikke som åbne data).",
  },
];

export const KIND_IDS = UDE_KINDS.map((k) => k.id);

/** The kind an OSM feature belongs to, or undefined. */
export function osmKind(tags) {
  return UDE_KINDS.find((k) => k.osm?.(tags));
}

/** Official pages per kind, for the popup when a feature has no link of its own. */
export const KIND_INFO_URL = {
  friteltning: "https://eng.naturstyrelsen.dk/experience-nature/sleeping-outside-in-nature",
  militaer: "https://www.forsvaret.dk/da/arealer/",
};

/** Where Forsvaret publishes planned shooting (PDF per area, not machine-readable). */
export const SHOOTING_SCHEDULE_URL = "https://www.forsvaret.dk/da/oevelsesaktiviteter/";
