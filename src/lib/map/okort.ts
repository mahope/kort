import { PMTiles, TileType, type Header } from "pmtiles";
import { latlngToUtm } from "@/lib/geo/utm";

export const OKORT_ARCHIVE = process.env.NEXT_PUBLIC_OKORT_URL || "https://tiles.mahoje.dk/okort-pilot.pmtiles";
export const OKORT_URL = "pmtiles://" + OKORT_ARCHIVE;
const OKORT_KDS = "Orienteringskort genereret med Karttapullautin fra Danmarks Højdemodel og GeoDanmark, Klimadatastyrelsen";
/** Plain text for the PDF footer and /kilder. */
export const OKORT_CREDIT = OKORT_KDS + ". Stier: © OpenStreetMap-bidragydere (ODbL)";
/** MapLibre attribution: OSM asks for a link to its copyright page on interactive maps. */
export const OKORT_ATTRIBUTION =
  OKORT_KDS + ". Stier: &copy; <a href='https://www.openstreetmap.org/copyright'>OpenStreetMap</a>-bidragydere (ODbL)";
export const OKORT_NOTE =
  "Beta. Kortet er ikke kontrolleret i felten og må ikke bruges til konkurrencer uden kortlægning.";
export const OKORT_LEGEND =
  "Gul viser åbent land, grøn viser tæt vegetation, blå viser vand, brune linjer er højdekurver og sorte linjer er stier, veje og klipper.";

export type Coverage = Pick<Header, "minLon" | "maxLon" | "minLat" | "maxLat"> & { cells: Set<string> };

export function covers(area: Coverage | null, lng: number, lat: number): boolean {
  if (!area || lng < area.minLon || lng > area.maxLon || lat < area.minLat || lat > area.maxLat) return false;
  const { easting, northing } = latlngToUtm(lat, lng, 32);
  return area.cells.has(`${Math.floor(easting / 1000)},${Math.floor(northing / 1000)}`);
}

let pending: Promise<Coverage | null> | undefined;
export function pilotCoverage() {
  return (pending ??= (async () => {
    const archive = new PMTiles(OKORT_ARCHIVE);
    const header = await archive.getHeader();
    if (![TileType.Png, TileType.Webp].includes(header.tileType)) return null;
    const { cells } = (await archive.getMetadata()) as { cells: number[][] };
    if (!Array.isArray(cells) || !cells.every((c) => Array.isArray(c) && c.length === 2 && c.every(Number.isInteger)))
      return null;
    return { ...header, cells: new Set(cells.map(String)) };
  })().catch(() => null).then(area => {
    if (!area) pending = undefined;
    return area;
  }));
}
