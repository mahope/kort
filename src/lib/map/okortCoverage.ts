import type { Feature, FeatureCollection, MultiLineString, MultiPolygon, Position } from "geojson";
import { latlngToUtm, utmToLatlng } from "@/lib/geo/utm";
import type { Coverage } from "@/lib/map/okort";

/** [west, south, east, north] in whole kilometres of UTM zone 32, east and north exclusive. */
export type CellRect = [number, number, number, number];
/** [x0, y0, x1, y1] in kilometres: a straight piece of the coverage border. */
export type CellEdge = [number, number, number, number];

function rows(cells: Iterable<string>): Map<number, number[]> {
  const byRow = new Map<number, number[]>();
  for (const key of cells) {
    const [e, n] = key.split(",").map(Number);
    const row = byRow.get(n);
    if (row) row.push(e);
    else byRow.set(n, [e]);
  }
  return byRow;
}

/** Consecutive values as [first, last + 1). Sorts `values` in place. */
function runs(values: number[]): [number, number][] {
  values.sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (const v of values) {
    const last = out[out.length - 1];
    if (last && v === last[1]) last[1] = v + 1;
    else if (!last || v > last[1]) out.push([v, v + 1]);
  }
  return out;
}

/**
 * The 1 km cells as few rectangles: each row is cut into runs, and a run that
 * the row below has with exactly the same ends grows that rectangle upwards.
 */
export function coverageRects(cells: Iterable<string>): CellRect[] {
  const byRow = rows(cells);
  const rects: CellRect[] = [];
  let open = new Map<string, CellRect>();
  for (const n of [...byRow.keys()].sort((a, b) => a - b)) {
    const next = new Map<string, CellRect>();
    for (const [e0, e1] of runs(byRow.get(n)!)) {
      const key = `${e0},${e1}`;
      let rect = open.get(key);
      if (rect && rect[3] === n) rect[3] = n + 1;
      else rects.push((rect = [e0, n, e1, n + 1]));
      next.set(key, rect);
    }
    open = next;
  }
  return rects;
}

/** The border of the covered area: every cell side with no covered neighbour, joined along straight lines. */
export function coverageEdges(cells: Set<string>): CellEdge[] {
  const horizontal = new Map<number, number[]>(); // y → x of each unit edge [x, x + 1] at that y
  const vertical = new Map<number, number[]>(); // x → y of each unit edge
  const add = (m: Map<number, number[]>, at: number, v: number) => {
    const list = m.get(at);
    if (list) list.push(v);
    else m.set(at, [v]);
  };
  for (const key of cells) {
    const [e, n] = key.split(",").map(Number);
    if (!cells.has(`${e},${n - 1}`)) add(horizontal, n, e);
    if (!cells.has(`${e},${n + 1}`)) add(horizontal, n + 1, e);
    if (!cells.has(`${e - 1},${n}`)) add(vertical, e, n);
    if (!cells.has(`${e + 1},${n}`)) add(vertical, e + 1, n);
  }
  const edges: CellEdge[] = [];
  for (const [y, xs] of horizontal) for (const [x0, x1] of runs(xs)) edges.push([x0, y, x1, y]);
  for (const [x, ys] of vertical) for (const [y0, y1] of runs(ys)) edges.push([x, y0, x, y1]);
  return edges;
}

/**
 * A straight UTM line is curved in WGS84: over 100 km it bows by a few hundred
 * metres. Points every 5 km keep the drawn border within a metre of the cells.
 */
const STEP_KM = 5;

function point(eKm: number, nKm: number): Position {
  const { lat, lng } = utmToLatlng(eKm * 1000, nKm * 1000, 32);
  return [Math.round(lng * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6];
}

/** The line from a to b in kilometres, with a point at least every STEP_KM; `b` itself is left out. */
function line(a: [number, number], b: [number, number]): Position[] {
  const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP_KM));
  const out: Position[] = [];
  for (let i = 0; i < steps; i++) out.push(point(a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps));
  return out;
}

