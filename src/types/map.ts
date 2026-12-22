import type { UdeKindId } from "@/lib/ude/kinds";

export interface MapViewState {
  longitude: number;
  latitude: number;
  zoom: number;
  bearing: number;
  pitch: number;
}

/** Deferred coordinate lookup for Adressevælger results (search returns no coords). */
type AddressLookup =
  | { kind: "husnummer"; id: string }
  | { kind: "adresse"; id: string }
  | { kind: "vej"; vejnavn: string; postnr: string };

export interface SearchResult {
  id: string;
  text: string;
  description: string;
  coordinates: [number, number] | null; // [lng, lat]; null until resolved via lookup
  type: "address" | "place";
  lookup?: AddressLookup;
}

export type MapStyle = "klassisk" | "daempet" | "graa" | "moerkt";

export type BaseLayer = "mapant" | "none" | "skaermkort" | "ortofoto" | "osm" | "dtk25" | "historisk_hoeje" | "historisk_lave" | "okort";

export type OverlayId =
  | UdeKindId
  | "contours"
  | "contours25"
  | "kurver5"
  | "kurver10"
  | "hillshade"
  | "stednavne"
  | "matrikel"
  | "dybdemodel"
  | "havbund"
  | "havdybder"
  | "soemaerker"
  | "kurverNorge"
  | "soedybder"
  | "indsoekort"
  | "vrag"
  | "soekort";

export interface OverlayState {
  id: OverlayId;
  enabled: boolean;
  opacity: number;
}
