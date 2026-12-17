// Compare two directories of georeferenced 2x2 outputs, starting at the SW corner.
import sharp from "sharp";
const [before, after, west, south, dest] = process.argv.slice(2);
const width = 2400;
for (const [label, root] of [["before", before], ["after", after]]) {
  const sheets = [];
  for (let i = 0; i < 4; i++) {
    const id = (Number(south) + (i >> 1)) + "_" + (Number(west) + i % 2);
    sheets.push(await sharp(root + "/sheets/" + id + "/map.png").removeAlpha().raw().toBuffer());
  }
  const scores = [];
  for (const [a, b, vertical] of [[0, 1, true], [2, 3, true], [2, 0, false], [3, 1, false]]) {
    let sum = 0;
    for (let i = 0; i < width; i++) {
      const first = vertical ? i * width : i;
      const last = first + (width - 1) * (vertical ? 1 : width);
      for (let c = 0; c < 3; c++) sum += Math.abs(sheets[a][last * 3 + c] - sheets[b][first * 3 + c]);
    }
    scores.push(sum / (3 * width));
  }
  console.log(label, scores, scores.reduce((a, b) => a + b) / 4);
  const raw = { width, height: width, channels: 3 };
  const strips = await Promise.all(sheets.slice(0, 2).map((pixels, i) =>
    sharp(pixels, { raw }).extract({ left: i ? 0 : width - 300, top: 800, width: 300, height: 800 }).png().toBuffer()));
  await sharp({ create: { width: 600, height: 800, channels: 3, background: "white" } })
    .composite(strips.map((input, i) => ({ input, left: i * 300, top: 0 })))
    .png().toFile(dest + "/seam-" + label + ".png");
}
