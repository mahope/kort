import { expect, it, vi } from "vitest";
import { baseLayerLabel, baseLayerOptions, isBaseLayerSelected } from "@/constants/baseLayers";
import { useMapCountry, useMapRegion } from "../useMapRegion";

const viewState = { longitude: 24.94, latitude: 60.17 };
vi.mock("@/stores/mapStore", () => ({
  useMapStore: (select: (state: { viewState: typeof viewState }) => unknown) => select({ viewState }),
}));

it("keeps the picker and print summary in sync when panning away with MapAnt selected", () => {
  function useSelection() {
    const country = useMapCountry();
    const region = useMapRegion();
    const options = baseLayerOptions(region, country);
    return {
      offered: options.some((item) => item.value === "mapant"),
      selected: options.filter((item) => isBaseLayerSelected(item, "mapant", region, country)).map((item) => item.value),
      label: baseLayerLabel("mapant", region, country),
    };
  }
  expect(useSelection()).toEqual({ offered: true, selected: ["mapant"], label: "Orienteringskort (MapAnt Finland)" });
  Object.assign(viewState, { longitude: 24, latitude: 59.7 });
  expect(useSelection()).toEqual({ offered: false, selected: ["dtk25"], label: "Topografisk kort" });
});
