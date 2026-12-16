import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import type { SearchResult } from "@/types/map";

const countries: Record<string, string> = { GL: "Grønland", FO: "Færøerne", IS: "Island", FI: "Finland" };
let index: Promise<string[]> | undefined;

// Keep the rows packed. Only parse the handful of matches after binary search.
export async function nordicPlaces(query: string, limit = 3): Promise<SearchResult[]> {
  const key = query.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
    .replaceAll("þ", "th").replaceAll("ð", "d").replaceAll("ø", "o").replaceAll("æ", "ae");
  if (key.length < 3) return [];
  index ??= readFile("data/nordic.tsv.gz").then((gz) => gunzipSync(gz).toString("utf8").trimEnd().split("\n"))
    .catch((error) => { index = undefined; throw error; });
  const rows = await index;
  let lo = 0;
  let hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (rows[mid] < key) lo = mid + 1;
    else hi = mid;
  }
  const results: SearchResult[] = [];
  for (let i = lo; i < rows.length && rows[i].startsWith(key) && results.length < limit; i++) {
    const [, text, id, code, lng, lat] = rows[i].split("\t");
    results.push({ id: `geonames-${id}`, text, description: countries[code], coordinates: [+lng, +lat], type: "place" });
  }
  return results;
}
