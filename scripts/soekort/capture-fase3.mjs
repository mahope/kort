// Build with NEXT_PUBLIC_SOEKORT_URL=https://tiles.mahoje.dk/soekort-v2.pmtiles.
// node scripts/capture-soekort.mjs --fase3
import { execFileSync, spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";

const work = join(homedir(), "dev/soekort-out");
const out = process.env.OUT || "docs/screenshots/soekort-fase3";
const { chromium } = await import(process.env.KORT_PLAYWRIGHT_MODULE || join(homedir(), "dev/shots/node_modules/playwright/index.mjs"));
const archive = await readFile(join(work, "soekort-v2.pmtiles"));
const key = (await readFile(join(homedir(), ".config/kort/datafordeler.key"), "utf8")).trim();
const sites = [
  ["svendborgsund", 55.0505, 10.615, 25000],
  ["lillebaelt", 55.52, 9.735, 50000],
  ["limfjorden", 56.98, 9.22, 50000],
  ["kattegat-anholt", 56.70, 11.65, 100000],
  ["furesoe", 55.798, 12.405, 25000],
  ["vejlesoe", 55.806, 12.46, 10000],
  ["mossoe", 56.8076, 9.8862, 5000],
];
await mkdir(out, { recursive: true });
await mkdir(join(work, "pdf"), { recursive: true });
const port = 12000 + Math.floor(Math.random() * 30000);
const origin = `http://127.0.0.1:${port}`;
const server = spawn("node_modules/.bin/next", ["start", "-p", String(port), "-H", "127.0.0.1"], {
  env: { ...process.env, DATAFORDELER_API_KEY: key }, stdio: "ignore",
});
let browser;
try {
  for (let i = 0; i < 80; i++) {
    if (server.exitCode !== null) throw new Error("Next failed to start");
    try { if ((await fetch(origin)).ok) break; } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  browser = await chromium.launch({ headless: true });
  for (const [site, lat, lng, scale] of sites) {
    if (process.env.ONLY && !process.env.ONLY.split(",").includes(site)) continue;
    for (const base of ["dtk", "n"]) {
      const name = `${site}-${base === "dtk" ? "topo" : "intet"}`;
      const zoom = Math.log2(Math.cos(lat * Math.PI / 180) * 40075016.686 * 96 / (512 * scale * 0.0254));
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block", colorScheme: "light" });
      let ranges = 0;
      // Serve exactly the local archive, including Range responses, without publishing it.
      await ctx.route("**/soekort-v2.pmtiles", async (route) => {
        const match = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range || "");
        const start = Number(match?.[1] || 0);
        const end = Math.min(Number(match?.[2] || archive.length - 1), archive.length - 1);
        if (match) ranges++;
        await route.fulfill({
          status: match ? 206 : 200,
          headers: {
            "access-control-allow-origin": "*", "access-control-expose-headers": "Content-Range, ETag",
            "content-type": "application/octet-stream", "accept-ranges": "bytes", etag: '"local-v2"',
            ...(match ? { "content-range": `bytes ${start}-${end}/${archive.length}` } : {}),
          },
          body: archive.subarray(start, end + 1),
        });
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.name));
      const failed = new Map();
      page.on("response", (r) => {
        const key = [r.request().method(), r.url(), r.request().headers().range].join(" ");
        if (r.status() >= 400) failed.set(key, `${r.status()} ${new URL(r.url()).pathname}`);
        else if (r.ok()) failed.delete(key);
      });
      const checkCapture = () => {
        const unresolved = [...errors, ...failed.values()];
        if (unresolved.length) throw new Error(`${name}: ${unresolved.slice(0, 3).join(", ")}`);
      };
      await page.goto(`${origin}/?c=${lat},${lng},${zoom.toFixed(2)}&l=${base}&s=${scale}&f=A4&o=p&d=300&ov=sk-100,sm-100`);
      await page.getByTestId("sea-badge").waitFor();
      await page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(2000);
      if (!ranges) throw new Error("No local archive ranges requested");
      const screen = await sharp(await page.screenshot()).webp({ quality: 90 }).toBuffer();
      checkCapture();
      const download = page.waitForEvent("download", { timeout: 120000 });
      await page.getByRole("button", { name: /Download PDF/ }).first().click();
      const pdf = await download;
      checkCapture();
      await pdf.saveAs(join(work, "pdf", name + ".pdf"));
      const png = execFileSync("docker", ["run", "--rm", "-v", `${work}/pdf:/pdf:ro`, "kort-ddm",
        "pdftoppm", "-singlefile", "-r", "300", "-png", `/pdf/${name}.pdf`], { maxBuffer: 45000000 });
      await writeFile(join(out, name + "-skaerm.webp"), screen);
      await writeFile(join(out, name + "-a4-300dpi.webp"), await sharp(png).webp({ quality: 90 }).toBuffer());
      console.log(name, ranges, "ranges");
      await ctx.close();
    }
  }
} finally {
  await browser?.close();
  server.kill();
}
