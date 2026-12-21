/**
 * A static map picture for a route page: the 256 px tiles under the route's
 * box and the route as an SVG path on top, so the page shows a map without
 * loading MapLibre. Danish routes use DTK25 through our tile route from zoom 11;
 * everything else (and smaller zooms, where DTK25 has nothing to show) uses
 * OpenStreetMap's standard tiles.
 */

const TILE = 256;

/** World pixel position of a [lng, lat] at zoom z (Web Mercator, 256 px tiles). */
export function worldPx(lng: number, lat: number, z: number): [number, number] {
  const scale = TILE * 2 ** z;
  const x = ((lng + 180) / 360) * scale;
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale;
  return [x, y];
}

export interface PreviewTile {
  href: string;
  x: number;
  y: number;
}

export interface Preview {
  width: number;
  height: number;
  /** Viewbox origin in world pixels. */
  x: number;
  y: number;
  tiles: PreviewTile[];
  /** SVG path data of the route in the same world pixels. */
  path: string;
  start: [number, number];
  credit: "kds" | "osm";
}

const DK_BOUNDS = [7.5, 54.3, 15.7, 58.1];
const inDenmark = (b: [number, number, number, number]) => b[0] >= DK_BOUNDS[0] && b[1] >= DK_BOUNDS[1] && b[2] <= DK_BOUNDS[2] && b[3] <= DK_BOUNDS[3];

/**
 * The preview for a route: the largest zoom (max 15) at which its box plus a
 * margin fits `width` x `height` px.
 */
export function routePreview(
  bbox: [number, number, number, number],
  lines: number[][][],
  width = 640,
  height = 400
): Preview {
  let z = 15;
  for (; z > 2; z--) {
    const [x0, y0] = worldPx(bbox[0], bbox[3], z);
    const [x1, y1] = worldPx(bbox[2], bbox[1], z);
    if (x1 - x0 <= width * 0.85 && y1 - y0 <= height * 0.85) break;
  }
  const [x0, y0] = worldPx(bbox[0], bbox[3], z);
  const [x1, y1] = worldPx(bbox[2], bbox[1], z);
  const x = Math.round((x0 + x1) / 2 - width / 2);
  const y = Math.round((y0 + y1) / 2 - height / 2);
  const dtk = inDenmark(bbox) && z >= 11;
  const tiles: PreviewTile[] = [];
  const max = 2 ** z;
  for (let ty = Math.floor(y / TILE); ty <= Math.floor((y + height - 1) / TILE); ty++) {
    if (ty < 0 || ty >= max) continue;
    for (let tx = Math.floor(x / TILE); tx <= Math.floor((x + width - 1) / TILE); tx++) {
      const wx = ((tx % max) + max) % max;
      const href = dtk ? `/api/tiles/dtk25/${z}/${wx}/${ty}.jpg` : `https://tile.openstreetmap.org/${z}/${wx}/${ty}.png`;
      tiles.push({ href, x: tx * TILE, y: ty * TILE });
    }
  }
  const path = lines
    .map((line) =>
      line
        .map(([lng, lat], i) => {
          const [px, py] = worldPx(lng, lat, z);
          return `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`;
        })
        .join("")
    )
    .join("");
  const start = worldPx(lines[0][0][0], lines[0][0][1], z);
  return { width, height, x, y, tiles, path, start, credit: dtk ? "kds" : "osm" };
}
