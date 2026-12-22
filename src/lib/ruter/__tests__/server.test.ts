import { afterEach, describe, expect, it, vi } from "vitest";
import { get } from "../server";

const noWait = async () => {};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("get", () => {
  it("retries a network error and a 5xx before giving the file", async () => {
    const fetch = vi.fn()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(new Response("", { status: 502 }))
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const res = await get("https://example.test/manifest.json", noWait);
    expect(res?.status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("gives up after three failed attempts", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("", { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    await expect(get("https://example.test/manifest.json", noWait)).rejects.toThrow("503");
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("does not retry a missing file or a 4xx", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response("", { status: 404 }))
      .mockResolvedValueOnce(new Response("", { status: 403 }));
    vi.stubGlobal("fetch", fetch);
    expect(await get("https://example.test/a", noWait)).toBeNull();
    await expect(get("https://example.test/b", noWait)).rejects.toThrow("403");
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
