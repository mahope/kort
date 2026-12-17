// @vitest-environment node
import { test, expect } from "vitest";
import { mkdir, mkdtemp, readFile, stat, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { plan } from "./blocks.mjs";
import sharp from "sharp";
import { validLaz, validSheet, world } from "./resume.mjs";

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
    await writeFile(dir + "/map.pgw", world(550000, 6294000));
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
    await writeFile(output + "/map.pgw", world(550000, 6294000));
    await sharp({ create: { width: 2400, height: 2400, channels: 3, background: "green" } }).png().toFile(output + "/map.png");
    await expect(run("exit 19")).rejects.toThrow("Stage failed: 19");
    expect((await stat(dir + "/data/" + id + ".laz")).size).toBe(8);
    await run('test -s "sheets/$BLOCK_ID/map.png"');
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
