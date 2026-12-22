import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { featureFilter, validateStyleMin, type FilterSpecification } from "@maplibre/maplibre-gl-style-spec";
import type { LayerSpecification } from "maplibre-gl";
import { closedOn, isUdeKind, monthDay, seasonText, UDE_KIND_IDS, UDE_KINDS, UDE_RETRIEVED } from "../kinds";
import { UDE_KINDS as SCRIPT_KINDS, KIND_INFO_URL } from "../../../../scripts/ude/kinds.mjs";
import { udeClosedExpression, vectorOverlayLayers, vectorOverlaySource } from "@/lib/map/vectorOverlays";
import { isUdeOverlay, OVERLAY_LABELS, OVERLAY_SOURCES, overlayInMenu } from "@/lib/map/sources";
import { parseUdeIconId, udeHasIcon, udeIconId } from "@/lib/map/udeIcons";
import { deserializeState, serializeState } from "@/lib/url/urlState";
import { thirdPartyCredits } from "@/lib/pdf/generator";
import { useMapStore } from "@/stores/mapStore";
import { DATA_SOURCES } from "@/constants/dataSources";

const at = (iso: string) => new Date(iso);

describe("closed today", () => {
  it("is closed outside the season, open inside it, both ends included", () => {
    const season = "05-01/09-30";
    expect(closedOn(season, at("2026-04-30T12:00:00Z"))).toBe(true);
    expect(closedOn(season, at("2026-05-01T12:00:00Z"))).toBe(false);
    expect(closedOn(season, at("2026-09-30T12:00:00Z"))).toBe(false);
    expect(closedOn(season, at("2026-10-01T12:00:00Z"))).toBe(true);
  });

  it("handles a season over new year", () => {
    expect(closedOn("11-01/03-31", at("2026-12-21T12:00:00Z"))).toBe(false);
    expect(closedOn("11-01/03-31", at("2026-06-21T12:00:00Z"))).toBe(true);
  });

  it("is never closed without a season or with a malformed one", () => {
    expect(closedOn(undefined, at("2026-12-21T12:00:00Z"))).toBe(false);
    expect(closedOn("maj-sep", at("2026-12-21T12:00:00Z"))).toBe(false);
  });

  it("uses the Danish date: 23:30 UTC on 30 April is already 1 May in Copenhagen", () => {
    expect(monthDay(at("2026-04-30T23:30:00Z"))).toBe("05-01");
    expect(closedOn("05-01/09-30", at("2026-04-30T23:30:00Z"))).toBe(false);
  });

  it("the map expression agrees with closedOn for every day of a year", () => {
    const seasons = ["05-01/09-30", "04-01/10-31", "11-01/03-31", undefined];
    for (const season of seasons) {
      for (let d = 0; d < 366; d += 3) {
        const date = new Date(Date.UTC(2026, 0, 1 + d, 12));
        const closed = featureFilter(udeClosedExpression(monthDay(date)) as FilterSpecification, "filter");
        const feature = { type: 1, properties: season ? { season } : {}, geometry: [] };
        const value = closed.filter({ zoom: 12 }, feature as never);
        expect(value, `${season} on ${date.toISOString()}`).toBe(closedOn(season, date));
      }
    }
  });

  it("reads seasons in Danish", () => {
    expect(seasonText("05-01/09-30")).toBe("1. maj til 30. september");
  });
});

describe("kinds", () => {
  it("match the build script's kinds, labels, rules and links, which the phone app reads", () => {
    expect([...UDE_KIND_IDS].sort()).toEqual(SCRIPT_KINDS.map((k) => k.id).sort());
    for (const k of SCRIPT_KINDS) {
      const web = UDE_KINDS[k.id as keyof typeof UDE_KINDS];
      expect(web.label).toBe(k.label);
      expect(web.rule).toBe(k.rule);
      expect(web.infoUrl).toBe((KIND_INFO_URL as Record<string, string>)[k.id]);
      expect(web.areas).toBe(Boolean(k.keepAreas));
    }
  });

  it("are overlays with a label, a credit and our own snapshot URL", () => {
    for (const id of UDE_KIND_IDS) {
      expect(isUdeOverlay(id)).toBe(true);
      expect(OVERLAY_LABELS[id]).toBe(UDE_KINDS[id].label);
      expect(OVERLAY_SOURCES[id].vector).toBe(id);
      expect(OVERLAY_SOURCES[id].credit).toMatch(/OpenStreetMap/);
      expect(vectorOverlaySource(id).data).toMatch(new RegExp(`/data/ude/${id}\\.geojson$`));
    }
    expect(OVERLAY_SOURCES.shelter.credit).toMatch(/GeoDanmark \(GeoFA\).*CC BY 4\.0/);
    expect(isUdeKind("vrag")).toBe(false);
  });

  it("stay out of the flat overlay list (they have their own group)", () => {
    for (const id of UDE_KIND_IDS) expect(overlayInMenu(id, true, "dk")).toBe(false);
    expect(overlayInMenu("vrag", false, "dk")).toBe(true);
  });

  it("survive a shared link", () => {
    for (const id of UDE_KIND_IDS) {
      const qs = serializeState({ overlays: [{ id, opacity: 1 }] });
      expect(deserializeState(qs).overlays).toEqual([{ id, opacity: 1 }]);
    }
  });

  it("are on /kilder with the snapshot date", () => {
    for (const id of UDE_KIND_IDS) {
      const source = DATA_SOURCES.find((s) => s.layers?.includes(id));
      expect(source?.retrieved).toBe(UDE_RETRIEVED);
    }
  });
});

