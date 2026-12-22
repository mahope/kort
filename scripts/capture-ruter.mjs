// Screenshots of the route catalogue (docs/screenshots/ruter), desktop and mobile.
// Uses an existing Playwright (or playwright-core) installation and installs nothing.
//
//   (serve $WORK/out from scripts/ruter with CORS and Range on http://localhost:6346, e.g. a small static server)
//   NEXT_PUBLIC_RUTER_URL=http://localhost:6346 npm run build
//   KORT_PLAYWRIGHT_MODULE=/path/to/playwright-core/index.mjs CHROME=/usr/bin/google-chrome node scripts/capture-ruter.mjs
//
// The base map is OpenStreetMap (l=osm), so the pictures do not depend on a Datafordeler key.
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";

const { chromium } = await import(process.env.KORT_PLAYWRIGHT_MODULE || "playwright");
const port = 6345;
const base = `http://localhost:${port}`;
const OUT = "docs/screenshots/ruter";
const DK = "dk/geofa-dc439f06-8965-11ea-b359-062b96cbb5a0"; // Den gule vandrerute i Vesterskov (Naturstyrelsen)
const SE = "se/osm-r18864010"; // Kungsleden Etapp 13: Vakkotavare - Saltoluokta

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { stdio: ["ignore", "pipe", "pipe"] });
let log = "";
server.stdout.on("data", (d) => (log += d));
server.stderr.on("data", (d) => (log += d));

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(base + "/ruter")).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Server did not start:\n" + log);
}

const VIEWPORTS = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } };

async function settle(page, ms = 2500) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(ms);
}

async function openSheet(page, kind) {
  if (kind !== "mobile") return;
  // Pull the bottom sheet up so the panel shows next to a strip of map.
  await page.evaluate(() => document.querySelector("#sektion-ruter")?.scrollIntoView({ block: "start" }));
}

try {
  await waitForServer();
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const errors = [];
  for (const [kind, viewport] of Object.entries(VIEWPORTS)) {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.isMobile, hasTouch: viewport.hasTouch, deviceScaleFactor: viewport.deviceScaleFactor ?? 1, locale: "da-DK" });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(`${kind}: ${e.message}`));
    page.on("console", (m) => m.type() === "error" && errors.push(`${kind} console: ${m.text()}`));

    // 1. Routes near Silkeborg with filters: hiking, 5-15 km, loops only.
    await page.goto(`${base}/?c=56.155,9.53,12&l=osm&ruter=1`);
    await page.getByText("Søg i ruterne").waitFor({ timeout: 20000 });
    await page.getByRole("radio", { name: "5 til 15 km" }).click();
    await page.getByText("Kun rundture").click();
    await page.locator("#sektion-ruter li button").first().waitFor({ timeout: 20000 });
    await openSheet(page, kind);
    await settle(page);
    await page.screenshot({ path: `${OUT}/silkeborg-filtre-${kind}.png` });

    // 2. A Danish GeoFA route chosen (detail in the panel, highlighted on the map).
    await page.goto(`${base}/?l=osm&rute=${DK}`);
    await page.getByRole("button", { name: "Print ruten" }).waitFor({ timeout: 20000 });
    await openSheet(page, kind);
    await settle(page, 4000);
    await page.screenshot({ path: `${OUT}/geofa-rute-${kind}.png` });

    // 3. "Print ruten": the frame fits the route.
    await page.getByRole("button", { name: "Print ruten" }).click();
    await settle(page, 4000);
    await page.screenshot({ path: `${OUT}/geofa-print-${kind}.png` });

    // 4. A foreign trail: a Kungsleden stage.
    await page.goto(`${base}/?l=osm&rute=${SE}`);
    await page.getByRole("button", { name: "Print ruten" }).waitFor({ timeout: 20000 });
    await openSheet(page, kind);
    await settle(page, 4000);
    await page.screenshot({ path: `${OUT}/kungsleden-${kind}.png` });

    // 5. The route pages.
    for (const [name, path] of [["side-geofa", "/ruter/dk/den-gule-vandrerute-i-vesterskov-dc439f06"], ["side-kungsleden", "/ruter/se/kungsleden-etapp-13-vakkotavare-saltoluokta-r18864010"], ["oversigt", "/ruter"]]) {
      const res = await page.goto(base + path);
      if (!res?.ok()) errors.push(`${kind}: ${path} answered ${res?.status()}`);
      await settle(page, 2500);
      await page.screenshot({ path: `${OUT}/${name}-${kind}.png`, fullPage: true });
    }
    await context.close();
  }
  await browser.close();
  if (errors.length) console.log("Browser errors:\n" + [...new Set(errors)].join("\n"));
  console.log("Screenshots in", OUT);
} finally {
  server.kill();
}
