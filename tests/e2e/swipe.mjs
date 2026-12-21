// Then/now swipe and "luftfoto under kortet" e2e, against a local `next start`.
//
//   npm run build
//   PLAYWRIGHT_DIR=/path/to/node_modules node tests/e2e/swipe.mjs [screenshot-dir]
//
// PLAYWRIGHT_DIR must contain the `playwright` package (not a repo dependency).
// TILE_ORIGIN (default https://kort.mahoje.dk) answers /api/tiles, so the
// check runs without a Datafordeler key of its own.
// SWIPE_SELFTEST=1 leaves the left map unclipped (the scissor never switches
// on): the clipping check must then fail, which shows it can catch that.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";

const PORT = Number(process.env.PORT || 3000 + Math.floor(Math.random() * 900) + 4000);
const BASE = `http://localhost:${PORT}`;
const TILE_ORIGIN = process.env.TILE_ORIGIN || "https://kort.mahoje.dk";
const SILKEBORG = "c=56.17000,9.55000,13.0";
const VESTERSKOV = "c=56.13500,9.53000,15.0";
// The PDF needs the whole A4 frame inside the orienteering map's coverage: Rold Skov at 1:10.000.
const ROLD_PDF = "c=56.80449,9.82769,15.0&s=10000";
const dir = process.env.PLAYWRIGHT_DIR;
const require = createRequire(dir ? `${dir}/` : import.meta.url);
const { chromium } = require("playwright");
const shots = process.argv[2];
const selftest = process.env.SWIPE_SELFTEST === "1";

const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
  if (!ok) failures.push(msg);
};

/** The map canvas as RGBA plus its size (preserveDrawingBuffer is on). */
const canvasPixels = (page) =>
  page.evaluate(() => {
    const src = document.querySelector(".maplibregl-canvas");
    const c = document.createElement("canvas");
    c.width = src.width;
    c.height = src.height;
    const ctx = c.getContext("2d");
    ctx.drawImage(src, 0, 0);
    return { w: c.width, h: c.height, data: Array.from(ctx.getImageData(0, 0, c.width, c.height).data) };
  });

