// Screenshots and PDFs for Norway and Sweden, or --atlantic for the North Atlantic and Finland.
// Runs against a local `next start` after `npm run build`:
//
//   KORT_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/capture-nordic.mjs <outdir>
//
// For each place: a screenshot of the app (map, print frame, sidebar) and the
// downloaded PDF. Also counts tile requests per host, so a run proves which
// sources the screen and the PDF actually used.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const { chromium } = await import(process.env.KORT_PLAYWRIGHT_MODULE || "playwright");
const outDir = process.argv[2] || "capture-nordic";
mkdirSync(outDir, { recursive: true });
const port = Number(process.env.PORT || 3000 + Math.floor(Math.random() * 2000) + 1000);
const base = `http://localhost:${port}`;

const ATLANTIC = [
  ["nuuk", 64.181, -51.721, 25000],
  ["kangerlussuaq", 67.009, -50.69, 50000],
  ["torshavn", 62.01, -6.772, 25000],
  ["thingvellir", 64.258, -21.125, 50000],
  ["landmannalaugar", 63.994, -19.061, 25000],
  ["nuuksio", 60.312, 24.48, 25000],
  ["koli", 63.095, 29.805, 50000],
  ["nuuksio-mapant", 60.312, 24.48, 25000],
  ["danmark-kontrol", 56.104, 9.685, 25000],
].map(([name, lat, lng, scale]) => ({
  name,
  query: `c=${lat},${lng},${scale === 25000 ? 12 : 11}&s=${scale}&f=A4&o=p&d=300&g=1` +
    (name.endsWith("mapant") ? "&l=ma" : ""),
}));

const PLACES = process.argv.includes("--atlantic") ? ATLANTIC : [
  { name: "jotunheimen", query: "c=61.6200,8.3300,12.40&s=25000&f=A4&o=p&d=300&g=1" },
  { name: "jotunheimen-kun-hoejdekurver", query: "c=61.6200,8.3300,12.40&s=25000&f=A4&o=p&d=300&g=1&l=n&ov=kn-100" },
  { name: "kebnekaise", query: "c=67.9000,18.5600,11.40&s=50000&f=A4&o=l&d=200&g=1" },
  { name: "dalsland", query: "c=59.0700,12.3000,12.40&s=25000&f=A4&o=p&d=300&g=1" },
  { name: "svinesund", query: "c=59.1000,11.2600,11.40&s=50000&f=A4&o=l&d=200&g=1" },
  { name: "danmark-kontrol", query: "c=56.1040,9.6850,12.40&s=25000&f=A4&o=p&d=300&g=1" },
];

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
  stdio: ["ignore", "pipe", "pipe"],
});
let serverOutput = "";
server.stdout.on("data", (c) => (serverOutput += c));
server.stderr.on("data", (c) => (serverOutput += c));
let browser;
try {
  for (let i = 0; i < 150; i++) {
    if (server.exitCode !== null) throw new Error(serverOutput);
    try {
      if ((await fetch(base)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
    if (i === 149) throw new Error("Local server did not become ready");
  }
  browser = await chromium.launch({ headless: true, chromiumSandbox: true });

  for (const place of PLACES) {
    if (process.env.PLACE && !place.name.match(process.env.PLACE)) continue;
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const page = await context.newPage();
    const hosts = {};
    const pending = new Set();
    let lastTile = Date.now();
    const settled = (request) => {
      if (pending.delete(request)) lastTile = Date.now();
    };
    page.on("requestfinished", settled);
    page.on("requestfailed", settled);
    let phase = "screen";
    const cspViolations = [];
    page.on("console", (m) => {
      if (/Content Security Policy|Refused to/.test(m.text())) cspViolations.push(m.text().slice(0, 160));
    });
    page.on("request", (req) => {
      const u = new URL(req.url());
      if (u.origin === base && !u.pathname.startsWith("/api/tiles/")) return;
      pending.add(req);
      const key = `${phase}:${u.origin === base ? u.pathname.split("/")[3] : u.host}`;
      hosts[key] = (hosts[key] || 0) + 1;
    });
    const failed = [];
    page.on("requestfailed", (req) => failed.push(`${phase}:${new URL(req.url()).host}`));

    page.on("response", (r) => { if (r.status() >= 400) failed.push(`${phase}:${new URL(r.url()).hostname}:${r.status()}`); });
    await page.goto(`${base}/?${place.query}`, { waitUntil: "domcontentloaded" });
    const button = page.getByRole("button", { name: "Download PDF" });
    await button.waitFor({ timeout: 60000 });
    await page.waitForTimeout(2500);
    // networkidle can already have fired before MapLibre starts its requests.
    const deadline = Date.now() + 90000;
    while (pending.size || Date.now() - lastTile < 2500 || !Object.keys(hosts).length) {
      if (Date.now() > deadline) throw new Error(`Tiles did not settle for ${place.name}`);
      await page.waitForTimeout(250);
    }
    await page.screenshot({ path: join(outDir, `${place.name}-skaerm.png`) });

    if (process.argv.includes("--screen-only")) {
      console.log(JSON.stringify({ place: place.name, hosts, failed: [...new Set(failed)], csp: cspViolations }));
      if (cspViolations.length) process.exitCode = 1;
      await context.close();
      continue;
    }
    phase = "pdf";
    const downloadPromise = page.waitForEvent("download", { timeout: 210000 }).catch(() => null);
    await button.click();
    const toast = page.locator('[role="alert"], [role="status"]').filter({ hasText: /PDF downloadet|Fejl/ }).first();
    await toast.waitFor({ timeout: 210000 });
    const toastText = (await toast.innerText()).trim();
    let pdfPath = null;
    if (/PDF downloadet/.test(toastText)) {
      const download = await downloadPromise;
      if (!download) throw new Error("Missing PDF");
      pdfPath = join(outDir, `${place.name}.pdf`);
      await download.saveAs(pdfPath);
    }
    console.log(JSON.stringify({ place: place.name, toast: toastText, pdf: pdfPath, hosts, failed: [...new Set(failed)], csp: cspViolations }));
    if (!pdfPath || cspViolations.length) process.exitCode = 1;
    await context.close();
  }
} finally {
  await browser?.close();
  server.kill();
}
