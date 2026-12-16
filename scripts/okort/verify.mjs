import { open, readdir, readFile } from "node:fs/promises";
import { PMTiles, tileIdToZxy, TileType } from "pmtiles";
import assert from "node:assert/strict";
import { cells, root } from "./grid.mjs";

const path = root + "/okort-pilot.pmtiles";
const handle = await open(path);
try {
  const archive = new PMTiles({
    getKey: () => path,
    async getBytes(offset, length) {
      const data = new ArrayBuffer(length);
      const { bytesRead } = await handle.read(new Uint8Array(data), 0, length, offset);
      return { data: data.slice(0, bytesRead) };
    },
  });
  const header = await archive.getHeader();
  assert.equal(header.tileType, TileType.Png);
  assert.equal(header.maxZoom, 17);
  assert.deepEqual((await archive.getMetadata()).cells, cells);
  const names = (await readdir(root + "/xyz")).filter(name => name.endsWith(".png"));
  assert.equal(names.length, header.numAddressedTiles);
  for (const name of names) {
    const tile = await archive.getZxy(...tileIdToZxy(Number.parseInt(name, 10)));
    assert.ok(tile && Buffer.from(tile.data).equals(await readFile(root + "/xyz/" + name)), name);
  }
  console.log("Verified", names.length, "tiles and", cells.length, "cells");
} finally {
  await handle.close();
}
