// @vitest-environment node
import { test, expect } from "vitest";
import { mkdir, mkdtemp, readFile, stat, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { plan } from "./blocks.mjs";
import sharp from "sharp";
import { validLaz, validSheet, publishManifest } from "./resume.mjs";

const centre = "0.4166666666666667\n0\n0\n-0.4166666666666667\n550000.2083333334\n6294999.791666667\n";

test("publish only complete manifests and never replace a competing plan", async () => {
  const dir = await mkdtemp(tmpdir() + "/okort-plan-");
  try {
    const path = dir + "/block.json";
    async function* interrupted() {
      yield "{";
      throw Error("interrupted");
    }
    await expect(publishManifest(path, interrupted())).rejects.toThrow("interrupted");
    await expect(stat(path)).rejects.toMatchObject({ code: "ENOENT" });
    await publishManifest(path, '{"id":1}');
    await expect(publishManifest(path, '{"id":2}')).rejects.toMatchObject({ code: "EEXIST" });
    expect(await readFile(path, "utf8")).toBe('{"id":1}');
  } finally {
    await rm(dir, { recursive: true });
  }
});

test("reject truncated, mislabelled and incomplete checkpoints", async () => {
  const dir = await mkdtemp(tmpdir() + "/okort-");
  try {
    const file = dir + "/sample.laz";
    expect(await validLaz(file, 8)).toBe(false);
    await writeFile(file, "LASFdata");
    expect(await validLaz(file, 8)).toBe(true);
    expect(await validLaz(file, 10)).toBe(false);
    await writeFile(file, "HTMLdata");
    expect(await validLaz(file, 8)).toBe(false);
    const png = await sharp({ create: { width: 2400, height: 2400, channels: 3, background: "green" } }).png().toBuffer();
    await writeFile(dir + "/map.png", png);
    expect(await validSheet(dir, [550, 6294])).toBe(false);
    await writeFile(dir + "/map.pgw", "0.4166666666666667\n0\n0\n-0.4166666666666667\n550000\n6295000\n");
    expect(await validSheet(dir, [550, 6294])).toBe(false);
    await writeFile(dir + "/map.pgw", centre);
    expect(await validSheet(dir, [550, 6294])).toBe(true);
    expect(await validSheet(dir, [551, 6294])).toBe(false);
    await writeFile(dir + "/map.png", png.subarray(0, 1000));
    expect(await validSheet(dir, [550, 6294])).toBe(false);
  } finally {
    await rm(dir, { recursive: true });
  }
});

test("retry a failed upload from verified sheets without fetching, then clean only planned LAZ", async () => {
  const work = await mkdtemp(tmpdir() + "/okort-retry-");
  const id = "6294_550";
  const dir = work + "/" + id;
  const output = dir + "/sheets/" + id;
  const run = (UPLOAD) => promisify(execFile)(process.execPath, [import.meta.dirname + "/block.mjs", id], {
    env: { ...process.env, WORK: work, KEY_FILE: work + "/absent", UPLOAD },
  });
  try {
    await mkdir(output, { recursive: true });
    await mkdir(dir + "/data");
    await writeFile(work + "/blocks.json", JSON.stringify(plan([[550, 6294, 8]], 2)));
    await writeFile(dir + "/data/" + id + ".laz", "LASFdata");
    await writeFile(dir + "/data/other.laz", "sentinel");
    await writeFile(output + "/map.pgw", centre);
    await sharp({ create: { width: 2400, height: 2400, channels: 3, background: "green" } }).png().toFile(output + "/map.png");
    await expect(run("exit 19")).rejects.toThrow("Stage failed: 19");
    expect((await stat(dir + "/data/" + id + ".laz")).size).toBe(8);
    await mkdir(dir + "/.okort-batch");
    await run('test -s "sheets/$BLOCK_ID/map.png"');
    await expect(stat(dir + "/.okort-batch")).rejects.toMatchObject({ code: "ENOENT" });
    expect(JSON.parse(await readFile(dir + "/metrics.json", "utf8")).uploaded).toBe(true);
    await expect(stat(dir + "/data/" + id + ".laz")).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readFile(dir + "/data/other.laz", "utf8")).toBe("sentinel");
    await writeFile(work + "/blocks.json", JSON.stringify(plan([[550, 6294, 9]], 2)));
    await expect(run("")).rejects.toThrow("Changed plan");
  } finally {
    await rm(work, { recursive: true });
  }
}, 30000);

