// Bump these on any caching-logic change so activate() purges stale caches —
// e.g. address-search responses that the previous version wrongly stored as tiles.
const CACHE_NAME = "topoprint-v3";
const TILE_CACHE = "topoprint-tiles-v3";
// Areas saved on purpose ("Gem området"). Kept apart from TILE_CACHE so the
// 3,000-entry trim never evicts them, and never revalidated: the user chose them.
const OFFLINE_CACHE = "topoprint-offline-v2";
// Keep in sync with OFFLINE_CONCURRENCY / hosts in src/lib/offline/tiles.ts
// (the worker is plain JS and cannot import it).
const OFFLINE_CONCURRENCY = 6;
const OFFLINE_MAX_BATCH = 24;
// Only Dataforsyningen tiles and our own tile route (/api/tiles, the Danish
// layers via Datafordeleren) may be bulk-fetched (OSM's policy forbids it).
const OFFLINE_HOSTS = ["api.dataforsyningen.dk"];
const TILE_ROUTE_PREFIX = "/api/tiles/";
// Our own PMTiles archives (the søkort) may be saved as one whole file; the
// map then reads them with range requests, which are answered from that copy.
// Keep in sync with NEXT_PUBLIC_SOEKORT_URL (src/lib/map/soekortStyle.ts).
const OFFLINE_FILE_HOSTS = ["tiles.mahoje.dk"];

function isTileRoute(url) {
  return url.origin === self.location.origin && url.pathname.startsWith(TILE_ROUTE_PREFIX) && !/^\/api\/tiles\/(gl|fo|fi|se|mapant)\//.test(url.pathname);
}

function isOfflineFile(url) {
  return url.protocol === "https:" && OFFLINE_FILE_HOSTS.includes(url.hostname) && url.pathname.endsWith(".pmtiles");
}

// A whole, readable PMTiles v3 archive: the 127-byte header ("PMTiles",
// version byte 3), every section it points to (root directory, metadata, leaf
// directories, tile data; u64 offset and length pairs from byte 8) inside the
// file, tiles to read, and a root directory that unpacks to at least one entry.
// A cut-off download has a valid header but ends before its tile data; an empty
// or broken archive has no root directory or tiles.
const PMTILES_HEADER_BYTES = 127;
async function isPmtiles(blob) {
  if (blob.size < PMTILES_HEADER_BYTES) return false;
  const head = new Uint8Array(await blob.slice(0, PMTILES_HEADER_BYTES).arrayBuffer());
  if (String.fromCharCode(...head.subarray(0, 7)) !== "PMTiles" || head[7] !== 3) return false;
  const view = new DataView(head.buffer);
  for (let at = 8; at < 72; at += 16) {
    const end = view.getBigUint64(at, true) + view.getBigUint64(at + 8, true);
    if (end > BigInt(blob.size)) return false;
  }
  const rootOffset = Number(view.getBigUint64(8, true));
  const rootLength = Number(view.getBigUint64(16, true));
  // Tile data length (byte 64) and number of addressed tiles (byte 72).
  if (rootOffset < PMTILES_HEADER_BYTES || rootLength === 0) return false;
  if (view.getBigUint64(64, true) === 0n || view.getBigUint64(72, true) === 0n) return false;
  try {
    const root = await unpackDirectory(blob.slice(rootOffset, rootOffset + rootLength), head[97]);
    // A directory starts with its entry count (a varint): 0 means no tiles.
    return root.length > 0 && root[0] !== 0;
  } catch {
    return false;
  }
}

