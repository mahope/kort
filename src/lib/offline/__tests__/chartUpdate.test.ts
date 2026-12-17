import { afterEach, describe, expect, it, vi } from "vitest";
import { useOfflineStore } from "@/stores/offlineStore";
import { removeOfflineArea, saveOfflineArea, updateSavedCharts, urlsOnlyIn } from "../areas";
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

  const success = {
    total: 1, done: 1, failed: 0, bytes: 90, storedUrls: [SOEKORT_URL],
    failedUrls: [], rateLimited: false, cancelled: false,
  };

  it("preserves another tab's new area when upgrading from a stale list", async () => {
    useOfflineStore.setState({ areas: [area] });
    vi.resetModules();
    const { useOfflineStore: other } = await import("@/stores/offlineStore");
    const base = { ...mixed, id: "new", layerIds: ["dtk25"], soekortUrl: undefined };
    other.getState().addArea(base);
    expect(useOfflineStore.getState().areas).toEqual([area]);
    vi.stubGlobal("caches", { open: async () => ({ match: async () => new Response(new Uint8Array(42)) }) });
    vi.mocked(downloadTiles).mockResolvedValue(success);
    await updateSavedCharts();
    await other.persist.rehydrate();
    expect(other.getState().areas).toEqual([
      expect.objectContaining({ id: "lake", soekortUrl: SOEKORT_URL }), base,
    ]);
  });

  it("locks saves, upgrades and stale deletions together and keeps shared files", async () => {
    const request = vi.fn(async (_key: string, run: () => Promise<unknown>) => run());
    vi.stubGlobal("navigator", { locks: { request } });
    useOfflineStore.setState({ areas: [area] });
    vi.resetModules();
    const other = await import("../areas");
    const { useOfflineStore: otherStore } = await import("@/stores/offlineStore");
    vi.stubGlobal("caches", { open: async () => ({ match: async () => new Response(new Uint8Array(42)), keys: async () => [] }) });
    vi.mocked(downloadTiles).mockResolvedValue(success);
    await updateSavedCharts();
    await other.saveOfflineArea({ bounds: area.bounds, layerIds: ["soekort"] }, async () => success);
    expect(otherStore.getState().areas[0].soekortUrl).toBe(SOEKORT_URL);
    await removeOfflineArea(area.id);
    await otherStore.persist.rehydrate();
    expect(otherStore.getState().areas).toEqual([
      expect.objectContaining({ soekortUrl: SOEKORT_URL, soekortStored: true }),
    ]);
    expect(deleteTiles).toHaveBeenLastCalledWith([], undefined);
    // Deleting also takes the key-migration lock, always inside the area lock.
    const keys = request.mock.calls.map(([key]) => key);
    expect(keys.filter((k) => k === "offline-download")).toHaveLength(3);
    expect(keys.slice(-2)).toEqual(["offline-download", "offline-area-keys"]);
  });

  it("records a chart failure separately from the saved base tiles", async () => {
    await saveOfflineArea({ bounds: mixed.bounds, layerIds: mixed.layerIds }, async () => ({
      ...success, total: 2, failed: 1, storedUrls: ["https://example.org/base"], failedUrls: [SOEKORT_URL],
    }));
    expect(useOfflineStore.getState().areas[0]).toMatchObject({
      soekortStored: false, failedCount: 1, tileCount: 1,
    });
  });

  it("never deletes a shared archive when only access parameters differ", async () => {
    const signed = { ...area, soekortUrl: SOEKORT_URL + "?token=old&apikey=test" };
    useOfflineStore.setState({ areas: [signed] });
    vi.stubGlobal("caches", { open: async () => ({ match: async () => new Response("") }) });
    vi.mocked(downloadTiles).mockResolvedValue(success);
    await updateSavedCharts();
    expect(deleteTiles).not.toHaveBeenCalled();
    expect(localStorage.getItem("offline-areas")).not.toContain("token=old");
    expect(urlsOnlyIn(signed, [{ ...area, soekortUrl: SOEKORT_URL }])).toEqual([]);
  });

  it("repairs only the missing chart even when another area cached the old file", async () => {
    const partial = { ...mixed, tileCount: 1, failedCount: 2, bytes: 100, soekortStored: false };
    useOfflineStore.setState({ areas: [area, partial] });
    vi.stubGlobal("caches", { open: async () => ({ match: async () => new Response(new Uint8Array(42)) }) });
    vi.mocked(downloadTiles).mockResolvedValue(success);
    await updateSavedCharts();
    expect(useOfflineStore.getState().areas[1]).toMatchObject({
      tileCount: 2, failedCount: 1, bytes: 190, soekortStored: true,
    });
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
      { ...area, soekortUrl: SOEKORT_URL, soekortStored: true, bytes: 90 },
      { ...mixed, soekortUrl: SOEKORT_URL, soekortStored: true, bytes: 190 },
    ]);
    expect(deleteTiles).toHaveBeenCalledWith([old]);
  });
});
