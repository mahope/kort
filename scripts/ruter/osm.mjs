// OpenStreetMap hiking route relations to the route model.
//
// Input is the OPL written by osm-extract.sh: ways with node locations
// (`w<id> T<tags> Nn<id>x<lng>y<lat>,...`) and relations (`r<id> T<tags> M<type><id>@<role>,...`).
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import { finishRoute, plainText } from "./model.mjs";

export const OSM_NETWORKS = { iwn: "international", nwn: "national", rwn: "regional", lwn: "local" };

/** Member roles that are not part of the main line (side trips, alternatives, signposts). */
const SIDE_ROLES = new Set(["alternative", "excursion", "approach", "connection", "platform", "stop", "guidepost", "information", "link"]);

/** Decode OPL's %xxxx% escapes (hex Unicode code points). */
export function oplUnescape(s) {
  return s.replace(/%([0-9a-fA-F]+)%/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
}

function parseTags(field) {
  const tags = {};
  if (!field) return tags;
  for (const pair of field.split(",")) {
    const eq = pair.indexOf("=");
    if (eq < 0) continue;
    tags[oplUnescape(pair.slice(0, eq))] = oplUnescape(pair.slice(eq + 1));
  }
  return tags;
}

/**
 * Parse one OPL line. Ways: { type: "w", id, nodes: [first, last], coords: Float64Array [lng, lat, ...] }.
 * Relations: { type: "r", id, tags, members: [{ type, ref, role }] }. Anything else: null.
 */
export function parseOplLine(line) {
  const kind = line[0];
  if (kind !== "w" && kind !== "r") return null;
  const fields = line.split(" ");
  const id = Number(fields[0].slice(1));
  let tagField = "", listField = "";
  for (const f of fields.slice(1)) {
    if (f[0] === "T") tagField = f.slice(1);
    else if ((kind === "w" && f[0] === "N") || (kind === "r" && f[0] === "M")) listField = f.slice(1);
  }
  if (kind === "w") {
    const refs = listField ? listField.split(",") : [];
    const coords = new Float64Array(refs.length * 2);
    let n = 0, first = null, last = null;
    for (const ref of refs) {
      const x = ref.indexOf("x"), y = ref.indexOf("y");
      const nodeId = Number(ref.slice(1, x < 0 ? undefined : x));
      if (first === null) first = nodeId;
      last = nodeId;
      if (x < 0 || y < 0) continue;
      const lng = Number(ref.slice(x + 1, y)), lat = Number(ref.slice(y + 1));
      if (!Number.isFinite(lng) || !Number.isFinite(lat) || ref.slice(x + 1, y) === "") continue;
      coords[n++] = lng;
      coords[n++] = lat;
    }
    return { type: "w", id, nodes: [first, last], coords: coords.subarray(0, n) };
  }
  const members = [];
  if (listField) {
    for (const m of listField.split(",")) {
      const at = m.indexOf("@");
      members.push({ type: m[0], ref: Number(m.slice(1, at < 0 ? undefined : at)), role: at < 0 ? "" : oplUnescape(m.slice(at + 1)) });
    }
  }
  return { type: "r", id, tags: parseTags(tagField), members };
}

/** Read an OPL(.gz) file into { ways: Map, relations: Map }. */
export async function readOpl(path) {
  const ways = new Map(), relations = new Map();
  let stream = createReadStream(path);
  if (path.endsWith(".gz")) stream = stream.pipe(createGunzip());
  const rl = createInterface({ input: stream, crlfDelay: Infinity });
  for await (const line of rl) {
    const obj = parseOplLine(line);
    if (!obj) continue;
    if (obj.type === "w") ways.set(obj.id, { nodes: obj.nodes, coords: obj.coords });
    else relations.set(obj.id, { tags: obj.tags, members: obj.members });
  }
  return { ways, relations };
}

/**
 * The way members of a relation in order, descending into child relations
 * (super-routes such as E-paths made of stage relations). Side roles are
 * skipped. Returns { wayIds, missing } where missing counts members not in the data.
 */
export function flattenWays(relId, relations, ways, seen = new Set()) {
  const wayIds = [];
  let missing = 0;
  if (seen.has(relId)) return { wayIds, missing };
  seen.add(relId);
  const rel = relations.get(relId);
  if (!rel) return { wayIds, missing: 1 };
  for (const m of rel.members) {
    if (SIDE_ROLES.has(m.role)) continue;
    if (m.type === "w") {
      if (ways.has(m.ref)) wayIds.push(m.ref);
      else missing++;
    } else if (m.type === "r") {
      const child = flattenWays(m.ref, relations, ways, seen);
      wayIds.push(...child.wayIds);
      missing += child.missing;
    }
  }
  return { wayIds, missing };
}

function wayCoords(way) {
  const out = [];
  for (let i = 0; i < way.coords.length; i += 2) out.push([way.coords[i], way.coords[i + 1]]);
  return out;
}

/**
 * Chain ways into as few lines as possible, joining on shared end nodes.
 * Members may be unsorted or point the wrong way: from each unused way (in
 * member order) the chain grows at its end, then at its start, always taking
 * the earliest unused way that touches. Each separate piece becomes its own line.
 * `items` are { nodes: [first, last], coords: [[lng, lat], ...] } in member order.
 */
export function chainWays(items) {
  const n = items.length;
  const used = new Uint8Array(n);
  const ends = new Map();
  const addEnd = (node, i) => {
    const list = ends.get(node);
    if (list) list.push(i);
    else ends.set(node, [i]);
  };
  items.forEach((w, i) => { addEnd(w.nodes[0], i); if (w.nodes[1] !== w.nodes[0]) addEnd(w.nodes[1], i); });
  const pick = (node) => {
    let best = -1;
    for (const i of ends.get(node) ?? []) if (!used[i] && (best < 0 || i < best)) best = i;
    return best;
  };
  const lines = [];
  for (let start = 0; start < n; start++) {
    if (used[start]) continue;
    used[start] = 1;
    let coords = items[start].coords.slice();
    let head = items[start].nodes[0], tail = items[start].nodes[1];
    // Turn the first way round when the next member joins its start instead of its end.
    const nx = start + 1 < n && !used[start + 1] ? items[start + 1].nodes : null;
    if (nx && nx.includes(head) && !nx.includes(tail)) {
      coords.reverse();
      [head, tail] = [tail, head];
    }
    for (;;) {
      let j = pick(tail);
      if (j >= 0) {
        used[j] = 1;
        const w = items[j];
        const forward = w.nodes[0] === tail;
        const add = forward ? w.coords : w.coords.slice().reverse();
        coords = coords.concat(add.slice(1));
        tail = forward ? w.nodes[1] : w.nodes[0];
        continue;
      }
      j = pick(head);
      if (j >= 0) {
        used[j] = 1;
        const w = items[j];
        const forward = w.nodes[1] === head;
        const add = forward ? w.coords : w.coords.slice().reverse();
        coords = add.slice(0, -1).concat(coords);
        head = forward ? w.nodes[0] : w.nodes[1];
        continue;
      }
      break;
    }
    if (coords.length >= 2) lines.push(coords);
  }
  return lines;
}

/** Assemble the geometry of one relation: { lines, missing, ways }. */
export function assembleRelation(relId, relations, ways) {
  const { wayIds, missing } = flattenWays(relId, relations, ways);
  const unique = [...new Set(wayIds)];
  const items = unique.map((id) => {
    const w = ways.get(id);
    return { nodes: w.nodes, coords: wayCoords(w) };
  }).filter((w) => w.coords.length >= 2);
  return { lines: chainWays(items), missing, ways: unique.length };
}

/** A number of metres from tags such as "1200", "1200 m" or "1.2 km"; null otherwise. */
export function parseMetres(value) {
  if (value == null) return null;
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(m|km)?\s*$/i.exec(String(value));
  if (!m) return null;
  const v = Number(m[1].replace(",", ".")) * (m[2]?.toLowerCase() === "km" ? 1000 : 1);
  return Number.isFinite(v) ? Math.round(v) : null;
}

/** The network of a relation (first recognised value of a possibly ;-separated tag), or null. */
export function osmNetwork(tags) {
  for (const v of String(tags.network ?? "").split(";")) {
    const net = OSM_NETWORKS[v.trim()];
    if (net) return net;
  }
  return null;
}

const httpUrl = (v) => (typeof v === "string" && /^https?:\/\/\S+$/i.test(v.trim()) ? v.trim() : null);

/** Whether a relation is a published hiking route we include (tags only). */
export function isHikingRoute(tags) {
  if (tags.type !== "route" && tags.type !== "superroute") return false;
  if (tags.route !== "hiking" && tags.route !== "foot") return false;
  if (tags.state === "proposed" || tags.state === "disused" || tags.state === "abandoned") return false;
  // Node networks (Dutch, Belgian and German "knooppunt" legs between numbered
  // junctions) and basic way networks are network segments, not routes.
  if (tags["network:type"] === "node_network" || tags["network:type"] === "basic_network") return false;
  return osmNetwork(tags) !== null && Boolean(tags.name || tags.ref);
}

/** The display name: name, else ref. A ref not already in the name is put in front ("E1 Nordseeküstenweg"). */
export function osmName(tags) {
  const name = (tags.name ?? "").trim();
  const ref = (tags.ref ?? "").trim();
  if (!name) return ref;
  if (ref && ref.length <= 8 && !name.toLowerCase().includes(ref.toLowerCase())) return `${ref} ${name}`;
  return name;
}

/** One relation to the route model, or null when it is not a usable hiking route. */
export function osmRoute(relId, relations, ways, country, updatedAt) {
  const rel = relations.get(relId);
  if (!rel || !isHikingRoute(rel.tags)) return null;
  const { lines, missing } = assembleRelation(relId, relations, ways);
  const t = rel.tags;
  const ascent = parseMetres(t.ascent);
  const descent = parseMetres(t.descent);
  const loop = t.roundtrip === "yes" ? true : t.roundtrip === "no" ? false : undefined;
  const route = finishRoute({
    id: `osm-r${relId}`,
    name: osmName(t),
    kind: "hiking",
    network: osmNetwork(t),
    country,
    lines,
    loop,
    ascentM: ascent,
    descentM: ascent == null ? null : descent,
    elevationSource: ascent == null ? null : "osm",
    source: "OpenStreetMap",
    sourceUrl: `https://www.openstreetmap.org/relation/${relId}`,
    owner: t.operator ? t.operator.trim() : null,
    description: plainText(t.description),
    link: httpUrl(t.website) ?? httpUrl(t.url),
    updatedAt,
    complete: missing === 0,
  });
  return route;
}

/** Every hiking route in one country's OPL data. */
export function osmRoutes(data, country, updatedAt) {
  const routes = [];
  for (const id of data.relations.keys()) {
    const r = osmRoute(id, data.relations, data.ways, country, updatedAt);
    if (r) routes.push(r);
  }
  return routes;
}

export const OSM_CREDIT = "Rute: © OpenStreetMap-bidragydere, ODbL (https://www.openstreetmap.org/copyright)";
