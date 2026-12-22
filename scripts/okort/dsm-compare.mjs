// Comparison page for the surface-model pilot (README, "Vegetation from the surface model"):
// point cloud | surface model | DTM only, for the whole block and a few sheets, with agreement scores.
//
//   node dsm-compare.mjs <sheets dir> <reference dir> <out dir> [block id]
//
// <sheets dir> holds the surface-model render (<n>_<e>/map.png, 2400 px per km). <reference dir> holds
// the DTM pilot's images (oversigt-punktsky.webp, oversigt-dtm.webp, <n>_<e>-punktsky.webp and
// <n>_<e>-dtm.webp at 1200 px). The page links the reference images from ../okort-dtm-pilot/, so <out
// dir> can be published beside the DTM pilot and only carries the new images, scores and index.html.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { compare } from "./vegscore.mjs";

export const SHEETS = ["6294_551", "6295_553", "6296_550", "6292_556", "6298_558"];
const OVERVIEW = 2000;

/** Whole block (10 x 10 sheets, north up) as one image of `size` px; missing sheets stay white. */
async function overview(dir, [north, east], size) {
  const tile = size / 10, parts = [];
  for (let r = 0; r < 10; r++)
    for (let c = 0; c < 10; c++) {
      const path = dir + "/" + (north + 9 - r) + "_" + (east + c) + "/map.png";
      if (existsSync(path)) parts.push({ input: await sharp(path).resize(tile, tile).png().toBuffer(), left: c * tile, top: r * tile });
    }
  return sharp({ create: { width: size, height: size, channels: 3, background: "#fff" } }).composite(parts).png().toBuffer();
}

const pct = v => (100 * v).toFixed(0) + " %";
function scoreLine(label, s) {
  const r = s.pixel.reference, c = s.pixel.candidate;
  return `<tr><td>${label}</td><td>${pct(s.pixel.score)}</td><td>${pct(s.cell.score)}</td>` +
    `<td>${pct(r.white)} / ${pct(r.yellow)} / ${pct(r.green)}</td><td>${pct(c.white)} / ${pct(c.yellow)} / ${pct(c.green)}</td></tr>`;
}

export async function build(sheets, ref, out, blockId = "6290_550") {
  const [north, east] = blockId.split("_").map(Number);
  await mkdir(out, { recursive: true });
  const rows = [], scores = {};
  const one = async (name, image, label) => {
    await sharp(image).webp({ quality: 88 }).toFile(out + "/" + name + "-dsm.webp");
    const dsm = await compare(ref + "/" + name + "-punktsky.webp", out + "/" + name + "-dsm.webp");
    const dtm = await compare(ref + "/" + name + "-punktsky.webp", ref + "/" + name + "-dtm.webp");
    scores[name] = { dsm, dtm };
    rows.push(scoreLine(label + ", overflademodel", dsm), scoreLine(label + ", kun DTM", dtm));
  };
  await one("oversigt", await overview(sheets, [north, east], OVERVIEW), "Hele blokken");
  for (const id of SHEETS) {
    const path = sheets + "/" + id + "/map.png";
    if (existsSync(path)) await one(id, await sharp(path).resize(1200, 1200).png().toBuffer(), id);
  }
  await writeFile(out + "/score.json", JSON.stringify(scores, null, 1));

  const trio = name => `<div class="tre">${[["punktsky", "Punktsky (rigtig vegetation)", "../okort-dtm-pilot/"], ["dsm", "Overflademodel (DSM − DTM)", ""], ["dtm", "Kun DTM (uden vegetation)", "../okort-dtm-pilot/"]]
    .map(([kind, text, base]) => `<figure><a href="${base}${name}-${kind}.webp"><img src="${base}${name}-${kind}.webp" alt="${text}" loading="lazy"></a><figcaption>${text}</figcaption></figure>`).join("")}</div>`;
  const html = `<!doctype html><html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>O-løbskort med vegetation fra overflademodellen, blok ${blockId}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:1800px;margin:2rem auto;padding:0 1rem;color:#1b1b1b}
.tre{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px}figure{margin:0}img{width:100%;height:auto;border:1px solid #ccc}
figcaption{font-size:14px;color:#555;padding:4px 0 16px}table{border-collapse:collapse;font-size:14px}td,th{border-bottom:1px solid #ddd;padding:4px 10px;text-align:left}
@media(max-width:800px){.tre{grid-template-columns:1fr}}</style></head><body>
<h1>O-løbskort med vegetation fra overflademodellen, blok ${blockId}</h1>
<p>Datafordeleren har lukket for punktskyen frem til ultimo januar 2027. Her er vegetationen beregnet af Danmarks Højdemodel, Overflade minus Terræn (0,4 m), som en syntetisk punktsky, Karttapullautin 2.16.1 renderer med de samme indstillinger som punktsky-kortet. Bygninger fra GeoDanmark er taget ud. Data: Klimadatastyrelsen, DHM og GeoDanmark (CC BY 4.0).</p>
<h2>Overensstemmelse med punktsky-kortet</h2>
<p>Andel af de pixels, der er hvide, gule eller grønne i begge kort, og som har samme farve. "Celle" er flertallet i felter på 10 × 10 m. Kurver, veje og vand tæller ikke med.</p>
<table><tr><th></th><th>Pixel</th><th>Celle</th><th>Punktsky hvid/gul/grøn</th><th>Denne hvid/gul/grøn</th></tr>${rows.join("")}</table>
<h2>Hele blokken (10 × 10 km)</h2>${trio("oversigt")}
${SHEETS.filter(id => scores[id]).map(id => `<h2>Kortblad ${id}</h2><p>1200 px for 1 km.</p>${trio(id)}`).join("\n")}
<p><small>Genereret ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC.</small></p></body></html>`;
  await writeFile(out + "/index.html", html);
  return scores;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [sheets, ref, out, blockId] = process.argv.slice(2);
  if (!sheets || !ref || !out) throw Error("Use: node dsm-compare.mjs <sheets dir> <reference dir> <out dir> [block id]");
  const scores = await build(sheets, ref, out, blockId);
  for (const [name, { dsm, dtm }] of Object.entries(scores))
    console.log(name, "dsm", dsm.pixel.score, dsm.cell.score, "dtm", dtm.pixel.score, dtm.cell.score);
}