/** Fill (merged rectangles) and outline (border segments) of the archive's coverage, in WGS84. */
export function coverageGeoJson(cells: Set<string>): FeatureCollection<MultiPolygon | MultiLineString> {
  const fill: Feature<MultiPolygon> = {
    type: "Feature",
    properties: { part: "fill" },
    geometry: {
      type: "MultiPolygon",
      coordinates: coverageRects(cells).map(([w, s, e, n]) => {
        const ring = [
          ...line([w, s], [e, s]),
          ...line([e, s], [e, n]),
          ...line([e, n], [w, n]),
          ...line([w, n], [w, s]),
        ];
        return [[...ring, ring[0]]];
      }),
    },
  };
  const outline: Feature<MultiLineString> = {
    type: "Feature",
    properties: { part: "outline" },
    geometry: {
      type: "MultiLineString",
      coordinates: coverageEdges(cells).map(([x0, y0, x1, y1]) => [...line([x0, y0], [x1, y1]), point(x1, y1)]),
    },
  };
  return { type: "FeatureCollection", features: [fill, outline] };
}

const cache = new WeakMap<Coverage, FeatureCollection<MultiPolygon | MultiLineString>>();
/** coverageGeoJson, computed once per loaded archive. */
export function coverageShape(area: Coverage) {
  let shape = cache.get(area);
  if (!shape) cache.set(area, (shape = coverageGeoJson(area.cells)));
  return shape;
}

/**
 * How much of the view the archive covers, judged cell by cell: "all" only when
 * every 1 km cell that touches the view is covered (the PDF renderer checks the
 * print's corners itself). The view is taken as the quadrilateral of its corners
 * in UTM; its sides bow by at most a few hundred metres, well under a cell.
 */
export function coverageInView(
  area: Coverage | null,
  b: { west: number; south: number; east: number; north: number },
): "all" | "some" | "none" {
  if (!area?.cells.size) return "none";
  // Counter-clockwise: SW, SE, NE, NW, in kilometres.
  const quad = [[b.west, b.south], [b.east, b.south], [b.east, b.north], [b.west, b.north]].map(([lng, lat]) => {
    const { easting, northing } = latlngToUtm(lat, lng, 32);
    return [easting / 1000, northing / 1000];
  });
  const xs = quad.map((c) => c[0]), ys = quad.map((c) => c[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  // Both shapes are convex, so they overlap unless an axis separates them
  // (separating axis theorem): the cell's own axes, or the normal of a view side
  // with all four cell corners on its outer side. Touching edges do not count.
  const outside = (x0: number, y0: number, x1: number, y1: number, x: number, y: number) =>
    (x1 - x0) * (y - y0) - (y1 - y0) * (x - x0) <= 0;
  const touches = (e: number, n: number) =>
    maxX > e && minX < e + 1 && maxY > n && minY < n + 1 &&
    !quad.some(([x0, y0], i) => {
      const [x1, y1] = quad[(i + 1) % 4];
      return (
        outside(x0, y0, x1, y1, e, n) && outside(x0, y0, x1, y1, e + 1, n) &&
        outside(x0, y0, x1, y1, e, n + 1) && outside(x0, y0, x1, y1, e + 1, n + 1)
      );
    });
  const e0 = Math.floor(minX), e1 = Math.floor(maxX);
  const n0 = Math.floor(minY), n1 = Math.floor(maxY);
  // Look for a gap first. A view fully covered has at most as many cells as the
  // archive, and a gap usually turns up at once, so this stays cheap at any zoom.
  let gap = false;
  search: for (let n = n0; n <= n1; n++)
    for (let e = e0; e <= e1; e++)
      if (!area.cells.has(`${e},${n}`) && touches(e, n)) {
        gap = true;
        break search;
      }
  if (!gap) return "all";
  for (const k of area.cells) {
    const [e, n] = k.split(",").map(Number);
    if (e >= e0 && e <= e1 && n >= n0 && n <= n1 && touches(e, n)) return "some";
  }
  return "none";
}
