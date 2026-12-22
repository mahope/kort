// @vitest-environment node
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { expect, test } from "vitest";
import { tileDir, tileKey, validTiff } from "./dtm.mjs";
import { inNightWindow, mayStart } from "./fetch.mjs";

test("read the sheet key from 1 km Terræn file names only", () => {
  expect(tileKey("DTM_1km_6294_550.tif")).toBe("6294_550");
  expect(tileKey("dtm_1km_6040_684.TIF")).toBe("6040_684");
  expect(tileKey("DTM_10km_629_55.tif")).toBeNull();
  expect(tileKey("DTM_1km_6294_550.zip")).toBeNull();
});

test("the surface model downloads beside the terrain model, not over it", () => {
  expect(tileDir("Terraen")).toBe("dtm");
  expect(tileDir("Overflade")).toBe("dsm");
  expect(tileKey("DSM_1km_6294_550.tif")).toBe("6294_550");
});

test("night window is 22-05 in Copenhagen across winter and summer time", () => {
  expect(inNightWindow(new Date("2026-12-20T20:59:00Z"))).toBe(false); // 21:59 CET
  expect(inNightWindow(new Date("2026-12-20T21:00:00Z"))).toBe(true); // 22:00 CET
  expect(inNightWindow(new Date("2026-12-21T03:59:00Z"))).toBe(true); // 04:59 CET
  expect(inNightWindow(new Date("2026-12-21T04:00:00Z"))).toBe(false); // 05:00 CET
  expect(inNightWindow(new Date("2027-06-01T20:30:00Z"))).toBe(true); // 22:30 CEST
  expect(inNightWindow(new Date("2027-06-01T03:00:00Z"))).toBe(false); // 05:00 CEST
});

test("new requests stop at 04:45 so transfers finish before 05:00", () => {
  expect(mayStart(new Date("2026-12-20T20:59:00Z"))).toBe(false); // 21:59 CET
  expect(mayStart(new Date("2026-12-20T21:00:00Z"))).toBe(true); // 22:00 CET
  expect(mayStart(new Date("2026-12-21T03:44:00Z"))).toBe(true); // 04:44 CET
  expect(mayStart(new Date("2026-12-21T03:45:00Z"))).toBe(false); // 04:45 CET
  expect(inNightWindow(new Date("2026-12-21T03:45:00Z"))).toBe(true);
  expect(mayStart(new Date("2027-06-01T02:50:00Z"))).toBe(false); // 04:50 CEST
});

test("accept TIFF and BigTIFF signatures with the catalogue size", async () => {
  const dir = await mkdtemp(tmpdir() + "/dtm-");
  await writeFile(dir + "/a.tif", Buffer.from("49492a0000000000", "hex"));
  await writeFile(dir + "/b.tif", Buffer.from("<html>error</html>"));
  expect(await validTiff(dir + "/a.tif", 8)).toBe(true);
  expect(await validTiff(dir + "/a.tif", 9)).toBe(false);
  expect(await validTiff(dir + "/a.tif")).toBe(true);
  expect(await validTiff(dir + "/b.tif")).toBe(false);
  expect(await validTiff(dir + "/missing.tif")).toBe(false);
});
