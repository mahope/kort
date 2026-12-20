import { expect, it } from "vitest";
import { deserializeState } from "@/lib/url/urlState";
import { guides } from "./guides";

it.each(guides)("opens a valid map for $slug", ({ maps }) => {
  for (const [, query] of maps) {
    const state = deserializeState("?" + query);
    expect(state.lat).toBeGreaterThan(54);
    expect(state.lng).toBeGreaterThan(8);
    expect(state.zoom).toBeGreaterThan(10);
    expect(state.baseLayer).toBeDefined();
    const params = new URLSearchParams(query);
    if (params.has("ov")) expect(state.overlays).toHaveLength(params.get("ov")!.split(",").length);
    if (params.has("s")) expect(state.scale).toBe(Number(params.get("s")));
  }
});
