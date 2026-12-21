// Fetch the outdoor facilities and access areas from GeoFA, one kind at a time.
import { codeList, createGeofaClient } from "../geofa/client.mjs";
import { fromGeofa } from "./normalise.mjs";

const COLUMNS = "objekt_id, navn, beskrivels, link, cvr_navn, saeson_k, saeson_st, saeson_sl, systid_fra";
/** Only current, public objects. */
const CURRENT = "statuskode = 3 and off_kode = 1";
/** Areas are simplified in metres (EPSG:25832) before they are sent, which keeps the files small. */
const SIMPLIFY_M = 5;

function ownerFilter(owner) {
  if (!owner) return "";
  if (!/^[\p{L} .-]+$/u.test(owner)) throw new Error(`Bad owner name: ${owner}`);
  return ` and cvr_navn = '${owner}'`;
}

/** The SQL for one kind and table; exported for the tests. */
export function kindQueries(kind) {
  const queries = [];
  if (kind.points?.length) {
    queries.push(`select ${COLUMNS}, geometri from fkg.t_5800_fac_pkt where ${CURRENT} and facil_ty_k in ${codeList(kind.points)}`);
  }
  if (kind.areas?.length) {
    const geom = kind.keepAreas
      ? `st_multi(st_transform(st_simplifypreservetopology(st_transform(geometri, 25832), ${SIMPLIFY_M}), 4326))`
      : "st_transform(st_pointonsurface(st_transform(geometri, 25832)), 4326)";
    queries.push(
      `select ${COLUMNS}, ${geom} as geometri from fkg.t_5801_fac_fl where ${CURRENT} and facil_ty_k in ${codeList(kind.areas)}${ownerFilter(kind.areaOwner)}`
    );
  }
  return queries;
}

/**
 * All GeoFA features of the given kinds: { [kindId]: Feature[] }.
 * @param {import("./kinds.mjs").UdeKind[]} kinds
 */
export async function fetchGeofa(kinds, client = createGeofaClient({ log: (m) => console.error(m) })) {
  const out = {};
  for (const kind of kinds) {
    out[kind.id] = [];
    for (const q of kindQueries(kind)) {
      const rows = await client.sqlAll(q);
      for (const row of rows) {
        const f = fromGeofa(row, kind.id);
        if (f) out[kind.id].push(f);
      }
    }
    console.error(`GeoFA ${kind.id}: ${out[kind.id].length}`);
  }
  return out;
}
