import { afterEach, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { useMapStore } from "@/stores/mapStore";
import { OVERLAY_LABELS } from "@/lib/map/sources";
import { MapControls } from "../MapControls";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no matchMedia (useIsMobile): a desktop browser.
window.matchMedia ??= ((query: string) =>
  ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList);

afterEach(() => useMapStore.setState(useMapStore.getInitialState()));

vi.mock("@/lib/map/okort", async (orig) => ({
  ...await orig<typeof import("@/lib/map/okort")>(),
  pilotCoverage: async () => ({
    minLon: 9.5, maxLon: 9.9, minLat: 56.1, maxLat: 56.85, cells: new Set(["551,6295"]),
  }),
}));

it("lists the orienteering map everywhere in Denmark, disabled with a hint outside its coverage", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const { setViewState, viewState } = useMapStore.getState();
  const okort = () => [...container.querySelectorAll<HTMLInputElement>('input[name="baseLayer"]')]
    .find((i) => i.closest("label")?.textContent === "Orienteringskort (beta)")!;
  try {
    setViewState({ ...viewState, longitude: 12.57, latitude: 55.68 }); // Copenhagen
    act(() => root.render(<MapControls />));
    await act(async () => container.querySelector<HTMLButtonElement>("button[aria-expanded]")!.click());
    expect(okort().getAttribute("aria-disabled")).toBe("true");
    const hint = document.getElementById(okort().getAttribute("aria-describedby")!)!;
    expect(hint.textContent).toBe("Ikke her endnu. Zoom ud for at se dækningen.");
    act(() => okort().click());
    expect(useMapStore.getState().baseLayer).not.toBe("okort");
    expect(okort().checked).toBe(false);

    act(() => setViewState({ ...viewState, longitude: 9.85, latitude: 56.8 })); // inside the pilot
    expect(okort().hasAttribute("aria-disabled")).toBe(false);
    act(() => okort().click());
    expect(useMapStore.getState().baseLayer).toBe("okort");

    act(() => setViewState({ ...viewState, longitude: 12.57, latitude: 55.68 }));
    expect(okort().checked).toBe(true); // still chosen and labelled
    expect(okort().getAttribute("aria-disabled")).toBe("true");
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});

it("lists the søkort instead of the depth layers it replaces, with its style under it", () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    act(() => root.render(<MapControls />));
    act(() => container.querySelector<HTMLButtonElement>("button[aria-expanded]")!.click());
    const text = () => container.textContent ?? "";
    expect(text()).toContain(OVERLAY_LABELS.soekort);
    for (const id of ["dybdemodel", "havdybder", "soedybder"] as const) expect(text()).not.toContain(OVERLAY_LABELS[id]);
    expect(text()).not.toContain("Søkortets stil");

    act(() => useMapStore.getState().setOverlayEnabled("soekort", true));
    expect(text()).toContain("Søkortets stil");
    const lavvande = container.querySelector<HTMLInputElement>('input[type="radio"][value="lavvande"]')!;
    act(() => lavvande.click());
    expect(useMapStore.getState().soekortVariant).toBe("lavvande");
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});
