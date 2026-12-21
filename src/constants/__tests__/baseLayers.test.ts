import { describe, it, expect } from "vitest";
import { BASE_LAYERS, baseLayerLabel, baseLayerOptions, isBaseLayerSelected, NORDIC_TOPO_OPTION, type OkortStatus } from "../baseLayers";

describe("base layer options per region", () => {
  it("offers every base map in Denmark, with the orienteering map after the topo map", () => {
    const values = baseLayerOptions("dk", undefined, "available").map((o) => o.value);
    expect(values.filter((v) => v !== "okort")).toEqual(BASE_LAYERS.map((o) => o.value));
    expect(values.indexOf("okort")).toBe(2);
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

describe("the orienteering map in the pickers", () => {
  const okort = (status?: OkortStatus) => baseLayerOptions("dk", undefined, status).find((o) => o.value === "okort");

  it("is always listed in Denmark and only selectable inside its coverage", () => {
    expect(okort("available")).toMatchObject({ value: "okort", label: "Orienteringskort (beta)" });
    expect(okort("available")?.disabled).toBeFalsy();
    expect(okort("available")?.hint).toBeUndefined();
    expect(okort("outside")).toMatchObject({ disabled: true, hint: "Ikke her endnu. Zoom ud for at se dækningen." });
  });

  it("is listed but disabled while the coverage loads or failed to load", () => {
    expect(okort()).toMatchObject({ disabled: true, hint: "Henter dækning…" });
    expect(okort("loading")).toMatchObject({ disabled: true, hint: "Henter dækning…" });
    expect(okort("failed")).toMatchObject({ disabled: true, hint: "Dækningen kunne ikke hentes. Prøv igen senere." });
  });

  it("is not offered outside Denmark", () => {
    for (const status of ["available", "outside", "loading", "failed"] as const)
      expect(baseLayerOptions("nordic", undefined, status).map((o) => o.value)).not.toContain("okort");
  });

  it("keeps the selection and label while out of coverage", () => {
    expect(isBaseLayerSelected(okort("outside")!, "okort", "dk")).toBe(true);
    expect(baseLayerLabel("okort", "dk")).toBe("Orienteringskort (beta)");
  });
});