/** Share of pixels in columns [x0, x1) that differ clearly between two canvases. */
const differingShare = (a, b, x0, x1) => {
  if (a.w !== b.w || a.h !== b.h) return 1;
  let n = 0, total = 0;
  for (let y = 0; y < a.h; y += 2) {
    for (let x = Math.round(x0); x < Math.round(x1); x += 2) {
      const i = (y * a.w + x) * 4;
      total++;
      if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 40) n++;
    }
  }
  return n / Math.max(1, total);
};

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { stdio: "ignore" });
let browser;
try {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(BASE)).ok) break;
    } catch {}
    await sleep(500);
  }
  browser = await chromium.launch();
  const newPage = async (mobile = false) => {
    const context = await browser.newContext(
      mobile
        ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" }
        : { viewport: { width: 1440, height: 900 }, serviceWorkers: "block" }
    );
    const page = await context.newPage();
    page.on("console", (m) => process.env.DEBUG && console.log("console:", m.text()));
    page.on("pageerror", (e) => console.log("pageerror:", e.message));
    await page.route("**/api/tiles/**", async (route) => {
      const u = new URL(route.request().url());
      const response = await route.fetch({ url: `${TILE_ORIGIN}${u.pathname}${u.search}` }).catch(() => null);
      return response ? route.fulfill({ response }) : route.abort();
    });
    if (selftest) {
      await page.addInitScript(() => {
        const enable = WebGL2RenderingContext.prototype.enable;
        WebGL2RenderingContext.prototype.enable = function (cap) {
          if (cap === this.SCISSOR_TEST) return;
          return enable.call(this, cap);
        };
      });
    }
    return page;
  };
  const open = async (page, query) => {
    await page.goto(`${BASE}/?${query}`);
    await page.locator(".maplibregl-canvas").waitFor();
    await page.waitForFunction(() => document.querySelector(".maplibregl-canvas")?.width > 0);
    await sleep(9000); // tiles through the proxy
  };

  // References: each map alone, same view.
  const page = await newPage();
  await open(page, `${SILKEBORG}&l=hh`);
  const oldOnly = await canvasPixels(page);
  await open(page, `${SILKEBORG}&l=dtk`);
  const nowOnly = await canvasPixels(page);
  check(differingShare(oldOnly, nowOnly, 0, oldOnly.w) > 0.3, "the two reference maps differ (tiles arrived)");

  // Swipe: left Høje Målebordsblade, right DTK25, divider in the middle.
  await open(page, `${SILKEBORG}&sw=hh,dtk,50`);
  const swiped = await canvasPixels(page);
  const mid = swiped.w / 2, margin = swiped.w * 0.04;
  const leftVsOld = differingShare(swiped, oldOnly, 0, mid - margin);
  const rightVsNow = differingShare(swiped, nowOnly, mid + margin, swiped.w);
  const rightVsOld = differingShare(swiped, oldOnly, mid + margin, swiped.w);
  check(leftVsOld < 0.1, `left of the divider shows the old map (${(leftVsOld * 100).toFixed(1)} % differ)`);
  check(rightVsNow < 0.1 && rightVsOld > 0.3, `right of the divider shows today's map, not the old one (${(rightVsNow * 100).toFixed(1)} % / ${(rightVsOld * 100).toFixed(1)} % differ)`);

  const slider = page.getByRole("slider", { name: "Skillelinje mellem kortene" });
  check((await slider.getAttribute("aria-valuenow")) === "50", "the divider starts where the link says");
  await slider.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowLeft");
  check((await slider.getAttribute("aria-valuenow")) === "40", "arrow keys move the divider 2 % a step");
  await page.keyboard.press("Shift+ArrowRight");
  check((await slider.getAttribute("aria-valuenow")) === "50", "Shift+arrow moves it 10 %");
  await sleep(800);
  check(new URL(page.url()).searchParams.get("sw") === "hh,dtk,50", `the URL follows (${new URL(page.url()).searchParams.get("sw")})`);

  // Drag with the mouse to 30 %.
  const box = await page.locator(".maplibregl-canvas").boundingBox();
  const handle = await slider.boundingBox();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, handle.y + handle.height / 2, { steps: 8 });
  await page.mouse.up();
  const dragged = Number(await slider.getAttribute("aria-valuenow"));
  check(Math.abs(dragged - 30) <= 1, `dragging moves the divider (${dragged})`);
  await sleep(300);
  const afterDrag = await canvasPixels(page);
  const x30 = afterDrag.w * 0.3;
  const between = differingShare(afterDrag, oldOnly, x30 + margin, mid - margin);
  check(between > 0.3, `the map between 30 % and 50 % is today's map after the drag (${(between * 100).toFixed(1)} % differ from the old one)`);

  // Back to 50 % for the screenshot, sidebar controls in view.
  await slider.focus();
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");
  await sleep(500);
  await page.getByText("Sammenlign to kort (før og nu)").first().scrollIntoViewIfNeeded();
  if (shots) await page.screenshot({ path: `${shots}/swipe-desktop.png` });

  // O-map at 60 % over the orthophoto, by the one-tap button.
  await open(page, `${VESTERSKOV}&l=of`);
  const combo = page.getByRole("button", { name: "O-kort over luftfoto" }).first();
  await combo.waitFor({ timeout: 20000 });
  await combo.click();
  await sleep(9000);
  const q = new URL(page.url()).searchParams;
  check(q.get("l") === "ok" && q.get("lu") === "60", `the button picks the o-map at 60 % over the photo (l=${q.get("l")}, lu=${q.get("lu")})`);
  check((await combo.getAttribute("aria-pressed")) === "true", "the button shows it is on");
  const comboPixels = await canvasPixels(page);
  await open(page, `${VESTERSKOV}&l=ok`);
  const okortOnly = await canvasPixels(page);
  await open(page, `${VESTERSKOV}&l=of`);
  const photoOnly = await canvasPixels(page);
  const vsOkort = differingShare(comboPixels, okortOnly, 0, comboPixels.w);
  const vsPhoto = differingShare(comboPixels, photoOnly, 0, comboPixels.w);
  check(vsOkort > 0.2 && vsPhoto > 0.2, `the blend is neither map alone (${(vsOkort * 100).toFixed(1)} % / ${(vsPhoto * 100).toFixed(1)} % differ)`);
  await open(page, `${VESTERSKOV}&l=ok&lu=60`);
  await page.getByText("Luftfoto under kortet").first().scrollIntoViewIfNeeded();
  if (shots) await page.screenshot({ path: `${shots}/okort-over-luftfoto-desktop.png` });

  // The PDF comes out (orthophoto under the o-map in the print renderer).
  await open(page, `${ROLD_PDF}&l=ok&lu=60`);
  const download = page.waitForEvent("download", { timeout: 180000 }).catch(() => null);
  const failed = page.getByText(/Fejl ved PDF-generering/).first().waitFor({ timeout: 180000 }).then(() => "error", () => null);
  await page.getByRole("button", { name: /Download PDF/ }).first().click();
  const pdf = await Promise.race([download, failed]);
  if (pdf === "error") console.log("toast:", await page.getByText(/Fejl ved PDF-generering/).first().textContent());
  const pdfPath = pdf && pdf !== "error" && (await pdf.path());
  const pdfBytes = pdfPath ? (await import("node:fs")).statSync(pdfPath).size : 0;
  check(pdfBytes > 100_000, `the PDF with the o-map over the photo downloads (${pdfBytes} bytes)`);
  if (shots && pdfPath) await pdf.saveAs(`${shots}/okort-over-luftfoto.pdf`);

  // Mobile: both views, with the layer panel open for the o-map.
  const phone = await newPage(true);
  await open(phone, `${SILKEBORG}&sw=hh,dtk,50`);
  check(await phone.getByRole("slider", { name: "Skillelinje mellem kortene" }).isVisible(), "the divider handle shows on a phone");
  if (shots) await phone.screenshot({ path: `${shots}/swipe-mobil.png` });
  await open(phone, `${VESTERSKOV}&l=ok&lu=60`);
  if (shots) await phone.screenshot({ path: `${shots}/okort-over-luftfoto-mobil.png` });
  await phone.getByRole("button", { name: "Kortlag" }).click();
  const panelScroll = await phone.evaluate(() => {
    const panel = document.querySelector('button[aria-expanded="true"][title="Kortlag"] + div');
    if (!panel) return null;
    panel.querySelector("button[aria-pressed]")?.scrollIntoView({ block: "start" });
    return panel.scrollTop;
  });
  check(panelScroll !== null && panelScroll > 0, `the layer panel scrolls to the new controls (${panelScroll})`);
  await sleep(1500);
  if (shots) await phone.screenshot({ path: `${shots}/kortlag-panel-mobil.png` });
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) {
  console.error(`${failures.length} failed`);
  process.exit(1);
}
