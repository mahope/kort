// The route model shared by the GeoFA and OpenStreetMap transforms, and the
// output formats built from it (search index, per-route GeoJSON and GPX).
// Pure functions only; build.mjs does the I/O. See docs/ruter.md.

/** Route kinds, hiking first. The web app and the phone app use the same codes. */
export const KINDS = ["hiking", "running", "cycle", "mtb", "riding", "paddle"];
export const NETWORKS = ["international", "national", "regional", "local"];

/** Format version of index.json, route files and manifest.json. Bump on breaking changes. */
export const FORMAT_VERSION = 1;

const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;

/** Great-circle distance in metres between two [lng, lat] points. */
export function distanceM(a, b) {
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Length in metres of one line ([lng, lat][]). */
export function lineLengthM(line) {
  let sum = 0;
  for (let i = 1; i < line.length; i++) sum += distanceM(line[i - 1], line[i]);
  return sum;
}

/** Total length in km of a list of lines, rounded to 0.1 km. */
export function lengthKm(lines) {
  return Math.round(lines.reduce((s, l) => s + lineLengthM(l), 0) / 100) / 10;
}

/** Distance (m) between start and end under which a single line counts as a loop. */
export const LOOP_TOLERANCE_M = 250;

/**
 * Whether a route is a loop. An explicit answer from the source wins; otherwise
 * a route is a loop when it is one connected line that ends where it starts.
 */
export function isLoop(lines, explicit) {
  if (typeof explicit === "boolean") return explicit;
  if (lines.length !== 1 || lines[0].length < 3) return false;
  const line = lines[0];
  return lineLengthM(line) > 2 * LOOP_TOLERANCE_M && distanceM(line[0], line[line.length - 1]) <= LOOP_TOLERANCE_M;
}

/** [west, south, east, north] of a list of lines, rounded outwards to 5 decimals. */
export function bboxOf(lines) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const line of lines) {
    for (const [x, y] of line) {
      if (x < w) w = x;
      if (x > e) e = x;
      if (y < s) s = y;
      if (y > n) n = y;
    }
  }
  const down = (v) => Math.floor(v * 1e5) / 1e5;
  const up = (v) => Math.ceil(v * 1e5) / 1e5;
  return [down(w), down(s), up(e), up(n)];
}

/**
 * Douglas-Peucker simplification of one [lng, lat] line with a tolerance in
 * metres (local equirectangular projection; fine at route scale). Keeps the
 * first and last point. Iterative, so long lines do not blow the stack.
 */
export function simplifyLine(line, toleranceM) {
  if (line.length < 3 || toleranceM <= 0) return line.slice();
  const k = Math.cos(rad(line[0][1]));
  const xy = line.map(([x, y]) => [rad(x) * R * k, rad(y) * R]);
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack = [[0, line.length - 1]];
  const tol2 = toleranceM * toleranceM;
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = xy[a];
    const [bx, by] = xy[b];
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let worst = -1, worstD = tol2;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = xy[i];
      let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const ex = ax + t * dx - px, ey = ay + t * dy - py;
      const d = ex * ex + ey * ey;
      if (d > worstD) { worstD = d; worst = i; }
    }
    if (worst > 0) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  return line.filter((_, i) => keep[i]);
}

/** Round a [lng, lat] (or [lng, lat, ele]) to 5 decimals (about 1 m). */
export function roundCoord(c) {
  const out = [Math.round(c[0] * 1e5) / 1e5, Math.round(c[1] * 1e5) / 1e5];
  if (c.length > 2 && Number.isFinite(c[2])) out.push(Math.round(c[2] * 10) / 10);
  return out;
}

/** Drop consecutive duplicate points (after rounding) and lines with fewer than two points. */
export function cleanLines(lines) {
  const out = [];
  for (const line of lines) {
    const clean = [];
    for (const c of line) {
      const r = roundCoord(c);
      const prev = clean[clean.length - 1];
      if (!prev || prev[0] !== r[0] || prev[1] !== r[1]) clean.push(r);
    }
    if (clean.length >= 2) out.push(clean);
  }
  return out;
}

