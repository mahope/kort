// Run against a local production build with BASE and PLAYWRIGHT_DIR (see offline.mjs).
import { createRequire } from "node:module";
import { gzipSync } from "node:zlib";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";

const { chromium } = createRequire(`${process.env.PLAYWRIGHT_DIR}/`)("playwright");
const dir = ".next/static/chunks/";
const chunks = readdirSync(dir).filter((file) => file.endsWith(".js")).map((file) => {
  const js = readFileSync(dir + file);
  return { file, bytes: gzipSync(js).length, js };
});
const libraries = ["jsPDF", "TerraDraw", "maplibregl"].map((name) => {
  const chunk = chunks.filter(({ js }) => js.includes(name)).sort((a, b) => b.bytes - a.bytes)[0];
  assert(chunk, `Could not identify ${name}`);
  return { name, ...chunk };
});
const browser = await chromium.launch({ chromiumSandbox: true });
try {
  for (const route of ["/", "/om", "/topografisk-kort-print"]) {
    // Measure page loads independently of background offline caching.
    const page = await browser.newPage({ serviceWorkers: "block" });
    const files = new Set();
    page.on("request", (req) => files.add(new URL(req.url()).pathname.split("/").pop()));
    await page.goto(new URL(route, process.env.BASE).href);
    await page.waitForSelector(route === "/" ? "canvas" : "h1");
    await page.waitForTimeout(2000); // allow viewport link prefetches
    const loaded = chunks.filter(({ file }) => files.has(file));
    const names = libraries.filter(({ file }) => files.has(file)).map(({ name }) => name);
    console.log(route, loaded.length, "chunks,", loaded.reduce((n, c) => n + c.bytes, 0), "gzip bytes", names);
    if (JSON.stringify(names) !== JSON.stringify(route === "/" ? ["maplibregl"] : [])) process.exitCode = 1;
    await page.close();
  }
} finally {
  await browser.close();
}
