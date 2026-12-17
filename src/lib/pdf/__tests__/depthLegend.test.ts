import { jsPDF } from "jspdf";
import { describe, expect, it, vi } from "vitest";
import { calculatePdfLayout } from "../layout";
import { drawDepthLegend } from "../depthLegend";

describe("depth legend", () => {
  it.each([
    ["lavvande", 8, ["ddm"], ["0–2", "2–5", "5–10", "10+"], ["#7fb6e0", "#add3ee", "#e5f1fa", "#f6fafd"]],
    ["lavvande", 8, ["emodnet"], ["0–10", "10+"], ["#7fb6e0", "#f6fafd"]],
    ["lavvande", 9, ["novana", "ddm"], ["0–1", "1–2", "2–3", "3–4", "4–5", "5–10", "10+"],
      ["#7fb6e0", "#96c4e8", "#add3ee", "#c2def3", "#d4e8f7", "#e5f1fa", "#f6fafd"]],
    ["klassisk", 12, ["emodnet"], ["0–5", "5–10", "10–20", "20+"], ["#8fc1e6", "#cce3f5", "#e3f0fa", "#f5f9fd"]],
    ["lavvande", 8, ["ddm", "emodnet"], ["0–2", "2–5", "5–10", "10+", "0–10", "10+"],
      ["#7fb6e0", "#add3ee", "#e5f1fa", "#f6fafd", "#7fb6e0", "#f6fafd"]],
  ] as const)("draws %s at screen zoom %i for %j", (variant, zoom, sources, labels, colours) => {
    const pdf = new jsPDF({ format: "a5" });
    const layout = calculatePdfLayout("A5", "portrait");
    const fill = vi.spyOn(pdf, "setFillColor");
    const rect = vi.spyOn(pdf, "rect");
    const text = vi.spyOn(pdf, "text");
    drawDepthLegend(pdf, layout, variant, new Set(sources), zoom);
    expect(rect.mock.calls).toHaveLength(labels.length);
    expect(fill.mock.calls.map(([color]) => color)).toEqual(colours);
    expect(text.mock.calls.map(([label]) => label).filter((l) => /^\d/.test(String(l)))).toEqual(labels);
    if (sources.length > 1 && new Set<string>(sources).has("emodnet")) {
      expect(text.mock.calls.map(([l]) => l).join(" ")).toMatch(/DDM.*EMODnet/);
    }
    for (const [x, y, w, h] of rect.mock.calls) {
      expect(y + h).toBeLessThan(layout.marginMm - 4);
      expect(x + w).toBeLessThan(layout.pageWidthMm - layout.marginMm);
    }
  });

  it("explains an empty lake frame instead of suggesting a measured depth", () => {
    const pdf = new jsPDF();
    const text = vi.spyOn(pdf, "text");
    drawDepthLegend(pdf, calculatePdfLayout("A4", "portrait"), "lavvande", new Set());
    expect(text.mock.calls[0][0]).toBe("Ingen dybdedata i udsnittet");
  });

  it("omits the legend without a visible band layer", () => {
    const pdf = new jsPDF();
    const text = vi.spyOn(pdf, "text");
    drawDepthLegend(pdf, calculatePdfLayout("A4", "portrait"), undefined);
    expect(text).not.toHaveBeenCalled();
  });
});
