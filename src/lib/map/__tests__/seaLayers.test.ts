import { describe, it, expect, vi, afterEach } from "vitest";
import { DDM_TERMS_PAGE_URL, DDM_TERMS_URL, NAVIGATION_WARNING, OVERLAY_LABELS, OVERLAY_SOURCES, REPLACED_BY_SOEKORT, SEA_OVERLAYS, kdsPrintCredit, layerMinzoom, sourceZoomLimit } from "../sources";
import { offlineLayerIds } from "@/lib/offline/tiles";
import { upstreamTileUrl } from "@/lib/tiles/upstream";
import { deserializeState, serializeState } from "@/lib/url/urlState";
import { thirdPartyCredits, drawThirdPartyCredits } from "@/lib/pdf/generator";
import { calculatePdfLayout } from "@/lib/pdf/layout";
import { jsPDF } from "jspdf";
import { useMapStore } from "@/stores/mapStore";
import type { OverlayId } from "@/types/map";

const all = Object.keys(OVERLAY_SOURCES) as OverlayId[];

describe("overlay layers", () => {
  it("every overlay has a label and a URL code that round-trips", () => {
    // The replaced depth layers open soekort instead (urlState.test.ts).
    for (const id of all.filter((i) => !REPLACED_BY_SOEKORT.includes(i))) {
      expect(OVERLAY_LABELS[id]).toBeTruthy();
      const qs = serializeState({ overlays: [{ id, opacity: 0.6 }] });
      expect(deserializeState(qs).overlays).toEqual([{ id, opacity: 0.6 }]);
    }
  });

  it("credits Danmarks Dybdemodel as its terms require", () => {
    const src = OVERLAY_SOURCES.dybdemodel;
    expect(src.tiles[0]).toContain("/wms/ddm?");
    // The plain blue depths: the _relief variant has the grey hillshade baked in.
    expect(src.tiles[0]).toContain("LAYERS=ddm_50m_dybde&");
    // Credit text, "WMS-tjeneste", not for navigation, and a link to the terms.
    expect(src.credit).toContain("Indeholder data fra Geodatastyrelsen, Danmarks Dybdemodel, 50 m opløsning");
    expect(src.credit).toContain("Indeholder WMS-tjeneste");
    // The terms must be made available: the PDF names the agency's page, the map links the document.
    expect(src.credit).toContain(`Vilkår: ${DDM_TERMS_PAGE_URL}`);
    expect(src.credit).toContain("ikke egnet til navigation");
    expect(src.attribution).toContain(`href='${DDM_TERMS_URL}'`);
    expect(DDM_TERMS_URL).toMatch(/^https:\/\/dataforsyningen\.dk\/asset\/PDF\/.*Dybdemodel.*\.pdf$/);
  });

  it("serves the seabed relief from Dybdemodellen with the same terms-compliant credit", () => {
    const src = OVERLAY_SOURCES.havbund;
    expect(src.tiles[0]).toContain("/wms/ddm?");
    expect(src.tiles[0]).toContain("LAYERS=ddm_50m_skyggekort_overdrevet");
    expect(src.credit).toBe(OVERLAY_SOURCES.dybdemodel.credit);
    expect(src.attribution).toBe(OVERLAY_SOURCES.dybdemodel.attribution);
    expect(SEA_OVERLAYS).toContain("havbund");
    // Never over the depth colours: the grey relief muddied the water.
    const order = useMapStore.getState().overlays.map((o) => o.id);
    expect(order.indexOf("havbund")).toBeLessThan(order.indexOf("dybdemodel"));
    expect(order.indexOf("havbund")).toBeLessThan(order.indexOf("havdybder"));
  });

  it("enlarges the coarse depth models smoothly instead of drawing their cells as blocks", () => {
    // 50 m cells are one pixel at zoom 11; EMODnet's 115 m ones at zoom 10.
    expect(sourceZoomLimit(OVERLAY_SOURCES.dybdemodel)).toEqual({ maxzoom: 11 });
    expect(sourceZoomLimit(OVERLAY_SOURCES.havbund)).toEqual({ maxzoom: 11 });
    expect(sourceZoomLimit(OVERLAY_SOURCES.havdybder)).toEqual({ maxzoom: 10 });
    for (const id of ["dybdemodel", "havbund", "havdybder"] as const) {
      expect(OVERLAY_SOURCES[id].paint?.["raster-resampling"]).toBe("linear");
    }
  });

  it("credits Klimadatastyrelsen with the CC BY 4.0 licence and the sources page on the PDF", () => {
    expect(kdsPrintCredit("kort.mahoje.dk")).toBe(
      "Kortdata: Klimadatastyrelsen, CC BY 4.0 | Kilder: kort.mahoje.dk/kilder"
    );
  });

  it("caps OpenSeaMap at its last zoom, so 1:5.000 at 300 dpi enlarges instead of failing", () => {
    expect(sourceZoomLimit(OVERLAY_SOURCES.soemaerker)).toEqual({ maxzoom: 18 });
  });

  it("starts the sea marks at the same paper scale on screen and in the PDF", () => {
    // OpenSeaMap's zoom-12 tiles are a clump of symbols.
    expect(layerMinzoom(OVERLAY_SOURCES.soemaerker)).toEqual({ minzoom: 11.5 });
    // A 300 dpi PDF has 300/96 times the pixels per paper millimetre: same scale, higher zoom.
    expect(layerMinzoom(OVERLAY_SOURCES.soemaerker, 300).minzoom).toBeCloseTo(11.5 + Math.log2(300 / 96));
    expect(layerMinzoom(OVERLAY_SOURCES.dybdemodel, 300)).toEqual({});
  });

  it("uses the smoothed 2.5 m contours for contours25", () => {
    expect(OVERLAY_SOURCES.contours25.tiles[0]).toContain("/api/tiles/contours25/");
    expect(upstreamTileUrl("contours25", { z: 14, x: 8672, y: 5084 }, "png", "k")).toContain("LAYERS=dhm_kurve_traditionel");
  });

  it("marks the sea layers as not for navigation and keeps them out of offline saving", () => {
    for (const id of SEA_OVERLAYS) expect(OVERLAY_SOURCES[id].notForNavigation).toBe(true);
    // The map badge says it for every sea layer; Dybdemodellen's terms also want it in the credit.
    expect(OVERLAY_SOURCES.dybdemodel.attribution).toContain("Model og data er ikke egnet til navigation");
    const ids = offlineLayerIds("dtk25", all.map((id) => ({ id, enabled: true })));
    expect(ids).toContain("contours25");
    expect(ids).not.toContain("havdybder");
    expect(ids).not.toContain("dybdemodel");
    expect(ids).not.toContain("havbund");
    expect(ids).not.toContain("soemaerker");
  });
});

