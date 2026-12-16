import { afterEach, describe, expect, it, vi } from "vitest";
import { useOfflineStore } from "@/stores/offlineStore";
import { updateSavedCharts } from "../areas";
import { deleteTiles, downloadTiles } from "../download";
import { SOEKORT_URL } from "@/lib/map/soekortStyle";

vi.mock("../download", () => ({ downloadTiles: vi.fn(), deleteTiles: vi.fn() }));

const old = "https://tiles.mahoje.dk/soekort-old.pmtiles";
const area = {
  id: "lake", createdAt: 0, tileCount: 1, bytes: 42, soekortUrl: old,
  bounds: { west: 10, east: 11, south: 55, north: 56 }, layerIds: ["soekort"],
};
const mixed = { ...area, id: "coast", layerIds: ["dtk25", "soekort"], bytes: 142, tileCount: 2 };

describe("shared chart upgrade", () => {
  afterEach(() => {
    useOfflineStore.setState({ areas: [] });
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it.each([false, true])("changes both areas only after storage succeeds (%s)", async (success) => {
    useOfflineStore.setState({ areas: [area, mixed] });
    vi.stubGlobal("caches", { open: async () => ({ match: async () => new Response(new Uint8Array(42)) }) });
    vi.mocked(downloadTiles).mockResolvedValue({
      total: 1, done: Number(success), failed: Number(!success), bytes: success ? 90 : 0,
      storedUrls: success ? [SOEKORT_URL] : [], failedUrls: success ? [] : [SOEKORT_URL],
      rateLimited: false, cancelled: false,
    });
    if (!success) {
      await expect(updateSavedCharts()).rejects.toThrow();
      expect(useOfflineStore.getState().areas).toEqual([area, mixed]);
      expect(deleteTiles).not.toHaveBeenCalled();
      return;
    }
    await updateSavedCharts();
    expect(downloadTiles).toHaveBeenCalledExactlyOnceWith([SOEKORT_URL], expect.anything(), expect.anything());
    expect(useOfflineStore.getState().areas).toEqual([
      { ...area, soekortUrl: SOEKORT_URL, bytes: 90 },
      { ...mixed, soekortUrl: SOEKORT_URL, bytes: 190 },
    ]);
    expect(deleteTiles).toHaveBeenCalledWith([old]);
  });
});
