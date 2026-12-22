// A small client for GeoFA (Geografisk Fagdata, geofa.geodanmark.dk), the
// municipalities' and the Danish Nature Agency's shared register of outdoor
// facilities. Open data, CC BY 4.0: credit GeoFA and the registering body.
//
// GeoFA's SQL API answers SELECTs as GeoJSON and only returns rows marked
// "Synlig for alle" (off_kode = 1) to anonymous callers. Docs:
// https://github.com/GeoDanmarkGeoFA ("Vejledninger") and geodanmark.dk, "Hent GeoFA".
//
// Some columns hold personal data (bruger_id is often the name of the person
// who registered the row, kontak_ved a mail address or phone number). Never
// SELECT *: name the columns you need, and keep those two out.

export const GEOFA_SQL = "https://geofa.geodanmark.dk/api/v2/sql/fkg";
export const GEOFA_LICENCE_URL = "https://creativecommons.org/licenses/by/4.0/";

/** Columns that must never be fetched (personal data, see above). */
export const FORBIDDEN_COLUMNS = ["bruger_id", "kontak_ved"];

/**
 * Build a SELECT over one GeoFA table. `geometry` names the geometry column;
 * it is returned in WGS 84 (EPSG:4326) as the feature geometry.
 */
export function selectSql({ table, columns, geometry = "geometri", where, orderBy, limit, offset }) {
  for (const c of columns) {
    if (!/^[a-z_][a-z0-9_]*$/.test(c)) throw Error(`Bad column name: ${c}`);
    if (FORBIDDEN_COLUMNS.includes(c)) throw Error(`Column ${c} holds personal data and is not fetched`);
  }
  if (!/^fkg\.[a-z0-9_]+$/.test(table)) throw Error(`Bad table: ${table}`);
  const cols = [...columns, `ST_Transform(${geometry}, 4326) AS the_geom`].join(", ");
  let sql = `SELECT ${cols} FROM ${table}`;
  if (where) sql += ` WHERE ${where}`;
  if (orderBy) sql += ` ORDER BY ${orderBy}`;
  if (limit != null) sql += ` LIMIT ${Number(limit)}`;
  if (offset) sql += ` OFFSET ${Number(offset)}`;
  return sql;
}

async function fetchJson(url, { attempts = 4, fetchImpl = fetch } = {}) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetchImpl(url, { headers: { Accept: "application/json" } });
      if (!res.ok) throw Error(`GeoFA HTTP ${res.status}`);
      const body = await res.json();
      if (body.success === false) throw Error(`GeoFA error: ${String(body.message ?? "unknown").slice(0, 200)}`);
      return body;
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, 2000 * 2 ** i));
    }
  }
  throw lastError;
}

/** Run one SQL query; returns the GeoJSON features. */
export async function query(sql, options) {
  const url = `${GEOFA_SQL}?${new URLSearchParams({ q: sql, srs: "4326" })}`;
  const body = await fetchJson(url, options);
  return body.features ?? [];
}

/**
 * Every row of a table in pages of `pageSize`, ordered by `orderBy` so the
 * paging is stable. Returns GeoJSON features with WGS 84 geometry.
 */
export async function fetchAll({ pageSize = 500, orderBy = "objekt_id", onPage, ...spec }, options) {
  const all = [];
  for (let offset = 0; ; offset += pageSize) {
    const features = await query(selectSql({ ...spec, orderBy, limit: pageSize, offset }), options);
    all.push(...features);
    onPage?.(all.length);
    if (features.length < pageSize) return all;
  }
}