describe("PDF credits", () => {
  const initial = useMapStore.getState();
  afterEach(() => useMapStore.setState({ baseLayer: initial.baseLayer, overlays: initial.overlays }));

  it("reserves the printed Kartverket column even without overlays", () => {
    useMapStore.setState({ baseLayer: "dtk25", overlays: [] });
    const pdf = new jsPDF();
    const layout = calculatePdfLayout("A4", "portrait");
    const text = vi.spyOn(pdf, "text");
    expect(drawThirdPartyCredits(pdf, layout, {
      region: "nordic", bounds: { west: 5.2, east: 5.4, south: 60.3, north: 60.5 },
    })).toEqual({ left: 1, right: 4.3 });
    expect(text.mock.calls[0][0]).toContain("Kartverket");
  });

  it("links only the printed Dybdemodel and /kilder spans on a shared line", () => {
    useMapStore.setState({ baseLayer: "none", overlays: initial.overlays.map((o) => ({ ...o, enabled: o.id === "soekort" })) });
    const pdf = new jsPDF();
    const link = vi.spyOn(pdf, "link");
    drawThirdPartyCredits(pdf, calculatePdfLayout("A4", "portrait"), undefined, new Set(["ddm"]));
    expect(link.mock.calls).toHaveLength(2);
    const [terms, sources] = link.mock.calls;
    expect(terms[4].url).toBe(DDM_TERMS_PAGE_URL);
    expect(sources[4].url).toMatch(/\/kilder$/);
    expect(terms[0]).toBe(sources[0]);
    expect(terms[1] + terms[3]).toBeLessThan(sources[1]);
  });

  it("is empty for Klimadatastyrelsen-only maps", () => {
    expect(thirdPartyCredits()).toEqual({ credits: [], notForNavigation: false });
  });

  it("credits the derived contours once when both 5 and 10 m are on", () => {
    useMapStore.setState({
      overlays: initial.overlays.map((o) => ({ ...o, enabled: o.id === "kurver5" || o.id === "kurver10" })),
    });
    const c = thirdPartyCredits().credits;
    expect(c).toHaveLength(1);
    expect(c[0]).toMatch(/beregnet/);
  });

  it("credits OSM, Dybdemodellen, EMODnet and vector marks and says not for navigation", () => {
    useMapStore.setState({
      baseLayer: "osm",
      overlays: initial.overlays.map((o) => ({ ...o, enabled: SEA_OVERLAYS.includes(o.id) && !REPLACED_BY_SOEKORT.includes(o.id) })),
    });
    const c = thirdPartyCredits();
    expect(c.notForNavigation).toBe(true);
    expect(c.credits.join(" ")).toMatch(/OpenStreetMap/);
    expect(c.credits.join(" ")).toMatch(/EMODnet/);
    expect(c.credits.join(" ")).toMatch(/Danmarks Dybdemodel/);
    expect(c.credits.join(" ")).toMatch(/Bøjer og fyr/);
    // The søkort's file has a download date; the seabed relief is still the WMS.
    const ddm = c.credits.filter((x) => x.includes("Danmarks Dybdemodel"));
    expect(ddm).toHaveLength(2);
    expect(ddm.filter((x) => x.includes("hentet 23.11.2026"))).toHaveLength(1);
    expect(ddm.filter((x) => x.includes("Indeholder WMS-tjeneste"))).toHaveLength(1);
  });

  it("shares one credit between the WMS layers that use the same data", () => {
    useMapStore.setState({
      overlays: initial.overlays.map((o) => ({ ...o, enabled: o.id === "dybdemodel" || o.id === "havbund" })),
    });
    expect(thirdPartyCredits().credits.filter((x) => x.includes("Danmarks Dybdemodel"))).toHaveLength(1);
  });

  it.each(["portrait", "landscape"] as const)("keeps even a crowded A5 %s credit outside the map", (orientation) => {
    useMapStore.setState({
      baseLayer: "osm",
      overlays: initial.overlays.map((o) => ({ ...o, enabled: SEA_OVERLAYS.includes(o.id) })),
    });
    const layout = calculatePdfLayout("A5", orientation, 150);
    const pdf = new jsPDF({ unit: "mm", format: "a5", orientation });
    const texts: string[] = [];
    pdf.text = ((t: string, x: number, y: number, opts: { angle: number }) => {
      expect(Math.abs(opts.angle)).toBe(90);
      expect(Math.min(x, layout.pageWidthMm - x)).toBeLessThan(layout.marginMm);
      expect(y).toBeGreaterThanOrEqual(layout.marginMm);
      expect(pdf.getTextWidth(t)).toBeLessThanOrEqual(layout.mapHeightMm + 0.01);
      texts.push(t);
      return pdf;
    }) as typeof pdf.text;
    drawThirdPartyCredits(pdf, layout);
    const printed = texts.join(" ");
    expect(printed).toContain(NAVIGATION_WARNING);
    expect(printed).toContain("EMODnet");
    expect(printed).toContain("23.11.2026");
    expect(printed).toContain("/kilder");
    expect(texts.length).toBeLessThanOrEqual(4);
  });
});