describe("map layers", () => {
  const SCREEN = 96 / 25.4;
  const PRINT = 300 / 25.4;
  const style = (layers: LayerSpecification[], sourceId: string) => ({
    version: 8 as const,
    glyphs: "https://example.org/{fontstack}/{range}.pbf",
    sources: { [sourceId]: { type: "geojson" as const, data: { type: "FeatureCollection" as const, features: [] } } },
    layers,
  });

  it("are valid MapLibre layers on screen and in print", () => {
    for (const id of UDE_KIND_IDS) {
      for (const pxPerMm of [SCREEN, PRINT]) {
        const layers = vectorOverlayLayers(id, `${id}-overlay`, 1, pxPerMm, at("2026-12-21T12:00:00Z"));
        expect(layers.length).toBeGreaterThan(0);
        expect(validateStyleMin(style(layers, `${id}-overlay`) as never)).toEqual([]);
      }
    }
  });

  it("draw facilities as our icons, with a closed variant, and areas as fill and outline", () => {
    const shelter = vectorOverlayLayers("shelter", "s", 1);
    expect(shelter.map((l) => l.id)).toEqual(["s-icon"]);
    expect(JSON.stringify(shelter[0].layout)).toContain("ude-");
    expect(parseUdeIconId(udeIconId("shelter", true))).toEqual({ kind: "shelter", closed: true });
    expect(parseUdeIconId("ude-vrag")).toBeNull();
    const state = vectorOverlayLayers("statsnatur", "n", 1).map((l) => l.type);
    expect(state).toEqual(["fill", "line", "symbol"]);
    expect(udeHasIcon("statsnatur")).toBe(false);
    const tents = vectorOverlayLayers("friteltning", "t", 1).map((l) => l.id);
    expect(tents).toEqual(["t-fill", "t-line", "t-icon"]);
  });

  it("start icons at the same paper scale in the PDF as on screen", () => {
    const screen = vectorOverlayLayers("shelter", "s", 1, SCREEN)[0];
    const print = vectorOverlayLayers("shelter", "s", 1, PRINT)[0];
    expect(print.minzoom! - screen.minzoom!).toBeCloseTo(Math.log2(300 / 96), 5);
  });
});

describe("PDF credit", () => {
  const initial = useMapStore.getState();
  afterEach(() => useMapStore.setState({ overlays: initial.overlays }));

  it("names GeoFA once for several kinds, and OpenStreetMap for Forsvarets areas", () => {
    useMapStore.setState({
      overlays: initial.overlays.map((o) => ({ ...o, enabled: ["shelter", "toilet", "militaer"].includes(o.id) })),
    });
    const { credits, notForNavigation } = thirdPartyCredits();
    expect(credits.filter((c) => c.includes("GeoFA"))).toHaveLength(1);
    expect(credits.some((c) => c.startsWith("Forsvarets områder: OpenStreetMap"))).toBe(true);
    expect(notForNavigation).toBe(false);
  });
});

describe("snapshot in public/data/ude", () => {
  const dir = join(process.cwd(), "public/data/ude");
  const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));

  it("has a manifest listing every kind with its file, and the GeoFA date the app shows", () => {
    expect(manifest.schema).toBe(1);
    expect(manifest.kinds.map((k: { id: string }) => k.id).sort()).toEqual([...UDE_KIND_IDS].sort());
    expect(manifest.sources.geofa.retrieved).toBe(UDE_RETRIEVED);
  });

  it("holds the small schema, with plenty of the main kinds and no contact details", () => {
    for (const kind of manifest.kinds as { id: string; file: string; count: number }[]) {
      const text = readFileSync(join(dir, kind.file), "utf8");
      const fc = JSON.parse(text);
      expect(fc.features).toHaveLength(kind.count);
      for (const f of fc.features) {
        expect(f.properties.kind).toBe(kind.id);
        expect(f.properties.id).toMatch(/^(geofa|osm):/);
        expect(f.properties.source).toMatch(/^(GeoFA|OpenStreetMap)/);
        expect(f.properties.source).not.toMatch(/, nan$/i);
        expect(["Point", "MultiPoint", "Polygon", "MultiPolygon"]).toContain(f.geometry.type);
      }
      const texts = fc.features.map((f: { properties: { description?: string; name?: string } }) => `${f.properties.name ?? ""} ${f.properties.description ?? ""}`).join("\n");
      expect(texts).not.toMatch(/[\w.-]+@[\w-]+\.[a-z]{2,}/i);
      expect(texts).not.toMatch(/\+45|(?<!\d)\d{8}(?!\d)/);
    }
    const count = (id: string) => manifest.kinds.find((k: { id: string }) => k.id === id).count;
    expect(count("shelter")).toBeGreaterThan(1500);
    expect(count("baalplads")).toBeGreaterThan(1000);
    expect(count("statsnatur")).toBeGreaterThan(400);
    expect(count("militaer")).toBeGreaterThan(20);
  });
});