const TRANSLIT = { æ: "ae", ø: "oe", å: "aa", ä: "ae", ö: "oe", ü: "ue", ß: "ss", œ: "oe", ł: "l", đ: "d", ð: "d", þ: "th", ı: "i" };

/** URL slug of a name: lower case ASCII, Danish and German letters spelled out, max 60 characters. */
export function slugify(name) {
  const base = String(name)
    .toLowerCase()
    .replace(/[æøåäöüßœłđðþı]/g, (ch) => TRANSLIT[ch])
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base.slice(0, 60).replace(/-+$/, "") || "rute";
}

/**
 * The route's slug: the name plus a short, stable piece of the id, so two
 * routes with the same name never collide and a slug never changes because
 * another route appeared. "geofa-3d34101c-..." gives "3d34101c", "osm-r123" "r123".
 */
export function routeSlug(name, id) {
  const tail = id.startsWith("geofa-") ? id.slice(6, 14) : id.replace(/^osm-/, "");
  return `${slugify(name)}-${tail.toLowerCase()}`;
}

/** Strip HTML and collapse whitespace in a source description; null when empty. */
export function plainText(value, maxLength = 1000) {
  if (value == null) return null;
  const text = String(value)
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(p|li|div|h\d)>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), maxLength - 40)).trimEnd() + " …";
}

/**
 * Total climb and descent (m) of an elevation series, ignoring wiggles below
 * `threshold` metres (hysteresis), which a sampled terrain model is full of.
 */
export function climb(elevations, threshold = 3) {
  let ascent = 0, descent = 0;
  let ref = null;
  for (const e of elevations) {
    if (!Number.isFinite(e)) continue;
    if (ref === null) { ref = e; continue; }
    if (e - ref >= threshold) { ascent += e - ref; ref = e; }
    else if (ref - e >= threshold) { descent += ref - e; ref = e; }
  }
  return { ascentM: Math.round(ascent), descentM: Math.round(descent) };
}

/**
 * Points every `stepM` metres along a list of lines, with the distance from
 * the route's start (km). Gaps between lines are not counted as distance.
 */
export function samplePoints(lines, stepM) {
  const out = [];
  let travelled = 0;
  for (const line of lines) {
    let next = travelled;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      const seg = distanceM(a, b);
      while (next <= travelled + seg) {
        const t = seg ? (next - travelled) / seg : 0;
        out.push({ km: next / 1000, lng: a[0] + (b[0] - a[0]) * t, lat: a[1] + (b[1] - a[1]) * t });
        next += stepM;
      }
      travelled += seg;
    }
    const end = line[line.length - 1];
    const last = out[out.length - 1];
    if (!last || last.lng !== end[0] || last.lat !== end[1]) out.push({ km: travelled / 1000, lng: end[0], lat: end[1] });
  }
  return out;
}

/** At most `max` [km, ele] pairs for the elevation profile (every n-th sample, last always kept). */
export function profileOf(samples, elevations, max = 200) {
  const step = Math.max(1, Math.ceil(samples.length / max));
  const out = [];
  for (let i = 0; i < samples.length; i += step) {
    if (Number.isFinite(elevations[i])) out.push([Math.round(samples[i].km * 100) / 100, Math.round(elevations[i])]);
  }
  const lastI = samples.length - 1;
  if (lastI > 0 && lastI % step !== 0 && Number.isFinite(elevations[lastI])) {
    out.push([Math.round(samples[lastI].km * 100) / 100, Math.round(elevations[lastI])]);
  }
  return out;
}

/**
 * Finish a route from a transform's raw fields: clean the geometry, compute
 * length, loop, bbox, start and slug. Returns null for a route without a
 * usable line or name.
 */
