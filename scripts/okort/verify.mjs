import { open, opendir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { PMTiles, tileIdToZxy, TileType } from "pmtiles";
import assert from "node:assert/strict";
import { cells, root } from "./grid.mjs";
import { fromRuns } from "./cellruns.mjs";

const path = root + "/" + (process.env.ARCHIVE || "okort-pilot.pmtiles");
const handle = await open(path);
const read = async (offset, length) => {
  const data = new Uint8Array(length);
  const { bytesRead } = await handle.read(data, 0, length, offset);
  return data.subarray(0, bytesRead);
};
const sorted = list => [...list].map(c => [...c]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);

// Directory entries straight from the bytes, independent of the pmtiles reader.
function entries(gz) {
  const bytes = gunzipSync(gz);
  let pos = 0;
  const get = () => {
    let v = 0, f = 1, b;
    do {
      b = bytes[pos++];
      v += (b & 127) * f;
      f *= 128;
    } while (b >= 128);
    return v;
  };
  const count = get(), list = Array.from({ length: count }, () => ({}));
  let id = 0;
  for (const e of list) e.id = id += get();
  for (const e of list) e.run = get();
  for (const e of list) e.length = get();
  list.forEach((e, i) => {
    const o = get();
    e.offset = o === 0 && i > 0 ? list[i - 1].offset + list[i - 1].length : o - 1;
  });
  return list;
}

try {
  const archive = new PMTiles({
    getKey: () => path,
    async getBytes(offset, length) {
      const data = await read(offset, length);
      return { data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) };
    },
  });
  const header = await archive.getHeader();
  assert.equal(header.tileType, TileType.Png);
  assert.equal(header.maxZoom, 17);
  const metadata = await archive.getMetadata();
  assert.deepEqual(sorted(metadata.cellRuns ? fromRuns(metadata.cellRuns) : metadata.cells), sorted(cells));
  const dtm = metadata.dtmCellRuns ? fromRuns(metadata.dtmCellRuns) : (metadata.dtmCells ?? []);
  assert.deepEqual(sorted(dtm), sorted(process.env.DTM_CELLS ? JSON.parse(await readFile(process.env.DTM_CELLS, "utf8")) : []));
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
  const digestFile = path + ".tiles.json";
  let staged = false;
  if (existsSync(xyz))
    for await (const entry of await opendir(xyz)) {
      if (entry.isDirectory()) {
        const folder = xyz + "/" + entry.name;
        for await (const item of await opendir(folder))
          if (item.name.endsWith(".png")) {
            staged = true;
            await check(folder, item.name, entry.name);
          }
      } else if (entry.name.endsWith(".png")) {
        staged = true;
        await check(xyz, entry.name);
      }
    }
  if (!staged) {
    // DELETE_STAGING: walk every directory entry in ID order, fetch each tile through the
    // reader and compare the running digest with the one pack wrote while copying.
    const reference = JSON.parse(await readFile(digestFile, "utf8"));
    const hash = createHash("sha256");
    const pointers = entries(await read(header.rootDirectoryOffset, header.rootDirectoryLength));
    let previous = -1, end = 0;
    for (const pointer of pointers) {
      assert.equal(pointer.run, 0, "leaf pointers only");
      for (const e of entries(await read(header.leafDirectoryOffset + pointer.offset, pointer.length))) {
        assert.ok(e.id > previous && e.run === 1 && e.offset === end, "entry " + e.id);
        previous = e.id;
        end += e.length;
        const tile = await archive.getZxy(...tileIdToZxy(e.id));
        assert.ok(tile && tile.data.byteLength === e.length, "tile " + e.id);
        hash.update(new Uint8Array(tile.data));
        count++;
      }
    }
    assert.equal(end, header.tileDataLength);
    assert.equal(count, reference.tiles);
    assert.equal(hash.digest("hex"), reference.sha256);
  }
  assert.equal(count, header.numAddressedTiles);
  console.log("Verified", count, "tiles", staged ? "against staging" : "against " + digestFile, "and", cells.length, "cells");
} finally {
  await handle.close();
}
