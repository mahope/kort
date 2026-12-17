import { homedir } from "node:os";
import { createWriteStream, existsSync } from "node:fs";
import { mkdir, open, readFile, rename, writeFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { setTimeout as wait } from "node:timers/promises";
import { validLaz } from "./resume.mjs";
import { root, eachCell, entries } from "./grid.mjs";

const key = (await readFile(process.env.KEY_FILE || homedir() + "/.config/kort/datafordeler.key", "utf8")).trim();
const files = "https://api.datafordeler.dk/FileDownloads/v1.0/";
const wfs = "https://wfs.datafordeler.dk/GEODKV/GEODKV_WFS/1.0.0/WFS";
const dir = root + "/data";
await mkdir(dir, { recursive: true });

async function request(endpoint, params, consume) {
  // Neither exception causes nor server error bodies are safe to log.
  let status;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const url = new URL(endpoint);
      url.search = new URLSearchParams({ ...params, apikey: key });
      const response = await fetch(url, { signal: AbortSignal.timeout(3600000), redirect: "error" });
      status = response.status;
      if (response.ok) return await consume(response);
      await response.body?.cancel();
    } catch {
      /* retry without leaking the request URL */
    }
    await wait(1000 * (attempt + 1));
  }
  throw Error((params.typeNames || endpoint.split("/").pop()) + " failed, HTTP " + (status || "unavailable"));
}

if (process.argv.includes("--catalog")) {
  const grid = [];
  for (let page = 1; ; page++) {
    const result = await request(
      files + "GetAvailablePointCloudFileDownloads",
      {
        Version: 1,
        DataSetName: "Punktsky2023",
        PageNumber: page,
      },
      (r) => r.json(),
    );
    const meta = result.paginationMetadata;
    if (meta.currentPage !== page) throw Error("Unexpected catalog page");
    for (const sheet of result.availableFileDownloads) {
      const [, y, x] = sheet.fileName.match(/^punktsky_1km_(\d+)_(\d+)\.laz$/i);
      grid.push([Number(x), Number(y), sheet.fileSizeInBytes]);
    }
    console.log(page, "/", meta.totalPages);
    if (page === meta.totalPages) {
      if (new Set(grid.map(([x, y]) => x + "," + y)).size !== meta.totalCount) throw Error("Incomplete national grid");
      break;
    }
  }
  await writeFile(root + "/denmark.json", JSON.stringify(grid));
} else
  await eachCell(async (x, y, id, index) => {
    const base = dir + "/" + id;
    const expected = entries[index][2];
    if (expected ? !await validLaz(base + ".laz", expected) : !existsSync(base + ".laz")) {
      const catalog = await request(
        files + "GetAvailablePointCloudFileDownloads",
        {
          Version: 1,
          DataSetName: "Punktsky2023",
          MinX: x + 1,
          MinY: y + 1,
          MaxX: x + 999,
          MaxY: y + 999,
        },
        (r) => r.json(),
      );
      const matches = catalog.availableFileDownloads.filter(
        (f) => f.fileName.toLowerCase() === "punktsky_1km_" + id + ".laz",
      );
      if (matches.length !== 1) throw Error("Expected one DHM sheet");
      const sheet = matches[0];
      if (expected && expected !== sheet.fileSizeInBytes) throw Error("Catalogue changed");
      await request(files + "GetPointCloudFile", { Id: sheet.id }, async (r) => {
        const tmp = base + ".part";
        await pipeline(r.body, createWriteStream(tmp));
        const handle = await open(tmp);
        try {
          const { buffer } = await handle.read(Buffer.alloc(4));
          if (buffer.toString() !== "LASF" || (await handle.stat()).size !== sheet.fileSizeInBytes)
            throw Error("Invalid LAZ");
        } finally {
          await handle.close();
        }
        await rename(tmp, base + ".laz");
      });
    }
    if (index >= Number(process.env.TARGET_COUNT ?? entries.length)) return;
    for (const layer of ["vejmidte", "bygning", "soe", "vandloebsmidte", "hegn"]) {
      const path = base + "." + layer + ".json";
      if (existsSync(path)) continue;
      const features = await request(
        wfs,
        {
          service: "WFS",
          version: "2.0.0",
          request: "GetFeature",
          typeNames: "geodkv_v001:" + layer + "_current",
          bbox: [x - 5, y - 5, x + 1005, y + 1005, "EPSG:25832"].join(","),
          srsName: "EPSG:25832",
          outputFormat: "application/json",
        },
        async (r) => {
          const data = await r.json();
          if (Number(data.numberMatched ?? data.totalFeatures) !== data.features.length)
            throw Error("Partial WFS response");
          return data.features
            .filter(({ properties }) => layer !== "vandloebsmidte" || properties.synligVandloebsmidte === true)
            .map(({ geometry, properties }) => ({
              geometry,
              path: properties.vejmidtetype === "Sti",
            }));
        },
      );
      await writeFile(path + ".part", JSON.stringify(features));
      await rename(path + ".part", path);
    }
  });
