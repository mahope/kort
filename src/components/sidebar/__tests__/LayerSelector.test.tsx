import { afterEach, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { useMapStore } from "@/stores/mapStore";
import { useOkortOutlineRequested } from "@/lib/hooks/useOkort";
import { LayerSelector } from "../LayerSelector";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/lib/map/okort", async (orig) => ({
  ...await orig<typeof import("@/lib/map/okort")>(),
  pilotCoverage: async () => ({
    minLon: 9.5, maxLon: 9.9, minLat: 56.1, maxLat: 56.85, cells: new Set(["551,6295"]),
  }),
}));

function Probe() {
  return <output id="outline-probe">{String(useOkortOutlineRequested())}</output>;
}
const outlineRequested = () => document.getElementById("outline-probe")?.textContent === "true";

afterEach(() => useMapStore.setState(useMapStore.getInitialState()));

async function mount() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const { setViewState, viewState } = useMapStore.getState();
  setViewState({ ...viewState, longitude: 12.57, latitude: 55.68 }); // Copenhagen, outside coverage
  await act(async () => root.render(<><LayerSelector /><Probe /></>));
  const input = () => [...container.querySelectorAll<HTMLInputElement>('input[name="sidebar-baseLayer"]')]
    .find((i) => i.closest("label")?.textContent === "Orienteringskort (beta)");
  const row = () => input()!.closest("label")!.parentElement!;
  // React derives mouseenter/mouseleave from mouseover/mouseout.
  const enter = () => act(() => { row().dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body })); });
  const leave = () => act(() => { row().dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body })); });
  const done = () => { act(() => root.unmount()); container.remove(); };
  return { input, enter, leave, done, setViewState, viewState };
}

it("keeps the outline while the option has focus after the pointer leaves, and the other way round", async () => {
  const { input, enter, leave, done } = await mount();
  try {
    expect(outlineRequested()).toBe(false);
    // Click (pointer in, focus), then the pointer leaves: focus still asks for it.
    enter();
    act(() => input()!.focus());
    leave();
    expect(outlineRequested()).toBe(true);
    act(() => input()!.blur());
    expect(outlineRequested()).toBe(false);
    // Focus first, then hover in, then blur: the pointer still asks for it.
    act(() => input()!.focus());
    enter();
    act(() => input()!.blur());
    expect(outlineRequested()).toBe(true);
    leave();
    expect(outlineRequested()).toBe(false);
  } finally {
    done();
  }
});

it("drops the request when the option goes away while focused and hovered", async () => {
  const { input, enter, done, setViewState, viewState } = await mount();
  try {
    enter();
    act(() => input()!.focus());
    expect(outlineRequested()).toBe(true);
    // Oslo: the orienteering row is gone, with no blur or mouseleave on it.
    act(() => setViewState({ ...viewState, longitude: 10.75, latitude: 59.91 }));
    expect(input()).toBeUndefined();
    expect(outlineRequested()).toBe(false);
    // Back in Denmark, nothing is hovered or focused: no outline.
    act(() => setViewState({ ...viewState, longitude: 12.57, latitude: 55.68 }));
    expect(input()).toBeDefined();
    expect(outlineRequested()).toBe(false);
  } finally {
    done();
  }
});
