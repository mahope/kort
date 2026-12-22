import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { UdePlaceDetails, udePlacesAt, type UdePlace } from "../UdePopup";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
});

function render(place: UdePlace, today: Date) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  root = createRoot(el);
  act(() => root!.render(<UdePlaceDetails place={place} today={today} />));
  return el;
}

const SHELTER: UdePlace = {
  kind: "shelter",
  name: "Shelter ved Mossø",
  description: "To shelters og bålplads.",
  source: "GeoFA, Naturstyrelsen",
  url: "https://naturstyrelsen.dk/shelter",
  updatedAt: "2026-01-07",
  season: "04-01/10-31",
  lng: 9.85,
  lat: 56.8,
};

describe("UdePlaceDetails", () => {
  it("marks a facility closed today out of season, with its season", () => {
    const el = render(SHELTER, new Date("2026-12-21T12:00:00Z"));
    expect(el.textContent).toContain("Shelter ved Mossø");
    expect(el.textContent).toContain("Lukket i dag. Åbent i sæsonen 1. april til 31. oktober.");
    expect(el.textContent).toContain("Kilde: GeoFA, Naturstyrelsen (CC BY 4.0), opdateret 7.1.2026");
    expect(el.querySelector("a")?.getAttribute("href")).toBe("https://naturstyrelsen.dk/shelter");
  });

  it("says nothing about closing in season", () => {
    const el = render(SHELTER, new Date("2026-06-21T12:00:00Z"));
    expect(el.textContent).not.toContain("Lukket");
    expect(el.textContent).toContain("Åbent i sæsonen");
  });

  it("gives the access rule for state land, and links Forsvaret's pages for military areas", () => {
    const state = render({ kind: "statsnatur", name: "Rold Skov", source: "GeoFA, Naturstyrelsen", lng: 9.8, lat: 56.8 }, new Date());
    expect(state.textContent).toContain("du må gå overalt, også uden for stierne");
    expect(state.textContent).toContain("Private skove: kun på veje og stier");
    act(() => root?.unmount());
    const mil = render(
      { kind: "militaer", name: "Oksbøl Skydeterræn", source: "OpenStreetMap", url: "https://www.openstreetmap.org/way/1", lng: 8.2, lat: 55.6 },
      new Date()
    );
    const links = [...mil.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(links).toContain("https://www.forsvaret.dk/da/oevelsesaktiviteter/");
    expect(links).toContain("https://www.forsvaret.dk/da/arealer/");
    expect(links).toContain("https://www.openstreetmap.org/way/1");
    expect(mil.textContent).toContain("(ODbL)");
  });
});

describe("udePlacesAt", () => {
  it("puts facilities before the area they are in and ignores other layers' features", () => {
    const places = udePlacesAt(
      [
        { layer: { id: "statsnatur-overlay-fill" }, properties: { kind: "statsnatur", name: "Rold Skov" } },
        { layer: { id: "shelter-overlay-icon" }, properties: { kind: "shelter", name: "Shelter" } },
        { layer: { id: "vrag-overlay-point" }, properties: { kind: "vrag" } },
      ],
      9.8,
      56.8
    );
    expect(places.map((p) => p.kind)).toEqual(["shelter", "statsnatur"]);
  });
});
