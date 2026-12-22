// Screenshots of the Friluftsliv layers with a popup open (docs/screenshots/friluftsliv),
// desktop and mobile, for the README and the PR. Uses an existing Playwright
// installation; installs nothing.
// npm run build && KORT_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/capture-friluftsliv.mjs
import { execFileSync, spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";

const { chromium } = await import(process.env.KORT_PLAYWRIGHT_MODULE || "playwright");
const port = 6000 + Math.floor(Math.random() * 1000);
const base = `http://localhost:${port}`;
const OUT = "docs/screenshots/friluftsliv";
const ALL = "fn-100,fm-100,ft-100,fh-100,fp-100,fw-100,fv-100,fl-100,fb-100,fs-100";

const PLACES = [
  { name: "rold-skov", lat: 56.8, lng: 9.85, zoom: 12 },
  { name: "gribskov", lat: 56.0, lng: 12.3, zoom: 12 },
  // A shelter with a season (April to October): grey with a red slash in winter.
  // Centred a little north of it, so the crosshair does not cover the icon.
  { name: "lukket-i-dag", lat: 55.9795, lng: 11.89245, zoom: 14, devices: ["desktop"] },
];
const DEVICES = [
  { name: "desktop", viewport: { width: 1440, height: 900 }, mobile: false },
  { name: "mobil", viewport: { width: 390, height: 844 }, mobile: true },
];

/** Shelters, fire places and tent sites from our snapshot, nearest the centre first. */
async function targets(place) {
  const out = [];
  for (const kind of ["shelter", "baalplads", "lejrplads"]) {
    const fc = JSON.parse(await readFile(`public/data/ude/${kind}.geojson`, "utf8"));
    for (const f of fc.features) {
      if (f.geometry.type !== "Point") continue;
      const [lng, lat] = f.geometry.coordinates;
      const d = Math.hypot((lng - place.lng) * Math.cos((place.lat * Math.PI) / 180), lat - place.lat);
      out.push({ lng, lat, d, name: f.properties.name ?? kind });
    }
  }
  return out.sort((a, b) => a.d - b.d);
}

/** CSS pixel offset of a point from the map centre (MapLibre: 512 px world at zoom 0). */
function offset(place, p) {
  const world = 512 * 2 ** place.zoom;
  const x = (lng) => ((lng + 180) / 360) * world;
  const y = (lat) => {
    const s = Math.sin((lat * Math.PI) / 180);
    return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * world;
  };
  return { dx: x(p.lng) - x(place.lng), dy: y(p.lat) - y(place.lat) };
}

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { stdio: ["ignore", "pipe", "pipe"] });
let serverOutput = "";
server.stdout.on("data", (c) => (serverOutput += c));
server.stderr.on("data", (c) => (serverOutput += c));
let browser;
const report = [];
try {
  for (let i = 0; i < 150; i++) {
    if (server.exitCode !== null) throw new Error(serverOutput);
    try { if ((await fetch(base)).ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 200));
    if (i === 149) throw new Error("Local server did not become ready");
  }
  browser = await chromium.launch({ headless: true });
  await mkdir(OUT, { recursive: true });
  for (const place of PLACES) {
    const candidates = await targets(place);
    for (const device of DEVICES.filter((d) => !place.devices || place.devices.includes(d.name))) {
      const context = await browser.newContext({
        viewport: device.viewport,
        isMobile: device.mobile,
        hasTouch: device.mobile,
        deviceScaleFactor: device.mobile ? 2 : 1,
        colorScheme: "light",
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const ude = [];
      page.on("response", (r) => r.url().includes("/data/ude/") && ude.push(`${r.status()} ${r.url().split("/").pop()}`));
      await page.goto(`${base}/?c=${place.lat.toFixed(5)},${place.lng.toFixed(5)},${place.zoom}&l=dtk&ov=${ALL}`, { waitUntil: "domcontentloaded" });
      const canvas = page.locator(".maplibregl-canvas");
      await canvas.waitFor();
      await page.waitForTimeout(9000);
      const box = await canvas.boundingBox();
      // The map centre is the crosshair, not the canvas centre: on mobile the sheet pads the map.
      const cross = await page.locator("svg[viewBox='0 0 28 28']").first().boundingBox();
      const cx = cross ? cross.x + cross.width / 2 : box.x + box.width / 2;
      const cy = cross ? cross.y + cross.height / 2 : box.y + box.height / 2;
      let opened;
      for (const t of candidates.slice(0, 12)) {
        const { dx, dy } = offset(place, t);
        const x = cx + dx;
        const y = cy + dy;
        if (x < box.x + 20 || x > box.x + box.width - 20 || y < box.y + 120 || y > box.y + box.height * (device.mobile ? 0.55 : 0.95)) continue;
        if (device.mobile) await page.touchscreen.tap(x, y);
        else await page.mouse.click(x, y);
        await page.waitForTimeout(600);
        if (await page.locator(".maplibregl-popup").count()) {
          opened = t.name;
          break;
        }
      }
      await page.waitForTimeout(500);
      const file = `${OUT}/${place.name}-${device.name}.png`;
      await page.screenshot({ path: file });
      const popup = opened ? (await page.locator(".maplibregl-popup").innerText()).replace(/\s+/g, " ").slice(0, 160) : "";
      report.push({ file, popupFor: opened ?? null, popup, ude: ude.sort(), errors });
      await context.close();
    }
  }
  // The layer menu with the Friluftsliv group open, on both devices.
  for (const device of DEVICES) {
    const context = await browser.newContext({
      viewport: device.viewport, isMobile: device.mobile, hasTouch: device.mobile,
      deviceScaleFactor: device.mobile ? 2 : 1, colorScheme: "light",
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${base}/?c=56.80000,9.85000,12&l=dtk&ov=fs-100,fb-100,fn-100`, { waitUntil: "domcontentloaded" });
    await page.locator(".maplibregl-canvas").waitFor();
    await page.waitForTimeout(4000);
    await page.locator("button[title='Kortlag']").click();
    const summary = page.locator("summary", { hasText: "Friluftsliv" }).first();
    await summary.click();
    // Scroll the menu so the whole open group shows, down to its note.
    await page.locator("details[open] a", { hasText: "Om data" }).first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    const file = `${OUT}/menu-${device.name}.png`;
    await page.screenshot({ path: file });
    report.push({ file, menuOpen: await page.locator("details[open] summary", { hasText: "Friluftsliv" }).count(), errors });
    await context.close();
  }
  // A PDF of Gribskov on a blank base (works without map tiles): the layers and their credit on paper.
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, colorScheme: "light" });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${base}/?c=56.00000,12.30000,13&l=n&s=25000&f=A4&o=p&d=150&ov=${ALL}`, { waitUntil: "domcontentloaded" });
    await page.locator(".maplibregl-canvas").waitFor();
    await page.waitForTimeout(5000);
    const download = page.waitForEvent("download", { timeout: 240000 });
    await page.getByRole("button", { name: /Download PDF/ }).first().click();
    const pdf = `${tmpdir()}/friluftsliv-gribskov.pdf`;
    await (await download).saveAs(pdf);
    execFileSync("pdftoppm", ["-png", "-r", "80", "-f", "1", "-l", "1", "-singlefile", pdf, `${OUT}/gribskov-pdf`]);
    const text = execFileSync("pdftotext", [pdf, "-"]).toString().replace(/\s+/g, " ");
    report.push({ file: `${OUT}/gribskov-pdf.png`, credit: /Friluftsliv: GeoDanmark \(GeoFA\)/.test(text), militaryCredit: /Forsvarets områder: OpenStreetMap/.test(text), errors });
    await context.close();
  }
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser?.close();
  server.kill();
}
