import { randomUUID } from "node:crypto";
import { link, open, readFile, rm, writeFile } from "node:fs/promises";
import sharp from "sharp";

export async function publishManifest(path, contents) {
  const tmp = path + "." + randomUUID() + ".part";
  try {
    await writeFile(tmp, contents, { flag: "wx" });
    // Linking a complete file fails atomically if another plan already owns the block.
    await link(tmp, path);
  } finally {
    await rm(tmp, { force: true });
  }
}

export async function validLaz(path, bytes) {
  let handle;
  try {
    handle = await open(path);
    const { buffer } = await handle.read(Buffer.alloc(4));
    return buffer.toString() === "LASF" && (await handle.stat()).size === bytes;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  } finally {
    await handle?.close();
  }
}

export function world(x, y) {
  const pixel = 1000 / 2400;
  return [pixel, 0, 0, -pixel, x + pixel / 2, y + 1000 - pixel / 2].join("\n") + "\n";
}

export async function validSheet(dir, [e, n]) {
  try {
    if (await readFile(dir + "/map.pgw", "utf8") !== world(e * 1000, n * 1000)) return false;
    const image = sharp(dir + "/map.png", { limitInputPixels: 2400 ** 2, failOn: "warning" });
    const m = await image.metadata();
    if (m.format !== "png" || m.width !== 2400 || m.height !== 2400 || m.space !== "srgb") return false;
    await image.raw().toBuffer();
    return true;
  } catch {
    return false;
  }
}