// Internal compression (byte 97): 1 none, 2 gzip (what our build writes).
async function unpackDirectory(blob, compression) {
  if (compression === 1) return new Uint8Array(await blob.arrayBuffer());
  if (compression !== 2) throw new Error("unsupported compression");
  const stream = blob.stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
// One A4 print at 300 dpi needs 88-98 tiles, so 3,000 covers roughly 30 prints
// or a long browsing session while staying within a few hundred MB.
const MAX_TILE_ENTRIES = 3000;
// Cached tiles are revalidated at most once per this interval.
const TILE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const FETCHED_AT_HEADER = "x-sw-fetched-at";

const APP_SHELL = ["/", "/om", "/topografisk-kort-print"];
const STATIC_PREFIX = "/_next/static/";
// Cache entry listing the /_next/static/ files the current build's shell uses.
const BUILD_KEY = "/__build-assets";

// Install: pre-cache app shell
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      // Cache each resource individually so one failing entry (e.g. a 500
      // mid-deploy) does not abort the whole install like cache.addAll would.
      .then((cache) =>
        Promise.allSettled([
          cache.add("/offline.html"),
          cache.add("/icon.svg"),
          syncStaticAssets(cache),
        ])
      )
      .then(() => self.skipWaiting())
  );
});

// Activate: clean old caches
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME && key !== TILE_CACHE && key !== OFFLINE_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => caches.open(TILE_CACHE))
      .then((cache) => trimCache(cache, MAX_TILE_ENTRIES))
      .then(() => self.clients.claim())
  );
});

// Fetch strategies
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Skip non-GET requests
  if (event.request.method !== "GET") return;

  // DAWA address/place search: network-first.
  // Must be checked BEFORE the tile branch — DAWA and the tile services share
  // the api.dataforsyningen.dk host, so distinguish them by path. Otherwise
  // search responses get cached with the tile strategy and never revalidate.
  if (
    (url.hostname === "api.dataforsyningen.dk" &&
      (url.pathname.startsWith("/adresser") ||
        url.pathname.startsWith("/stednavne"))) ||
    url.hostname === "dawa.aws.dk"
  ) {
    event.respondWith(networkFirst(event.request));
    return;
  }

  // A saved PMTiles file answers the range requests itself; otherwise the network.
  if (isOfflineFile(url)) {
    event.respondWith(offlineFileStrategy(event.request));
    return;
  }

  // Map tiles: cache-first, revalidated at most once per 24 h. Our own tile
  // route is same-origin, so it must be caught before the same-origin branch.
  if (
    isTileRoute(url) ||
    url.hostname === "api.dataforsyningen.dk" ||
    url.hostname === "tile.openstreetmap.org" ||
    url.hostname === "cdn.dataforsyningen.dk"
  ) {
    event.respondWith(tileStrategy(event.request, event));
    return;
  }

  // App navigation: network-first, then the cached page, and only then the
  // offline page. ignoreSearch lets deep links (?lat=...) use the cached shell.
  if (event.request.mode === "navigate") {
    event.respondWith(navigationStrategy(event, url));
    return;
  }

  // JS/CSS assets: cache-first (hashed filenames). Map label glyphs
  // (public/glyphs) never change, so offline maps keep their text.
  if (
    url.pathname.match(/\/_next\/static\//) ||
    url.pathname.match(/\.(?:js|css|woff2?)$/) ||
    (url.origin === self.location.origin && url.pathname.startsWith("/glyphs/"))
  ) {
    event.respondWith(cacheFirst(event.request));
    return;
  }

  // Browser-managed requests preserve cancellation and priority on rapid pans.
  // Neither place searches nor national proxy tiles belong to the app shell.
  if (url.origin === self.location.origin &&
      (url.pathname === "/api/stednavne" || url.pathname.startsWith(TILE_ROUTE_PREFIX))) return;

  // Other same-origin files (icons, manifest): serve precached copies, else network.
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(event.request).then((r) => r || fetch(event.request))
    );
  }
});

async function navigationStrategy(event, url) {
  const request = event.request;
  try {
    const response = await fetch(request);
    if (response.ok && url.origin === self.location.origin) {
      const cache = await caches.open(CACHE_NAME);
      // Query strings (deep links) share the page's entry.
      const copy = response.clone();
      const update = url.pathname === "/"
        ? syncStaticAssets(cache, copy)
        : APP_SHELL.includes(url.pathname)
          ? cacheShellPage(cache, url.pathname, copy)
          : cache.put(url.pathname, copy);
      event.waitUntil(update.catch(() => null));
    }
    return response;
  } catch {
    const cached = await caches.match(url.pathname, { ignoreSearch: true });
    return (
      cached ||
      (await caches.match("/offline.html")) ||
      new Response("Offline", { status: 503 })
    );
  }
}

