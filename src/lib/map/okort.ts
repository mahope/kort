import { PMTiles, TileType, type Header } from "pmtiles";
import { latlngToUtm } from "@/lib/geo/utm";
import type { BaseLayer } from "@/types/map";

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

export const OKORT_DTM_NOTE =
  "Uden vegetation: dele af kortet er kun lavet ud fra terrænmodellen, fordi punktskyen ikke kunne hentes. Skov, krat og åbent land er ikke vist, så hvidt betyder ikke skov.";
/** The bold line in the PDF margin when the print touches such a sheet. */
export const OKORT_DTM_WARNING = "Uden vegetation: hvidt betyder ikke skov.";

/**
 * View zoom from which high-DPI screens get only the deeper o-map tiles. Below it (the overview,
 * and zoom 14 where the search lands) the o-map costs what it did before.
 */
export const OKORT_SHARP_FROM_ZOOM = 15;

export type OkortScreenLayer = { tileSize: 128 | 256; minzoom?: number; maxzoom?: number };

/**
 * The o-map's raster layers on screen. MapLibre picks the tile zoom from CSS pixels, so on a 2×
 * screen each 256 px tile pixel fills 2×2 device pixels and the map looks soft. A source declared
 * with 128 px tiles makes MapLibre fetch one zoom level deeper; above the archive's maxzoom (17)
 * it overzooms, so from about zoom 15.5 both sizes fetch the same z17 tiles. The deeper level
 * costs about 4× the tiles per view, so it is used from OKORT_SHARP_FROM_ZOOM only (on every
 * zoom, a desktop overview at zoom 13 loaded 2.5× slower) and not when the browser asks to save
 * data. The sharp layer starts half a zoom level below, drawn over the 256 px one, so zooming
 * across the threshold never shows an empty map while tiles load; only that band loads both.
 * The PDF renders at pixelRatio 1 and keeps 256 px tiles.
 */
export function okortScreenLayers(devicePixelRatio: number, saveData = false): OkortScreenLayer[] {
  if (devicePixelRatio < 1.5 || saveData) return [{ tileSize: 256 }];
  return [
    { tileSize: 256, maxzoom: OKORT_SHARP_FROM_ZOOM },
    { tileSize: 128, minzoom: OKORT_SHARP_FROM_ZOOM - 0.5 },
  ];
}

/** `dtm`: sheets rendered from the terrain model alone ("uden vegetation"), from the archive's dtmCells. */
export type Coverage = Pick<Header, "minLon" | "maxLon" | "minLat" | "maxLat"> & { cells: Set<string>; dtm?: Set<string> };

function cellKey(lng: number, lat: number): string {
  const { easting, northing } = latlngToUtm(lat, lng, 32);
  return `${Math.floor(easting / 1000)},${Math.floor(northing / 1000)}`;
}

export function covers(area: Coverage | null, lng: number, lat: number): boolean {
  if (!area || lng < area.minLon || lng > area.maxLon || lat < area.minLat || lat > area.maxLat) return false;
  return area.cells.has(cellKey(lng, lat));
}

/**
 * The base map actually shown (and printed): a chosen orienteering map whose centre is
 * outside coverage, or whose coverage has not loaded, shows the topo map instead.
 */
export function shownBaseLayer(baseLayer: BaseLayer, area: Coverage | null, lng: number, lat: number): BaseLayer {
  return baseLayer === "okort" && !covers(area, lng, lat) ? "dtk25" : baseLayer;
}

/** The 1 km sheet under the point was rendered without vegetation. */
export function withoutVegetation(area: Coverage | null, lng: number, lat: number): boolean {
  return !!area?.dtm?.size && covers(area, lng, lat) && area.dtm.has(cellKey(lng, lat));
}

/**
 * Any sheet in the box was rendered without vegetation (every 1 km cell the box's UTM extent touches).
 * `bearing`: the print is the box turned by this many degrees about its centre, as the renderer draws it.
 */
