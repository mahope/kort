import { describe, it, expect } from "vitest";
import { availableBaseLayer, SKAERMKORT_AVAILABLE } from "../styles";
import { getBaseMapStyle, glyphsUrl } from "../sources";
import { BASE_LAYERS, baseLayerLabel } from "@/constants/baseLayers";
import { deserializeState as parseState } from "@/lib/url/urlState";
import { useMapStore } from "@/stores/mapStore";

describe("setBaseLayer", () => {
  it("turns a saved Skærmkort bookmark into the topographic map", () => {
    useMapStore.getState().setBaseLayer("skaermkort");
    expect(useMapStore.getState().baseLayer).toBe("dtk25");
    useMapStore.getState().setBaseLayer("ortofoto");
    expect(useMapStore.getState().baseLayer).toBe("ortofoto");
  });
});

// cdn.dataforsyningen.dk stopped resolving in December 2026; Skærmkort
// returns on Datafordeleren in Q1 2027. Flip SKAERMKORT_AVAILABLE then.
describe("while Skærmkort is down", () => {
  it("is switched off", () => {
    expect(SKAERMKORT_AVAILABLE).toBe(false);
  });

  it("is not offered in the base map pickers", () => {
    expect(BASE_LAYERS.map((l) => l.value)).not.toContain("skaermkort");
    expect(BASE_LAYERS.map((l) => l.value)).toContain("dtk25");
  });

  it("still has a label for old state", () => {
    expect(baseLayerLabel("skaermkort", "dk")).toBe("Skærmkort");
  });

  it("opens old Skærmkort links on the topographic map", () => {
    expect(availableBaseLayer("skaermkort")).toBe("dtk25");
    expect(parseState("?l=sk").baseLayer).toBe("dtk25");
    expect(parseState("?l=skaermkort").baseLayer).toBe("dtk25");
    expect(parseState("?l=of").baseLayer).toBe("ortofoto");
  });

  it("never points the map at the dead CDN", () => {
    const style = getBaseMapStyle("skaermkort", "klassisk");
    expect(typeof style).toBe("object");
    expect(JSON.stringify(style)).not.toContain("cdn.dataforsyningen.dk");
  });
});

describe("glyphsUrl", () => {
  it("points at the app's own glyphs", () => {
    expect(glyphsUrl()).toMatch(/\/glyphs\/\{fontstack\}\/\{range\}\.pbf$/);
    expect(glyphsUrl()).not.toContain("dataforsyningen");
  });
});