export function finishRoute(raw) {
  const lines = cleanLines(raw.lines);
  if (!lines.length || !raw.name) return null;
  const km = lengthKm(lines);
  if (km <= 0) return null;
  return {
    id: raw.id,
    slug: routeSlug(raw.name, raw.id),
    name: raw.name,
    kind: raw.kind,
    network: raw.network,
    country: raw.country,
    lengthKm: km,
    ascentM: raw.ascentM ?? null,
    descentM: raw.descentM ?? null,
    elevationSource: raw.ascentM == null ? null : raw.elevationSource,
    loop: isLoop(lines, raw.loop),
    start: lines[0][0].slice(0, 2),
    bbox: bboxOf(lines),
    source: raw.source,
    sourceUrl: raw.sourceUrl,
    owner: raw.owner ?? null,
    description: raw.description ?? null,
    link: raw.link ?? null,
    updatedAt: raw.updatedAt ?? null,
    gaps: lines.length - 1,
    complete: raw.complete ?? true,
    lines,
  };
}

/** The fields of one index row, in order. Kept short: the index is downloaded per country. */
export const INDEX_FIELDS = ["id", "slug", "name", "kind", "network", "lengthKm", "ascentM", "loop", "lng", "lat", "bbox", "owner"];

/**
 * The search index for one country: field names once, then one array per route.
 * Owners are listed once and referenced by position. Sorted by name for stable diffs.
 */
export function buildIndex(country, routes, generated) {
  const owners = [...new Set(routes.map((r) => r.owner).filter(Boolean))].sort((a, b) => a.localeCompare(b, "da"));
  const ownerIndex = new Map(owners.map((o, i) => [o, i]));
  const rows = [...routes]
    .sort((a, b) => a.name.localeCompare(b.name, "da") || a.id.localeCompare(b.id))
    .map((r) => [
      r.id,
      r.slug,
      r.name,
      KINDS.indexOf(r.kind),
      NETWORKS.indexOf(r.network),
      r.lengthKm,
      r.ascentM,
      r.loop ? 1 : 0,
      r.start[0],
      r.start[1],
      r.bbox.map((v) => Math.round(v * 1e4) / 1e4),
      r.owner ? ownerIndex.get(r.owner) : -1,
    ]);
  return { v: FORMAT_VERSION, country, generated, kinds: KINDS, networks: NETWORKS, fields: INDEX_FIELDS, owners, routes: rows };
}

/** Properties of a route without its geometry (for route files and the manifest). */
export function routeProperties(route) {
  const props = { ...route };
  delete props.lines;
  return props;
}

/** The per-route GeoJSON: one Feature with every model field and the full geometry. */
export function routeFeature(route, credit, profile) {
  return {
    type: "Feature",
    id: route.id,
    properties: { v: FORMAT_VERSION, ...routeProperties(route), credit, profile: profile ?? null },
    geometry: route.lines.length === 1
      ? { type: "LineString", coordinates: route.lines[0] }
      : { type: "MultiLineString", coordinates: route.lines },
  };
}

const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** GPX 1.1 with one track; each separate line of the route is its own segment. */
export function routeGpx(route, credit) {
  const segs = route.lines
    .map((line) => "    <trkseg>\n" + line.map(([x, y]) => `      <trkpt lat="${y}" lon="${x}"/>`).join("\n") + "\n    </trkseg>")
    .join("\n");
  const desc = route.description ? `\n    <desc>${xml(route.description)}</desc>` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="topokortet.dk" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${xml(route.name)}</name>
    <desc>${xml(credit)}</desc>
    <link href="${xml(route.sourceUrl)}"><text>${xml(route.source)}</text></link>
  </metadata>
  <trk>
    <name>${xml(route.name)}</name>${desc}
    <src>${xml(route.source)}</src>
    <link href="${xml(route.sourceUrl)}"/>
    <type>${route.kind}</type>
${segs}
  </trk>
</gpx>
`;
}
