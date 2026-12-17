import { describe, it, expect } from "vitest";
import { BASE_LAYERS, baseLayerLabel, baseLayerOptions, isBaseLayerSelected, NORDIC_TOPO_OPTION } from "../baseLayers";

describe("base layer options per region", () => {
  it("offers every base map in Denmark, as before", () => {
    expect(baseLayerOptions("dk")).toBe(BASE_LAYERS);
  });

  it("offers one topo map instead of the Danish maps outside Denmark", () => {
    const options = baseLayerOptions("nordic");
    expect(options.map((o) => o.value)).toEqual(["dtk25", "osm", "none"]);
    expect(options[0]).toBe(NORDIC_TOPO_OPTION);
    expect(options.some((o) => o.hasStyles)).toBe(false); // no Skærmkort style picker
  });

  it("counts any Danish map as the topo map outside Denmark", () => {
    for (const chosen of ["ortofoto", "skaermkort", "historisk_lave", "dtk25"] as const) {
      expect(isBaseLayerSelected(NORDIC_TOPO_OPTION, chosen, "nordic")).toBe(true);
      expect(baseLayerLabel(chosen, "nordic")).toBe(NORDIC_TOPO_OPTION.label);
    }
    const osm = baseLayerOptions("nordic").find((o) => o.value === "osm")!;
    expect(isBaseLayerSelected(osm, "osm", "nordic")).toBe(true);
    expect(isBaseLayerSelected(NORDIC_TOPO_OPTION, "osm", "nordic")).toBe(false);
    expect(baseLayerLabel("osm", "nordic")).toBe("OpenStreetMap");
    expect(baseLayerLabel("ortofoto", "dk")).toBe("Ortofoto (luftfoto)");
  });
});

it("offers the pilot only with coverage in Denmark", () => {
  expect(baseLayerOptions("dk", undefined, true).map(o => o.value)).toContain("okort");
  expect(baseLayerOptions("dk", undefined, false).map(o => o.value)).not.toContain("okort");
  expect(baseLayerOptions("nordic", undefined, true).map(o => o.value)).not.toContain("okort");
});