export function withoutVegetationIn(
  area: Coverage | null,
  b: { west: number; south: number; east: number; north: number },
  bearing = 0,
): boolean {
  if (!area?.dtm?.size) return false;
  let corners = [[b.west, b.south], [b.west, b.north], [b.east, b.south], [b.east, b.north]]
    .map(([lng, lat]) => latlngToUtm(lat, lng, 32));
  if (bearing) {
    const ce = corners.reduce((s, c) => s + c.easting, 0) / 4, cn = corners.reduce((s, c) => s + c.northing, 0) / 4;
    const a = (bearing * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
    corners = corners.map(({ easting, northing }) => {
      const de = easting - ce, dn = northing - cn;
      return { ...corners[0], easting: ce + de * cos + dn * sin, northing: cn - de * sin + dn * cos };
    });
  }
  const e0 = Math.floor(Math.min(...corners.map(c => c.easting)) / 1000), e1 = Math.floor(Math.max(...corners.map(c => c.easting)) / 1000);
  const n0 = Math.floor(Math.min(...corners.map(c => c.northing)) / 1000), n1 = Math.floor(Math.max(...corners.map(c => c.northing)) / 1000);
  // Test the few DTM cells against the extent: a zoomed-out view spans thousands of cells.
  for (const key of area.dtm) {
    const [e, n] = key.split(",").map(Number);
    if (e >= e0 && e <= e1 && n >= n0 && n <= n1) return true;
  }
  return false;
}

let latest: Coverage | null = null;
/** The coverage once pilotCoverage() has loaded it, for synchronous callers such as the PDF credits. */
export const loadedCoverage = () => latest;

/** Denmark is about 43,000 km²; no archive can hold more 1 km cells than this. Mirrors scripts/okort/cellruns.mjs. */
const MAX_CELLS = 100_000;

const validCells = (cells: unknown): cells is number[][] =>
  Array.isArray(cells) && cells.length <= MAX_CELLS && cells.every((c) => Array.isArray(c) && c.length === 2 && c.every(Number.isInteger));

/**
 * Cell keys "east,north" from the archive metadata: `runs` ([east, north, count] along a row,
 * scripts/okort/cellruns.mjs) in national archives, `pairs` ([east, north]) in the pilot.
 * Null when neither is valid.
 */
export function cellKeys(runs: unknown, pairs: unknown): Set<string> | null {
  if (runs !== undefined) {
    if (!Array.isArray(runs) || !runs.every((r) => Array.isArray(r) && r.length === 3 && r.every(Number.isInteger) && r[2] > 0))
      return null;
    // Bound the expansion before the loop: a corrupt count must not freeze the main thread.
    if ((runs as number[][]).reduce((sum, r) => sum + r[2], 0) > MAX_CELLS) return null;
    const keys = new Set<string>();
    for (const [e, n, count] of runs as number[][]) for (let i = 0; i < count; i++) keys.add(`${e + i},${n}`);
    return keys;
  }
  return validCells(pairs) ? new Set(pairs.map(String)) : null;
}

let pending: Promise<Coverage | null> | undefined;
export function pilotCoverage() {
  return (pending ??= (async () => {
    const archive = new PMTiles(OKORT_ARCHIVE);
    const header = await archive.getHeader();
    if (![TileType.Png, TileType.Webp].includes(header.tileType)) return null;
    const meta = (await archive.getMetadata()) as Record<string, unknown>;
    const cells = cellKeys(meta.cellRuns, meta.cells);
    if (!cells) return null;
    // An archive without (valid) DTM cells is all point cloud.
    const dtm = cellKeys(meta.dtmCellRuns, meta.dtmCells) ?? undefined;
    return { ...header, cells, ...(dtm?.size ? { dtm } : {}) };
  })().catch(() => null).then(area => {
    if (!area) pending = undefined;
    latest = area;
    return area;
  }));
}
