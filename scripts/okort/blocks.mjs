import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const order = ([x, y], [e, n]) => y - n || x - e;
export const key = ([x, y]) => y + "_" + x;

// Include uncompressed XYZ staging, WFS, output PNGs and a fixed reserve.
export function requiredBytes(block, remaining = block.bytes) {
  const largest = Math.max(...block.sheets.map(c => c[2]));
  return remaining + 16 * largest + block.sheets.length * 30e6 + 2e9;
}

function origin([x, y], size) {
  return key([x - x % size, y - y % size]);
}

export function plan(catalog, size = 10, limit = Infinity) {
  if (!(limit > 0) || ![2, 5, 10].includes(size) || !Array.isArray(catalog) || !catalog.length) throw Error("Invalid grid");
  const index = new Map(), blocks = new Map();
  for (const cell of [...catalog].sort(order)) {
    const [x, y, bytes] = cell;
    if (cell.length !== 3 || !cell.every(Number.isSafeInteger) || x < 0 || y < 0 || bytes <= 0 || index.has(key(cell)))
      throw Error("Expected unique [east, north, fileSizeInBytes] entries. Refresh --catalog");
    index.set(key(cell), cell);
    const id = origin(cell, size);
    if (!blocks.has(id)) blocks.set(id, { id, size, sheets: [] });
    blocks.get(id).sheets.push(cell);
  }
  for (const block of blocks.values()) {
    const inputs = new Set(block.sheets);
    for (const [e, n] of block.sheets)
      for (let x = e - 1; x <= e + 1; x++)
        for (let y = n - 1; y <= n + 1; y++) {
          const neighbour = index.get(key([x, y]));
          if (neighbour) inputs.add(neighbour);
        }
    block.ring = [...inputs].slice(block.sheets.length).sort(order);
    block.bytes = [...inputs].reduce((sum, cell) => sum + cell[2], 0);
    block.requiredBytes = requiredBytes(block);
    block.cpuSeconds = 36 * block.sheets.length;
  }
  if (size === 10 && Number.isFinite(limit)) {
    const fits = block => block.requiredBytes <= limit;
    // Plan from the full catalogue so split children still see adjacent parents.
    const children = plan(catalog, 5).filter(b => !fits(blocks.get(origin(b.sheets[0], 10))));
    return [...blocks.values()].filter(fits).concat(children).sort((a, b) => a.id.localeCompare(b.id));
  }
  return [...blocks.values()];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const catalog = JSON.parse(await readFile(process.argv[2], "utf8"));
  const blocks = plan(catalog, Number(process.argv[3] || 10), Number(process.argv[4] || Infinity));
  const bytes = blocks.reduce((sum, b) => sum + b.bytes, 0);
  console.log(JSON.stringify(blocks));
  console.error(blocks.length, "blocks,", catalog.length, "sheets,", (bytes / 1e12).toFixed(6), "TB including rings");
}
