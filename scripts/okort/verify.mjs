import { open, opendir, readFile } from "node:fs/promises";
import { PMTiles, tileIdToZxy, TileType } from "pmtiles";
import assert from "node:assert/strict";
import { cells, root } from "./grid.mjs";

const path = root + "/" + (process.env.ARCHIVE || "okort-pilot.pmtiles");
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
  const metadata = await archive.getMetadata();
  assert.deepEqual(metadata.cells, cells);
  assert.deepEqual(metadata.dtmCells ?? [], process.env.DTM_CELLS ? JSON.parse(await readFile(process.env.DTM_CELLS, "utf8")) : []);
  let count = 0;
  async function check(folder, name, shard) {
    const id = Number.parseInt(name, 10);
    assert.equal(name, id + ".png");
    if (shard !== undefined) assert.equal(String(Math.floor(id / 4096)), shard);
    const tile = await archive.getZxy(...tileIdToZxy(id));
    assert.ok(tile && Buffer.from(tile.data).equals(await readFile(folder + "/" + name)), name);
    count++;
  }
  const xyz = root + "/xyz";
  for await (const entry of await opendir(xyz)) {
    if (entry.isDirectory()) {
      const folder = xyz + "/" + entry.name;
      for await (const item of await opendir(folder))
        if (item.name.endsWith(".png")) await check(folder, item.name, entry.name);
    } else if (entry.name.endsWith(".png")) await check(xyz, entry.name);
  }
  assert.equal(count, header.numAddressedTiles);
  console.log("Verified", count, "tiles and", cells.length, "cells");
} finally {
  await handle.close();
}
