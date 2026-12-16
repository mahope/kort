import { useOfflineStore, type OfflineArea } from "@/stores/offlineStore";
import { depthArchive, SOEKORT_URL } from "@/lib/map/soekortStyle";
import { deleteTiles, downloadTiles, type DownloadResult } from "./download";
import { legacyOutsideTileUrls, migrateLegacyTileKeys } from "./legacyKeys";
import { areaTileUrls, offlineCacheKey } from "./tiles";

/**
 * Cache holding saved tiles; keep identical to OFFLINE_CACHE in public/sw.js.
 * v2: keys are token-free. The service worker deletes unknown caches on
 * activate, so the token-keyed v1 entries do not linger as orphans.
 */
export const OFFLINE_CACHE_NAME = "topoprint-offline-v2";

export const CHART_KEY = offlineCacheKey(SOEKORT_URL);

async function refreshAreas() {
  await useOfflineStore.persist.rehydrate();
  if (!useOfflineStore.persist.hasHydrated()) throw new Error("Kunne ikke læse gemte områder.");
}

// The lock covers both cache changes and the corresponding localStorage write.
// A waiting tab may have loaded its Zustand snapshot long before taking the lock.
function withAreaLock<T>(operation: () => Promise<T>): Promise<T> {
  const run = async () => {
    await refreshAreas();
    const { areas } = useOfflineStore.getState();
    if (areas.some((a) => a.soekortUrl && a.soekortUrl !== savedChart(a))) {
      useOfflineStore.setState({ areas: areas.map((a) => a.soekortUrl ? { ...a, soekortUrl: savedChart(a) } : a) });
    }
    return operation();
  };
  return navigator.locks ? navigator.locks.request("offline-download", run) : run();
}

export function savedChart(area: OfflineArea) {
  return area.layerIds.includes("soekort") ? offlineCacheKey(area.soekortUrl ?? depthArchive().url) : undefined;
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
  const keep = new Set(others.flatMap(urls).map(offlineCacheKey));
  return urls(area).filter((u) => !keep.has(offlineCacheKey(u)));
}

export function saveOfflineArea(
  plan: Pick<OfflineArea, "bounds" | "layerIds">,
  download: () => Promise<DownloadResult>
) {
  return withAreaLock(async () => {
    const result = await download();
    if (!navigator.locks) await refreshAreas();
    const chart = plan.layerIds.includes("soekort");
    const area: OfflineArea = {
      ...plan,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      soekortUrl: chart ? CHART_KEY : undefined,
      soekortStored: chart ? result.storedUrls.includes(SOEKORT_URL) : undefined,
      tileCount: result.done,
      bytes: result.bytes,
      failedCount: result.failed,
    };
    const { areas, addArea } = useOfflineStore.getState();
    if (result.cancelled) {
      const removable = new Set(urlsOnlyIn(area, areas).map(offlineCacheKey));
      await deleteTiles(result.storedUrls.filter((url) => removable.has(offlineCacheKey(url))));
    } else if (result.done > 0) {
      addArea(area);
    }
    return result;
  });
}

export function removeOfflineArea(id: string) {
  return withAreaLock(async () => {
    const { areas } = useOfflineStore.getState();
    const area = areas.find((a) => a.id === id);
    if (!area) return;
    await deleteTiles(urlsOnlyIn(area, areas.filter((a) => a.id !== id)));
    if (!navigator.locks) await refreshAreas();
    useOfflineStore.getState().removeArea(id);
  });
}

export function updateSavedCharts() {
  return withAreaLock(upgradeCharts);
}

/** Switch all references to the shared file only after the worker stored its replacement. */
async function upgradeCharts() {
  const cache = await caches.open(OFFLINE_CACHE_NAME);
  const old = new Set(useOfflineStore.getState().areas.map(savedChart).filter((u): u is string => !!u && u !== CHART_KEY));
  if (!old.size) return;
  const sizes = new Map<string, number>();
  for (const url of old) {
    const response = await cache.match(url);
    sizes.set(url, response ? (await response.blob()).size : 0);
  }
  const result = await downloadTiles([SOEKORT_URL], { cancelled: () => false, paused: () => false }, () => {});
  if (!result.storedUrls.includes(SOEKORT_URL)) throw new Error("Hentningen mislykkedes. Prøv igen, når du har net og ledig plads.");
  if (!navigator.locks) await refreshAreas();
  useOfflineStore.setState(({ areas }) => ({
    areas: areas.map((area) => {
      const url = savedChart(area);
      if (!url || !old.has(url)) return area;
      const previous = sizes.get(url) ?? 0;
      // Older partial downloads did not record which file failed.
      const missing = area.soekortStored === false ||
        (area.soekortStored === undefined && !!area.failedCount && !previous);
      return {
        ...area,
        soekortUrl: CHART_KEY,
        soekortStored: true,
        tileCount: area.tileCount + Number(missing),
        failedCount: missing ? Math.max(0, (area.failedCount ?? 0) - 1) : area.failedCount,
        bytes: Math.max(0, area.bytes - (missing ? 0 : previous)) + result.bytes,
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
export function dropEvictedAreas() {
  return withAreaLock(dropMissing);
}

async function dropMissing(): Promise<string[]> {
  if (!(await ensureOfflineKeysMigrated())) return [];
  const cache = await caches.open(OFFLINE_CACHE_NAME);
  const { areas } = useOfflineStore.getState();
  const missing = await findMissingAreas(areas, cache);
  if (!missing.length) return [];
  if (!navigator.locks) await refreshAreas();
  // Without Web Locks an upgrade may have replaced the evicted archive.
  const evicted = new Map(areas.filter((a) => missing.includes(a.id)).map((a) => [a.id, savedChart(a)]));
  const removed: string[] = [];
  const remaining = useOfflineStore.getState().areas.filter((a) => {
    if (!evicted.has(a.id) || evicted.get(a.id) !== savedChart(a)) return true;
    removed.push(a.id);
    return false;
  });
  if (removed.length) useOfflineStore.setState({ areas: remaining });
  return removed;
}
