// PDFs are rendered at print resolution from DTK25's print tiles, which the
// offline area cache (screen tiles at zoom 12-16) does not hold. Offline PDF is
// deliberately unsupported; the message says so instead of failing on tiles.
export const OFFLINE_MESSAGE =
  "Du er offline: PDF kræver internet, også for gemte områder. Gemte områder virker kun i kortvisningen";

export function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}
