import { execFileSync, spawn } from "node:child_process";
import { mkdir, readFile, rename, rm, statfs, writeFile, readdir } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { key, plan, requiredBytes } from "./blocks.mjs";
import { validLaz, validSheet } from "./resume.mjs";

const id = process.argv[2];
if (!process.env.WORK || !/^\d+_\d+$/.test(id)) throw Error("Set WORK and supply one block ID");
const work = resolve(process.env.WORK, id);
const blocks = JSON.parse(await readFile(process.env.BLOCKS || resolve(process.env.WORK, "blocks.json"), "utf8"));
const block = blocks.find(b => b.id === id);
if (!block) throw Error("Unknown block");
const inputs = [...block.sheets, ...block.ring];
const expected = plan(inputs, block.size).find(b => b.id === id);
if (!isDeepStrictEqual(expected, { requiredBytes: requiredBytes(block), ...block })) throw Error("Invalid block");
await mkdir(work, { recursive: true });
const manifest = work + "/block.json";
try {
  await writeFile(manifest, JSON.stringify(block), { flag: "wx" });
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  if (!isDeepStrictEqual(JSON.parse(await readFile(manifest, "utf8")), block)) throw Error("Changed plan, use fresh WORK");
}

const laz = cell => work + "/data/" + key(cell) + ".laz";
const sheet = cell => work + "/sheets/" + key(cell);
const disk = path => Number(execFileSync("du", ["-s", "-B1", path], { encoding: "utf8" }).split(/\s/)[0]);
const ticks = Number(execFileSync("getconf", ["CLK_TCK"]));
function cpu() {
  // Linux includes waited-for grandchildren in cutime and cstime.
  const fields = readFileSync("/proc/self/stat", "utf8").split(") ")[1].split(" ");
  return fields.slice(11, 15).reduce((sum, v) => sum + Number(v), 0) / ticks;
}
const metrics = { id, sheets: block.sheets.length, ring: block.ring.length, inputBytes: block.bytes,
  peakDiskBytes: disk(work), stages: {} };
const sample = () => { metrics.peakDiskBytes = Math.max(metrics.peakDiskBytes, disk(work)); };
async function stage(name, task) {
  const start = performance.now(), initial = cpu();
  const timer = setInterval(sample, 2000);
  try {
    const bytes = await task();
    sample();
    const seconds = (performance.now() - start) / 1000;
    metrics.stages[name] = { bytes, seconds: +seconds.toFixed(3), cpuSeconds: +(cpu() - initial).toFixed(2) };
  } finally {
    clearInterval(timer);
  }
}
function run(command, args, extra) {
  return new Promise((ok, fail) => {
    const child = spawn(command, args, { stdio: "inherit", cwd: work, env: { ...process.env, WORK: work, ...extra } });
    child.on("error", fail);
    child.on("close", code => code === 0 ? ok() : fail(Error("Stage failed: " + code)));
  });
}
const script = name => resolve(import.meta.dirname, name + ".mjs");
const missing = [];
for (const cell of block.sheets) if (!await validSheet(sheet(cell), cell)) missing.push(cell);
// Upload only files belonging to this plan, even when resuming.
const expectedIds = new Set(block.sheets.map(key));
await mkdir(work + "/sheets", { recursive: true });
for (const entry of await readdir(work + "/sheets"))
  if (!expectedIds.has(entry)) throw Error("Unexpected output " + entry);
if (missing.length) {
  await rm(work + "/.okort-batch", { recursive: true, force: true });
  for (const cell of inputs) await rm(work + "/data/" + key(cell) + ".part", { force: true });
  let needed = 0;
  for (const cell of inputs) if (!await validLaz(laz(cell), cell[2])) needed += cell[2];
  const required = requiredBytes(block, needed);
  const { bavail, bsize } = await statfs(work);
  if (bavail * bsize < required) throw Error("Insufficient free disk, need " + required + " bytes");
  const grid = work + "/inputs.json";
  await writeFile(grid, JSON.stringify(inputs));
  await stage("download", async () => {
    await run(process.execPath, [script("download")], { GRID: grid, JOBS: process.env.JOBS || "8", TARGET_COUNT: String(block.sheets.length) });
    return needed;
  });
  const download = metrics.stages.download;
  download.MBps = +(needed / 1e6 / download.seconds).toFixed(3);
  await writeFile(grid, JSON.stringify(missing));
  await stage("render", async () => {
    await run(process.execPath, [script("render")], { GRID: grid });
    return disk(work + "/sheets");
  });
}
if (!missing.length) {
  try {
    const prior = JSON.parse(await readFile(work + "/metrics.json", "utf8"));
    for (const name of ["download", "render"])
      if (prior.stages[name]) metrics.stages[name] = prior.stages[name];
    metrics.peakDiskBytes = Math.max(metrics.peakDiskBytes, prior.peakDiskBytes);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
await stage("verify", async () => {
  for (const cell of block.sheets) if (!await validSheet(sheet(cell), cell)) throw Error("Invalid output " + key(cell));
  return disk(work + "/sheets");
});
if (process.env.UPLOAD) await stage("upload", async () => {
  await run("/bin/sh", ["-ec", process.env.UPLOAD], { BLOCK_ID: id });
  return metrics.stages.verify.bytes;
});
metrics.uploaded = Boolean(process.env.UPLOAD);
await writeFile(work + "/metrics.json.part", JSON.stringify(metrics, null, 2) + "\n");
await rename(work + "/metrics.json.part", work + "/metrics.json");
for (const cell of inputs) await rm(laz(cell), { force: true });
console.log(metrics);
