// O-map sharpness and cost on high-DPI screens. Runs against a local `next start`:
// screenshots a 300×300 device-px crop of the map centre at a few zoom levels, then
// counts the o-map archive requests and the time until they stop on a throttled
// connection (10 Mbit/s, 40 ms RTT, cold cache).
//
//   NEXT_PUBLIC_OKORT_URL=https://tiles.mahoje.dk/okort-<date>-<id>.pmtiles npm run build
//   PLAYWRIGHT_DIR=/path/to/node_modules node tests/e2e/okort-retina.mjs <out-dir> [label]
//
// PLAYWRIGHT_DIR must contain `playwright` or `playwright-core` (not a repo dependency);
// CHROME_PATH points at a browser when Playwright has none of its own; ZOOMS, DPRS and
// RUNS override the defaults (13,15,16.5 / 2 / 2). Writes
// <out-dir>/<label>-<viewport>-z<zoom>.png and <out-dir>/<label>.json.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";

const PORT = Number(process.env.PORT || 3000 + Math.floor(Math.random() * 900) + 4000);
const BASE = `http://localhost:${PORT}`;
const dir = process.env.PLAYWRIGHT_DIR;
const require = createRequire(dir ? `${dir}/` : import.meta.url);
let pw;
try {
  pw = require("playwright");
} catch {
  pw = require("playwright-core");
}
const out = process.argv[2];
const label = process.argv[3] || "run";
if (!out) throw new Error("usage: okort-retina.mjs <out-dir> [label]");
mkdirSync(out, { recursive: true });

// Silkeborg Vesterskov, inside the o-map coverage.
const SPOT = [56.135, 9.53];
const ZOOMS = (process.env.ZOOMS || "13,15,16.5").split(",").map(Number);
const VIEWPORTS = { phone: { width: 390, height: 844 }, desktop: { width: 1366, height: 900 } };
// Crop centre in CSS px; the crosshair sits at about (195, 252) on the phone and (843, 449) on the desktop.
const CROP_CENTRE = { phone: [95, 160], desktop: [700, 320] };
const DPRS = (process.env.DPRS || "2").split(",").map(Number);
const RUNS = Number(process.env.RUNS || 2);
const QUIET_MS = 2500;
const ARCHIVE = /\/okort[^/]*\.pmtiles/;

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { stdio: "ignore" });
let browser;
const results = [];
try {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(BASE)).ok) break;
    } catch {}
    await sleep(500);
  }
  browser = await pw.chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});

  // One cold page load: archive requests and when they went quiet, relative to navigation.
  async function load(viewport, dpr, zoom, throttle) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: dpr, serviceWorkers: "block", isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    if (throttle) {
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false, latency: 40, downloadThroughput: (10e6 / 8), uploadThroughput: (10e6 / 8),
      });
    }
    const pending = new Map();
    let start = 0, lastDone = 0, requests = 0, bytes = 0;
    cdp.on("Network.requestWillBeSent", (e) => {
      if (!start && e.type === "Document") start = e.timestamp;
      if (!ARCHIVE.test(e.request.url)) return;
      requests++;
      pending.set(e.requestId, e.timestamp);
    });
    const finish = (e) => {
      if (!pending.delete(e.requestId)) return;
      lastDone = Math.max(lastDone, e.timestamp);
      bytes += e.encodedDataLength || 0;
    };
    cdp.on("Network.loadingFinished", finish);
    cdp.on("Network.loadingFailed", finish);
    const url = `${BASE}/?c=${SPOT[0].toFixed(5)},${SPOT[1].toFixed(5)},${zoom.toFixed(2)}&l=ok`;
    await page.goto(url);
    await page.waitForSelector(".maplibregl-canvas");
    // Quiet: nothing in flight and nothing new for QUIET_MS.
    let seen = -1, since = Date.now();
    for (let t = 0; t < 120_000; t += 200) {
      await sleep(200);
      if (requests !== seen || pending.size) {
        seen = requests;
        since = Date.now();
      } else if (Date.now() - since > QUIET_MS && requests > 0) break;
    }
    return { page, context, requests, bytes, idleMs: Math.round((lastDone - start) * 1000) };
  }

  for (const [name, viewport] of Object.entries(VIEWPORTS)) {
    for (const dpr of DPRS) {
      for (const zoom of ZOOMS) {
        // Screenshot on an unthrottled load.
        const shot = await load(viewport, dpr, zoom, false);
        const size = 300 / dpr;
        // Up and left of the crosshair (the view's centre), clear of it and of the controls.
        const [cx, cy] = CROP_CENTRE[name];
        const file = `${out}/${label}-${name}-dpr${dpr}-z${zoom}.png`;
        await shot.page.screenshot({ path: file, clip: { x: cx - size / 2, y: cy - size / 2, width: size, height: size } });
        if (zoom === 15) await shot.page.screenshot({ path: `${out}/${label}-${name}-dpr${dpr}-z${zoom}-full.png` });
        await shot.context.close();
        const runs = [];
        for (let r = 0; r < RUNS; r++) {
          const run = await load(viewport, dpr, zoom, true);
          await run.context.close();
          runs.push({ requests: run.requests, bytes: run.bytes, idleMs: run.idleMs });
        }
        const row = { label, viewport: name, dpr, zoom, crop: file, runs };
        console.log(JSON.stringify(row));
        results.push(row);
      }
    }
  }
  writeFileSync(`${out}/${label}.json`, JSON.stringify(results, null, 2));
} finally {
  await browser?.close();
  server.kill();
}
