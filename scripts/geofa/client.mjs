// GeoFA (Geografiske Fagdata i GeoDanmark) client for build scripts: the open,
// token-free SQL API that GeoDanmark recommends for apps.
// Docs: https://github.com/GeoDanmarkGeoFA/Vejledninger/blob/main/api.md
//
// Licence: CC BY 4.0. Credit "@geodanmark" with a link to
// https://www.geodanmark.dk/home/vejledninger/vilkaar-for-data-anvendelse/
// and the registering municipality or manager (cvr_navn).
//
// Polite by design, as the owner of a public service would want: one request at
// a time, a fixed pause between requests, no bursts, a few retries on 5xx and
// network errors, and a hard stop on 401, 403 and 429.
//
// Shared with the route catalogue (feat/ruter-katalog): keep it free of
// facility-specific code.

export const GEOFA_SQL_URL = "https://geofa.geodanmark.dk/api/v4/sql/database/fkg";
export const GEOFA_TERMS_URL = "https://www.geodanmark.dk/home/vejledninger/vilkaar-for-data-anvendelse/";
export const GEOFA_LICENCE = "CC BY 4.0";
export const USER_AGENT = "kort-mahoje-build (+https://github.com/mahope/kort)";

/** Status codes that mean "stop asking": no retry, the run fails. */
const STOP_STATUS = new Set([401, 403, 429]);

export class GeofaStopError extends Error {
  constructor(status, body) {
    super(`GeoFA answered ${status}; stopping without retry. ${String(body).slice(0, 200)}`);
    this.name = "GeofaStopError";
    this.status = status;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * A client with its own request clock. `fetchImpl` and `sleepImpl` are for tests.
 * @param {{ url?: string, minIntervalMs?: number, retries?: number, retryDelayMs?: number,
 *           fetchImpl?: typeof fetch, sleepImpl?: (ms: number) => Promise<void>, log?: (msg: string) => void }} [opts]
 */
export function createGeofaClient(opts = {}) {
  const {
    url = GEOFA_SQL_URL,
    minIntervalMs = 2000,
    retries = 2,
    retryDelayMs = 15000,
    fetchImpl = fetch,
    sleepImpl = sleep,
    log = () => {},
  } = opts;
  let last = -Infinity;
  let requests = 0;

  async function waitTurn() {
    const wait = last + minIntervalMs - Date.now();
    if (wait > 0) await sleepImpl(wait);
    last = Date.now();
  }

  /**
   * Run one SELECT and return its rows. Geometry comes as GeoJSON in EPSG:4326
   * unless `srs` is given.
   * @param {string} q
   * @param {{ params?: Record<string, unknown>, srs?: number }} [extra]
   */
  async function sql(q, extra = {}) {
    for (let attempt = 0; ; attempt++) {
      await waitTurn();
      requests++;
      let res;
      try {
        res = await fetchImpl(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json; charset=utf-8",
            "User-Agent": USER_AGENT,
          },
          body: JSON.stringify({ q, ...extra }),
        });
      } catch (err) {
        if (attempt >= retries) throw err;
        log(`GeoFA network error (${err.message}), retry ${attempt + 1}/${retries}`);
        await sleepImpl(retryDelayMs * (attempt + 1));
        continue;
      }
      const text = await res.text();
      if (STOP_STATUS.has(res.status)) throw new GeofaStopError(res.status, text);
      if (res.status >= 500 && attempt < retries) {
        log(`GeoFA ${res.status}, retry ${attempt + 1}/${retries}`);
        await sleepImpl(retryDelayMs * (attempt + 1));
        continue;
      }
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        throw new Error(`GeoFA ${res.status}: not JSON: ${text.slice(0, 200)}`);
      }
      if (!res.ok || body.success === false || !Array.isArray(body.data)) {
        throw new Error(`GeoFA ${res.status}: ${body.message ?? text.slice(0, 200)}`);
      }
      return body.data;
    }
  }

  /**
   * All rows of a query, fetched in pages ordered by `orderBy` (must be unique,
   * e.g. objekt_id), so a large table never comes as one huge answer.
   * `q` is a full SELECT without ORDER BY, LIMIT or OFFSET.
   */
  async function sqlAll(q, { orderBy = "objekt_id", pageSize = 2000, ...extra } = {}) {
    const rows = [];
    for (let offset = 0; ; offset += pageSize) {
      const page = await sql(`${q} order by ${orderBy} limit ${pageSize} offset ${offset}`, extra);
      rows.push(...page);
      log(`GeoFA: ${rows.length} rows`);
      if (page.length < pageSize) return rows;
    }
  }

  return { sql, sqlAll, get requests() { return requests; } };
}

/** "Kode IN (...)" for a list of integer codes, refusing anything else (the SQL is built as text). */
export function codeList(codes) {
  if (!codes.length || !codes.every((c) => Number.isInteger(c))) throw new Error(`Bad code list: ${codes}`);
  return `(${codes.join(",")})`;
}

/** GeoFA pads text columns with spaces; null, empty and blank all become undefined. */
export function clean(value) {
  if (value == null) return undefined;
  const s = String(value).replace(/\s+/g, " ").trim();
  return s ? s : undefined;
}
