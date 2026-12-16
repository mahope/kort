import { useOfflineStore, type OfflineArea } from "@/stores/offlineStore";
import { depthArchive, SOEKORT_URL } from "@/lib/map/soekortStyle";
import { deleteTiles, downloadTiles } from "./download";
import { legacyOutsideTileUrls, migrateLegacyTileKeys } from "./legacyKeys";
import { areaTileUrls, offlineCacheKey } from "./tiles";

/**
 * Cache holding saved tiles; keep identical to OFFLINE_CACHE in public/sw.js.
 * v2: keys are token-free. The service worker deletes unknown caches on
 * activate, so the token-keyed v1 entries do not linger as orphans.
 */
export const OFFLINE_CACHE_NAME = "topoprint-offline-v2";

export function savedChart(area: OfflineArea) {
  return area.layerIds.includes("soekort") ? area.soekortUrl ?? depthArchive().url : undefined;
}

function savedUrls(area: OfflineArea) {
  const urls = areaTileUrls(area.bounds, area.layerIds.filter((id) => id !== "soekort"));
  const chart = savedChart(area);
  if (chart) urls.push(chart);
  return urls;
}

/** Keep files shared by other areas, including older archive versions. */
export function urlsOnlyIn(area: OfflineArea, others: OfflineArea[]): string[] {
  const urls = (a: OfflineArea) => [...savedUrls(a), ...legacyOutsideTileUrls(a)];
  const keep = new Set(others.flatMap(urls));
  return urls(area).filter((u) => !keep.has(u));
}

/** Switch all references to the shared file only after the worker stored its replacement. */
export async function updateSavedCharts() {
  const cache = await caches.open(OFFLINE_CACHE_NAME);
  const old = new Set(useOfflineStore.getState().areas.map(savedChart).filter((u): u is string => !!u && u !== SOEKORT_URL));
  if (!old.size) return;
  const sizes = new Map<string, number>();
  for (const url of old) {
    const response = await cache.match(offlineCacheKey(url));
    sizes.set(url, response ? (await response.blob()).size : 0);
  }
  const result = await downloadTiles([SOEKORT_URL], { cancelled: () => false, paused: () => false }, () => {});
  if (!result.storedUrls.includes(SOEKORT_URL)) throw new Error("Hentningen mislykkedes. Prøv igen, når du har net og ledig plads.");
  useOfflineStore.setState(({ areas }) => ({
    areas: areas.map((area) => {
      const url = savedChart(area);
      if (!url || !old.has(url)) return area;
      const previous = sizes.get(url) ?? 0;
      return {
        ...area,
        soekortUrl: SOEKORT_URL,
        bytes: Math.max(0, area.bytes - previous) + result.bytes,
      };
    }),
  }));
  await deleteTiles([...old]);
}

/**
 * Ids of saved areas whose tiles the browser has evicted or cleared: none of
 * their tiles is left. Checks every tile against one listing of the cache, so
 * a partial download that missed a few tiles is kept. Areas without any tile
 * url cannot be checked and are left alone.
 */
export async function findMissingAreas(
  areas: OfflineArea[],
  cache: { keys: () => Promise<readonly Request[]> }
): Promise<string[]> {
  const present = new Set((await cache.keys()).map((r) => r.url));
  const missing: string[] = [];
  for (const area of areas) {
    const urls = savedUrls(area);
    if (urls.length === 0) continue;
    if (!urls.some((u) => present.has(offlineCacheKey(u)))) missing.push(area.id);
  }
  return missing;
}

/** Set once the saved tiles sit under the tile-route keys (see legacyKeys.ts). */
const KEYS_MIGRATED_FLAG = "offline-tile-keys";
const KEYS_MIGRATED_VALUE = "tile-route";
let migration: Promise<boolean> | null = null;

/**
 * Moves areas saved before the tile route to the new keys, once per browser.
 * Resolves true once the saved tiles sit under the current keys, false if the
 * move failed (e.g. storage full); then the flag stays unset and the next load
 * tries again. Until then the service worker falls back to the old keys.
 */
export function ensureOfflineKeysMigrated(): Promise<boolean> {
  migration ??= (async () => {
    if (typeof caches === "undefined" || typeof localStorage === "undefined") return false;
    if (localStorage.getItem(KEYS_MIGRATED_FLAG) === KEYS_MIGRATED_VALUE) return true;
    const areas = useOfflineStore.getState().areas;
    if (areas.length > 0) await migrateLegacyTileKeys(areas, await caches.open(OFFLINE_CACHE_NAME));
    localStorage.setItem(KEYS_MIGRATED_FLAG, KEYS_MIGRATED_VALUE);
    return true;
  })().catch(() => {
    migration = null;
    return false;
  });
  return migration;
}

/**
 * Removes saved areas whose tiles the browser has evicted, and returns their
 * ids. Does nothing until the key migration has succeeded: before that, areas
 * saved under the old keys would look evicted.
 */
export async function dropEvictedAreas(): Promise<string[]> {
  if (!(await ensureOfflineKeysMigrated())) return [];
  const cache = await caches.open(OFFLINE_CACHE_NAME);
  const { areas, removeArea } = useOfflineStore.getState();
  const missing = await findMissingAreas(areas, cache);
  for (const id of missing) removeArea(id);
  return missing;
}
