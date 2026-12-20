import { homedir } from "node:os";
import { createWriteStream, existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { setTimeout as wait } from "node:timers/promises";
import { validLaz } from "./resume.mjs";
import { root, eachCell, entries } from "./grid.mjs";

// OFFLINE=1 (DTM workers): every input is staged, so never read the key or call Datafordeler.
const offline = process.env.OFFLINE === "1";
const key = offline ? "" : (await readFile(process.env.KEY_FILE || homedir() + "/.config/kort/datafordeler.key", "utf8")).trim();
const files = "https://api.datafordeler.dk/FileDownloads/v1.0/";
const wfs = "https://wfs.datafordeler.dk/GEODKV/GEODKV_WFS/1.0.0/WFS";
const dir = root + "/data";
await mkdir(dir, { recursive: true });

// Many workers share the API, so back off exponentially with jitter (two to six minutes in total).
const ATTEMPTS = Number(process.env.ATTEMPTS || 9);
if (!Number.isSafeInteger(ATTEMPTS) || ATTEMPTS < 1) throw Error("ATTEMPTS must be a positive integer");
async function request(endpoint, params, consume) {
  // Neither exception causes nor server error bodies are safe to log.
  if (offline) throw Error((params.typeNames || endpoint.split("/").pop()) + " missing from the staged inputs");
  let status, consumeErrors = 0;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    let retryAfter = 0;
    try {
      const url = new URL(endpoint);
      url.search = new URLSearchParams({ ...params, apikey: key });
      const response = await fetch(url, { signal: AbortSignal.timeout(3600000), redirect: "error" });
      status = response.status;
      if (response.ok) {
        try {
          return await consume(response);
        } catch {
          // A bad body (invalid LAZ, partial WFS) is rarely transient: allow two more tries, not nine.
          if (++consumeErrors > 2) break;
        }
      } else {
        // Only the delta-seconds form; an HTTP date falls back to the backoff.
        retryAfter = Number(response.headers.get("retry-after")) || 0;
        await response.body?.cancel();
        // Other client errors will not change on a retry.
        if (status >= 400 && status < 500 && status !== 408 && status !== 429) break;
      }
    } catch {
      /* retry without leaking the request URL */
    }
    if (attempt < ATTEMPTS - 1) {
      const backoff = Math.min(120, 2 ** attempt) * (0.5 + Math.random());
      console.error((params.typeNames || endpoint.split("/").pop()) + " HTTP " + (status || "unavailable") + ", retry " + (attempt + 1));
      await wait(1000 * Math.max(backoff, Math.min(retryAfter, 300)));
    }
  }
  throw Error((params.typeNames || endpoint.split("/").pop()) + " failed, HTTP " + (status || "unavailable"));
}

// Optional {"<north>_<east>": "<file id>"} from the national catalogue, so workers skip one lookup per sheet.
// The map is trusted: the id path cannot re-check the sheet name, only LAS signature and size.
const sheetIds = process.env.SHEET_IDS ? JSON.parse(await readFile(resolve(process.env.SHEET_IDS), "utf8")) : {};

function fetchSheet(base, sheet) {
  return request(files + "GetPointCloudFile", { Id: sheet.id }, async (r) => {
    const tmp = base + ".part";
    await pipeline(r.body, createWriteStream(tmp));
    if (!await validLaz(tmp, sheet.fileSizeInBytes)) throw Error("Invalid LAZ");
    await rename(tmp, base + ".laz");
  });
}

if (process.argv.includes("--catalog")) {
  const grid = [], ids = {};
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
      ids[y + "_" + x] = sheet.id;
    }
    console.log(page, "/", meta.totalPages);
    if (page === meta.totalPages) {
      if (new Set(grid.map(([x, y]) => x + "," + y)).size !== meta.totalCount) throw Error("Incomplete national grid");
      break;
    }
  }
  await writeFile(root + "/denmark.json", JSON.stringify(grid));
  await writeFile(root + "/denmark-ids.json", JSON.stringify(ids));
} else
  await eachCell(async (x, y, id, index) => {
    const base = dir + "/" + id;
    const expected = entries[index][2];
    if (expected && sheetIds[id] && !await validLaz(base + ".laz", expected)) {
      // validLaz checks the size from the catalogue, which replaces the lookup's size check.
      await fetchSheet(base, { id: sheetIds[id], fileSizeInBytes: expected });
    } else if (expected ? !await validLaz(base + ".laz", expected) : !existsSync(base + ".laz")) {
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
      await fetchSheet(base, sheet);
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