test("refuse an oversized plan before starting the downloader", async () => {
  const work = await mkdtemp(tmpdir() + "/okort-capacity-");
  try {
    await writeFile(work + "/blocks.json", JSON.stringify(plan([[550, 6294, 1e14]], 2)));
    await expect(promisify(execFile)(process.execPath, [import.meta.dirname + "/block.mjs", "6294_550"], {
      env: { ...process.env, WORK: work, KEY_FILE: work + "/absent", UPLOAD: "" },
    })).rejects.toThrow("Insufficient free disk");
  } finally {
    await rm(work, { recursive: true });
  }
});

test("checkpoint completed stages through render and upload failures", async () => {
  const work = await mkdtemp(tmpdir() + "/okort-stages-");
  const id = "6294_550";
  const dir = work + "/" + id;
  const metrics = async () => JSON.parse(await readFile(dir + "/metrics.json", "utf8"));
  const run = (PULLAUTA, UPLOAD) => promisify(execFile)(process.execPath, [import.meta.dirname + "/block.mjs", id], {
    env: { ...process.env, WORK: work, BLOCKS: work + "/blocks.json", KEY_FILE: work + "/key",
      NODE_OPTIONS: "--import=" + work + "/offline.mjs", PULLAUTA, UPLOAD, PATH: work + ":" + process.env.PATH },
  });
  try {
    await writeFile(work + "/blocks.json", JSON.stringify(plan([[550, 6294, 8000]], 2)));
    await writeFile(work + "/key", "offline");
    await writeFile(work + "/offline.mjs", `
      globalThis.fetch = async url => {
        if (url.pathname.endsWith("/GetPointCloudFile")) return new Response("LASF".padEnd(8000));
        return Response.json({ availableFileDownloads: [{ fileName: "punktsky_1km_6294_550.laz", fileSizeInBytes: 8000 }],
          numberMatched: 0, features: [] });
      };`);
    await mkdir(dir + "/.okort-batch", { recursive: true });
    await writeFile(dir + "/.okort-batch/large", Buffer.alloc(1024 ** 2));
    await expect(run("/bin/false", "")).rejects.toThrow("Stage failed");
    const downloaded = await metrics();
    expect(downloaded.stages.download.bytes).toBe(8000);
    expect(downloaded.stages.download.MBps).toBeGreaterThan(0);
    await sharp({ create: { width: 12, height: 12, channels: 3, background: "green" } }).png().toFile(work + "/terrain.png");
    await writeFile(work + "/renderer", `#!/bin/sh
cp ../../terrain.png out/6294_550_depr.png
printf '100 0 0 -100 550050 6294950' > out/6294_550_depr.pgw
`, { mode: 0o755 });
    await expect(run(work + "/renderer", "exit 19")).rejects.toThrow("Stage failed: 19");
    const failed = await metrics();
    expect(failed.peakDiskBytes).toBeGreaterThanOrEqual(1024 ** 2);
    expect(failed.stages.download).toEqual(downloaded.stages.download);
    expect(failed.stages.render.bytes).toBeGreaterThan(0);
    expect(failed.stages.verify.bytes).toBe(failed.stages.render.bytes);
    expect(failed.uploaded).toBe(false);
    await writeFile(work + "/du", `#!/bin/sh
if test -f "$3/fatal"; then
  unlink "$3/fatal"
  echo "du: Permission denied" >&2
  exit 1
fi
if test -f "$3/sampling"; then
  mv "$3/sampling" "$3/sampled"
  echo "du: cannot access 'file.part': No such file or directory" >&2
  exit 1
fi
exec /usr/bin/du "$@"
`, { mode: 0o755 });
    const upload = flag => `
      parent=$PPID
      touch ${flag}
      timeout 8 sh -c 'while test -f ${flag}; do sleep 0.1; done'
      kill -0 "$parent" && touch waited
    `;
    await expect(run("/bin/false", upload("fatal"))).rejects.toThrow("Permission denied");
    await stat(dir + "/waited");
    await run("/bin/false", upload("sampling"));
    await stat(dir + "/sampled");
    const done = await metrics();
    expect(done.stages.download).toEqual(failed.stages.download);
    expect(done.stages.render).toEqual(failed.stages.render);
    expect(done.peakDiskBytes).toBeGreaterThanOrEqual(failed.peakDiskBytes);
    expect(done.uploaded).toBe(true);
  } finally {
    await rm(work, { recursive: true });
  }
}, 30000);
