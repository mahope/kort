// Run against a local mahoje production build with BASE and PLAYWRIGHT_DIR.
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const { chromium } = createRequire(`${process.env.PLAYWRIGHT_DIR}/`)("playwright");
const browser = await chromium.launch({ chromiumSandbox: true, args: ["--enable-unsafe-swiftshader"] });
try {
  for (const [width, height] of [[667, 375], [390, 844], [1440, 900]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 768, serviceWorkers: "block" });
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.hostname !== "kort.mahoje.dk" || url.pathname.startsWith("/api/")) return route.abort();
      const response = await page.request.get(process.env.BASE + url.pathname + url.search);
      await route.fulfill({ response });
    });
    await page.addInitScript(() => {
      localStorage.setItem("offline-areas", JSON.stringify({
        state: { areas: [{ id: "sample", layerIds: [], tileCount: 10, bytes: 1024 }] }, version: 0,
      }));
    });
    await page.goto("https://kort.mahoje.dk/?l=dtk&ov=sk,sm#tur");
    const banner = page.locator('aside[aria-label="Ny adresse til kortet"]');
    await banner.getByText(/Offlinekort/).waitFor({ timeout: 5000 });
    const badge = page.getByTestId("sea-badge");
    await badge.waitFor({ timeout: 5000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500); // Let the bottom sheet finish its height transition.
    const a = await banner.boundingBox();
    const b = await badge.boundingBox();
    const sheet = await page.locator('aside[aria-label="Kortindstillinger"]').boundingBox();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}-${width}.png` });
    console.log(width, { banner: a, badge: b, sheet });
    for (const box of [a, b]) {
      assert(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height);
      assert(box.y + box.height <= sheet.y || box.x >= sheet.x + sheet.width, "Hidden by settings");
    }
    assert(a.y + a.height <= b.y || b.y + b.height <= a.y ||
      a.x + a.width <= b.x || b.x + b.width <= a.x, "Overlapping notices");
    assert.equal(await banner.locator("a").getAttribute("href"), page.url().replace("kort.mahoje.dk", "topokortet.dk"));
    assert.equal(new URL(page.url()).hash, "#tur");
    await page.close();
  }
} finally {
  await browser.close();
}
