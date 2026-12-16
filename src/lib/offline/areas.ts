import { useOfflineStore, type OfflineArea } from "@/stores/offlineStore";
import { deleteTiles, type WorkerSend } from "./download";
import { legacyOutsideTileUrls, migrateLegacyTileKeys } from "./legacyKeys";
import { areaTileUrls, offlineCacheKey } from "./tiles";

/**
 * Cache holding saved tiles; keep identical to OFFLINE_CACHE in public/sw.js.
 * v2: keys are token-free. The service worker deletes unknown caches on
 * activate, so the token-keyed v1 entries do not linger as orphans.
 */
export const OFFLINE_CACHE_NAME = "topoprint-offline-v2";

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
    const urls = areaTileUrls(area.bounds, area.layerIds);
    if (urls.length === 0) continue;
    if (!urls.some((u) => present.has(offlineCacheKey(u)))) missing.push(area.id);
  }
  return missing;
}

/** Set once the saved tiles sit under the tile-route keys (see legacyKeys.ts). */
const KEYS_MIGRATED_FLAG = "offline-tile-keys";
const KEYS_MIGRATED_VALUE = "tile-route";
let migration: Promise<boolean> | null = null;

// The promise covers this tab. Web Locks also serialize cache writes across tabs.
function withAreaLock<T>(run: () => Promise<T>): Promise<T> {
  return typeof navigator !== "undefined" && navigator.locks
    ? navigator.locks.request("offline-area-keys", run)
    : run();
}

/**
 * Moves areas saved before the tile route to the new keys, once per browser.
 * Resolves true once the saved tiles sit under the current keys, false if the
 * move failed (e.g. storage full); then the flag stays unset and the next load
 * tries again. Until then the service worker falls back to the old keys.
 */
export function ensureOfflineKeysMigrated(): Promise<boolean> {
  migration ??= withAreaLock(async () => {
    if (typeof caches === "undefined" || typeof localStorage === "undefined") return false;
    if (localStorage.getItem(KEYS_MIGRATED_FLAG) === KEYS_MIGRATED_VALUE) return true;
    const areas = useOfflineStore.getState().areas;
    if (areas.length > 0) await migrateLegacyTileKeys(areas, await caches.open(OFFLINE_CACHE_NAME));
    localStorage.setItem(KEYS_MIGRATED_FLAG, KEYS_MIGRATED_VALUE);
    return true;
  }).catch(() => {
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

/** Urls used by other saved areas must survive when one area is removed. */
export function urlsOnlyIn(
  area: OfflineArea, others: OfflineArea[], legacyKeys?: ReadonlySet<string>, allLegacy = false
): string[] {
  // Also the old keys of tiles outside the current bounds, which no current url reaches.
  const urls = (a: OfflineArea) => {
    const current = areaTileUrls(a.bounds, a.layerIds);
    if (!legacyKeys?.size) return current;
    return current.concat(legacyOutsideTileUrls(a, legacyKeys, allLegacy));
  };
  const keep = new Set(others.flatMap(urls));
  return urls(area).filter((u) => !keep.has(u));
}

export async function deleteOfflineArea(area: OfflineArea, send?: WorkerSend): Promise<void> {
  const migrated = await ensureOfflineKeysMigrated();
  await withAreaLock(async () => {
    const { areas, removeArea } = useOfflineStore.getState();
    const others = areas.filter((a) => a.id !== area.id);
    // Successful migration drops every outside key. Only an interrupted
    // migration needs a cache listing, shared by the area and its neighbours.
    const legacyKeys = migrated ? undefined : await savedKeys();
    const urls = urlsOnlyIn(area, others, legacyKeys);
    const deleted = await deleteTiles(urls, send);
    if (!deleted && urls.length) {
      const present = await savedKeys();
      const candidates = migrated ? urls : urlsOnlyIn(area, others, present, true);
      if (candidates.some((u) => present.has(offlineCacheKey(u)))) {
        throw new Error("Der er stadig gemte fliser. Prøv igen.");
      }
    }
    removeArea(area.id);
  });
}

async function savedKeys(): Promise<Set<string>> {
  const cache = await caches.open(OFFLINE_CACHE_NAME);
  return new Set((await cache.keys()).map((r) => r.url));
}