// Hashed build assets are only requested before the worker controls the page
// on first visit, so fetch them from the shell HTML (and its CSS). When the set
// differs from the one stored last time (a new deploy), drop the old build's
// files so the cache doesn't grow by one bundle generation per deploy.
async function cacheShellPage(cache, path, response, pending = new Map()) {
  const html = await response.clone().text();
  const found = new Set(
    html.match(/\/_next\/static\/[^"'\\\s)<>]+/g) || []
  );
  if (found.size === 0) throw new Error("Missing shell assets");
  const css = [...found].filter((u) => u.endsWith(".css"));
  for (const href of css) {
    try {
      const text = await (await fetch(href)).text();
      for (const m of text.match(/\/_next\/static\/media\/[^"')\s]+/g) || []) {
        found.add(m);
      }
    } catch {}
  }
  await Promise.all([...found].map((u) => {
    if (!pending.has(u)) {
      pending.set(u, cache.match(u).then((hit) => hit || cache.add(u)));
    }
    return pending.get(u);
  }));
  // Publish HTML last so failed downloads leave a usable offline page.
  await cache.put(path, response);
  return found;
}

async function pruneShellAssets(cache, found) {
  const signature = JSON.stringify([...found].sort());
  const previous = await cache.match(BUILD_KEY);
  if (previous && (await previous.text()) === signature) return;
  const keys = await cache.keys();
  await Promise.all(
    keys
      .filter((req) => {
        const u = new URL(req.url);
        return (
          u.pathname.startsWith(STATIC_PREFIX) &&
          !activeAssets.has(req.url) && !found.has(u.pathname + u.search)
        );
      })
      .map((req) => cache.delete(req))
  );
  activeAssets.clear();
  await cache.put(BUILD_KEY, new Response(signature));
}

// The page reports the same-origin assets it loaded (fonts, lazy chunks).
self.addEventListener("message", (event) => {
  const data = event.data;
  if (data && (data.type === "OFFLINE_FETCH" || data.type === "OFFLINE_DELETE")) {
    const port = event.ports && event.ports[0];
    event.waitUntil(
      (data.type === "OFFLINE_FETCH"
        ? offlineFetch(data.urls)
        : offlineDelete(data.urls)
      )
        .catch((err) => ({ error: String(err) }))
        .then((result) => port && port.postMessage(result))
    );
    return;
  }
  if (!data || data.type !== "CACHE_URLS" || !Array.isArray(data.urls)) return;
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        data.urls
          .map((u) => {
            if (typeof u !== "string") return null;
            // Resolve first: "/_next/static/../x" must not slip past the prefix.
            const parsed = new URL(u, self.location.origin);
            return parsed.origin === self.location.origin &&
              parsed.pathname.startsWith(STATIC_PREFIX)
              ? parsed.pathname + parsed.search
              : null;
          })
          .filter(Boolean)
          .map(async (u) => {
            if (!(await cache.match(u))) await cache.add(u);
          })
      )
    )
  );
});

// Cache key without the access token or key, so saved areas survive a rotation.
// Keep identical to offlineCacheKey() in src/lib/offline/tiles.ts.
function offlineKey(url) {
  const u = new URL(url);
  u.searchParams.delete("token");
  u.searchParams.delete("apikey");
  return u.href;
}

function offlineUrls(urls, limit) {
  if (!Array.isArray(urls)) return [];
  return urls
    .filter((u) => typeof u === "string")
    .map((u) => {
      try {
        return new URL(u);
      } catch {
        return null;
      }
    })
    .filter(
      (u) => u && (isTileRoute(u) || isOfflineFile(u) || (u.protocol === "https:" && OFFLINE_HOSTS.includes(u.hostname)))
    )
    .slice(0, limit)
    .map((u) => u.href);
}

// Fetch a small batch of tiles (at most OFFLINE_CONCURRENCY in flight) into the
// offline cache. The page sends batches one at a time, so the total stays
// within the limit and it can pause/cancel between batches.
async function offlineFetch(urls) {
  const list = offlineUrls(urls, OFFLINE_MAX_BATCH);
  const cache = await caches.open(OFFLINE_CACHE);
  const stored = [];
  const failed = [];
  let next = 0;
  let rateLimited = false;
  async function worker() {
    while (next < list.length && !rateLimited) {
      const url = list[next++];
      try {
        const response = await fetch(url, { mode: "cors" });
        // Dataforsyningen asks for modest load: stop on throttling instead of
        // pushing on through the rest of the list.
        if (response.status === 429 || response.status === 503) {
          rateLimited = true;
          throw new Error("rate limited");
        }
        const type = response.headers.get("content-type") || "";
        const file = isOfflineFile(new URL(url));
        // WMS errors come back as 200 + XML: only keep real images (or the whole archive).
        if (!response.ok || (!file && !type.startsWith("image/")) || (file && response.status !== 200)) {
          throw new Error("bad");
        }
        const blob = await response.blob();
        // A host error page can come back as 200 too: keep only a real PMTiles v3 archive.
        if (file && !(await isPmtiles(blob))) throw new Error("not a PMTiles file");
        const headers = { "content-type": type };
        // The PMTiles reader checks that every range comes from the same file version.
        const etag = response.headers.get("etag");
        if (file && etag) headers.etag = etag;
        await cache.put(offlineKey(url), new Response(blob, { status: 200, headers }));
        if (file) savedFileChecks.delete(offlineKey(url));
        stored.push({ url, bytes: blob.size });
      } catch {
        failed.push(url);
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(OFFLINE_CONCURRENCY, list.length) }, worker)
  );
  // Tiles no worker got to are failed too, so the page can report them.
  for (; next < list.length; next++) failed.push(list[next]);
  return { stored, failed, rateLimited };
}

async function offlineDelete(urls) {
  const cache = await caches.open(OFFLINE_CACHE);
  let deleted = 0;
  for (const u of offlineUrls(urls, 5000)) {
    savedFileChecks.delete(offlineKey(u));
    if (await cache.delete(offlineKey(u))) deleted++;
    // Tiles not yet moved to the tile route's keys (see legacyOfflineKey).
    const legacy = legacyOfflineKey(u);
    if (legacy && (await cache.delete(legacy))) deleted++;
  }
  return { deleted };
}

// Areas saved before the tile route sit under their old Dataforsyningen keys
// until the page has moved them (src/lib/offline/legacyKeys.ts; keep these
// templates identical to LEGACY_TILE_TEMPLATES there, minus the token, which
// the key leaves out anyway). Keyed by "<route layer>.<format>".
const LEGACY_WMS =
  "service=WMS&version=1.1.1&request=GetMap&SRS=EPSG:3857&WIDTH=256&HEIGHT=256";
const LEGACY_DHM = `https://api.dataforsyningen.dk/dhm_DAF?${LEGACY_WMS}&STYLES=&TRANSPARENT=TRUE&FORMAT=image/png`;
function legacyWms(service, layers, rest = "TRANSPARENT=TRUE&FORMAT=image/png") {
  return `https://api.dataforsyningen.dk/${service}?${LEGACY_WMS}&LAYERS=${layers}&STYLES=default&${rest}&BBOX={bbox}`;
}
const LEGACY_ROUTE_TEMPLATES = {
  "ortofoto.jpg":
    "https://api.dataforsyningen.dk/orto_foraar_webm_DAF?service=WMTS&request=GetTile&version=1.0.0" +
    "&layer=orto_foraar_webm&style=default&TileMatrixSet=DFD_GoogleMapsCompatible" +
    "&TileMatrix={z}&TileRow={y}&TileCol={x}&format=image/jpeg",
  "dtk25.jpg": legacyWms("dtk_25_DAF", "DTK25", "TRANSPARENT=FALSE&FORMAT=image/jpeg"),
  "historisk_hoeje.png": legacyWms("topo20_hoeje_maalebordsblade_DAF", "dtk_hoeje_maalebordsblade"),
  "historisk_lave.png": legacyWms("topo20_lave_maalebordsblade_DAF", "dtk_lave_maalebordsblade"),
  "stednavne.png": legacyWms("danske_stednavne_DAF", "danske_stednavne"),
  "contours.png": `${LEGACY_DHM}&LAYERS=dhm_kurve_0_5_m&BBOX={bbox}`,
  "contours25.png": `${LEGACY_DHM}&LAYERS=dhm_kurve_traditionel&BBOX={bbox}`,
  "hillshade.png": `${LEGACY_DHM}&LAYERS=dhm_terraen_skyggekort&BBOX={bbox}`,
};

// Same arithmetic as tileBBox3857 in src/lib/tiles/bbox.ts.
function tileBBox3857(z, x, y) {
  const r = 6378137;
  const world = 2 * Math.PI * r;
  const originX = -Math.PI * r;
  const tilesAtZoom = 2 ** z;
  const extent = world / tilesAtZoom;
  const gridMinY = Math.PI * r - world;
  const row = tilesAtZoom - y - 1;
  return `${originX + x * extent},${gridMinY + row * extent},${originX + (x + 1) * extent},${gridMinY + (row + 1) * extent}`;
}

function legacyOfflineKey(url) {
  const u = new URL(url);
  // The cadastre moved from forvaltning2_udv to wms/forvaltning2 with the same query.
  if (u.hostname === "api.dataforsyningen.dk" && u.pathname === "/wms/forvaltning2") {
    u.pathname = "/forvaltning2_udv";
    return offlineKey(u.href);
  }
  if (!isTileRoute(u)) return null;
  const m = u.pathname.slice(TILE_ROUTE_PREFIX.length).match(/^(\w+)\/(\d+)\/(\d+)\/(\d+)\.(png|jpg)$/);
  const template = m && LEGACY_ROUTE_TEMPLATES[`${m[1]}.${m[5]}`];
  if (!template) return null;
  const [z, x, y] = [m[2], m[3], m[4]].map(Number);
  return offlineKey(
    template
      .replace("{z}", z)
      .replace("{x}", x)
      .replace("{y}", y)
      .replace("{bbox}", tileBBox3857(z, x, y))
  );
}

async function savedTile(url) {
  const cache = await caches.open(OFFLINE_CACHE);
  const key = offlineKey(url);
  const saved = await cache.match(key);
  if (saved) return saved;
  const legacy = legacyOfflineKey(url);
  if (!legacy) return undefined;
  // The page may move the tile between the two lookups: then it sits under
  // the new key again.
  return (await cache.match(legacy)) || cache.match(key);
}

// Share the in-flight validation and its Blob until the file is replaced,
// removed or the worker stops. A cache miss must not hide a later download.
const savedFileChecks = new Map();

async function usableSavedFile(url) {
  const key = offlineKey(url);
  if (savedFileChecks.has(key)) return savedFileChecks.get(key);
  const check = readSavedFile(url);
  savedFileChecks.set(key, check);
  let file;
  try {
    file = await check;
    return file;
  } finally {
    if (!file && savedFileChecks.get(key) === check) savedFileChecks.delete(key);
  }
}

async function readSavedFile(url) {
  const cache = await caches.open(OFFLINE_CACHE);
  const key = offlineKey(url);
  const response = await cache.match(key);
  if (!response) return null;
  const blob = await response.blob();
  if (!(await isPmtiles(blob))) {
    // Unreadable as an archive: drop it, so the map reads the host's file.
    await cache.delete(key);
    return null;
  }
  let head;
  try {
    head = await fetch(url, { method: "HEAD", mode: "cors" });
  } catch {
    // Offline: the saved copy is all there is.
    return { response, blob };
  }
  if (!head.ok) return { response, blob };
  const savedEtag = response.headers.get("etag");
  const hostEtag = head.headers.get("etag");
  const hostLength = head.headers.get("content-length");
  const stale =
    Boolean(savedEtag && hostEtag && savedEtag !== hostEtag) ||
    (hostLength !== null && Number(hostLength) !== blob.size);
  return { response, blob, stale };
}

// A saved whole file: answer "Range: bytes=a-b" with that slice (206), as the
// file server does. Prefer the host for stale copies, with an offline fallback.
async function offlineFileStrategy(request) {
  const saved = await usableSavedFile(request.url);
  if (!saved) return fetch(request);
  if (saved.stale) {
    try {
      const fresh = await fetch(request);
      if (fresh.ok) return fresh;
    } catch {
      // The network can disappear after HEAD succeeded.
    }
  }
  const { blob } = saved;
  const headers = new Headers({ "content-type": saved.response.headers.get("content-type") || "application/octet-stream" });
  const etag = saved.response.headers.get("etag");
  if (etag) headers.set("etag", etag);
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("range") || "");
  if (!range) {
    headers.set("content-length", String(blob.size));
    return new Response(blob, { status: 200, headers });
  }
  const start = Number(range[1]);
  const end = Math.min(range[2] ? Number(range[2]) : blob.size - 1, blob.size - 1);
  if (start > end) {
    headers.set("content-range", `bytes */${blob.size}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set("content-range", `bytes ${start}-${end}/${blob.size}`);
  headers.set("content-length", String(end - start + 1));
  return new Response(blob.slice(start, end + 1), { status: 206, headers });
}

// Cache-first; entries older than 24 h are refreshed in the background.
async function tileStrategy(request, event) {
  const saved = await savedTile(request.url);
  if (saved) return saved;
  const cache = await caches.open(TILE_CACHE);
  const cached = await cache.match(request);

  if (cached) {
    const fetchedAt = Number(cached.headers.get(FETCHED_AT_HEADER)) || 0;
    if (navigator.onLine && Date.now() - fetchedAt > TILE_MAX_AGE_MS) {
      event.waitUntil(fetchAndStoreTile(cache, request).catch(() => null));
    }
    return cached;
  }

  try {
    return await fetchAndStoreTile(cache, request);
  } catch {
    return new Response("Tile unavailable", { status: 503 });
  }
}

let tilesSinceTrim = 0;

async function fetchAndStoreTile(cache, request) {
  const response = await fetch(request);
  if (response.ok) {
    const headers = new Headers(response.headers);
    headers.set(FETCHED_AT_HEADER, String(Date.now()));
    const stamped = new Response(await response.clone().blob(), {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
    try {
      await cache.put(request, stamped);
      if (++tilesSinceTrim >= 50) {
        tilesSinceTrim = 0;
        await trimCache(cache, MAX_TILE_ENTRIES);
      }
    } catch {
      // Storage full (quota) or unavailable: still show the tile we fetched,
      // instead of turning a good answer into "Tile unavailable".
    }
  }
  return response;
}

// A navigation can request lazy map chunks while the shell is syncing.
// They are absent from the HTML but already belong to the active build.
const activeAssets = new Set();

async function cacheFirst(request) {
  const url = new URL(request.url);
  if (url.origin === self.location.origin && url.pathname.startsWith(STATIC_PREFIX)) {
    activeAssets.add(request.url);
  }
  const cached = await caches.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(CACHE_NAME);
    cache.put(request, response.clone());
  }
  return response;
}

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    return cached || new Response("Offline", { status: 503 });
  }
}

async function trimCache(cache, maxEntries) {
  const keys = await cache.keys();
  if (keys.length > maxEntries) {
    // Delete oldest entries
    const toDelete = keys.slice(0, keys.length - maxEntries);
    await Promise.all(toDelete.map((key) => cache.delete(key)));
  }
}

// Keep one build signature for all shell pages. Syncing them independently
// would prune the other routes' chunks on the next visit to the map.
async function syncStaticAssets(cache, mapResponse) {
  const pending = new Map();
  const pages = await Promise.allSettled(APP_SHELL.map(async (path) => {
    const response = path === "/" && mapResponse ? mapResponse : await fetch(path);
    if (!response.ok) throw new Error("Shell page unavailable");
    return cacheShellPage(cache, path, response, pending);
  }));
  if (pages.some((p) => p.status === "rejected")) return;
  await pruneShellAssets(cache, new Set(pages.flatMap((p) => [...p.value])));
}
