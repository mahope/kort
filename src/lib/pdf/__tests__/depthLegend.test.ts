import { jsPDF } from "jspdf";
import { describe, expect, it, vi } from "vitest";
import { calculatePdfLayout } from "../layout";
import { drawDepthLegend } from "../depthLegend";
import { SOEKORT_VARIANTS } from "@/lib/map/soekortStyle";

describe("depth legend", () => {
  it.each(["lavvande", "klassisk"] as const)("uses the %s map colours above the A5 frame", (variant) => {
    const pdf = new jsPDF({ format: "a5" });
    const layout = calculatePdfLayout("A5", "portrait");
    const fill = vi.spyOn(pdf, "setFillColor");
    const rect = vi.spyOn(pdf, "rect");
    const text = vi.spyOn(pdf, "text");
    drawDepthLegend(pdf, layout, variant);
    expect(fill.mock.calls.map(([color]) => color)).toEqual(SOEKORT_VARIANTS[variant].bands.map(([, color]) => color));
    for (const [x, y, w, h] of rect.mock.calls) {
      expect(y + h).toBeLessThan(layout.marginMm - 4);
      expect(x + w).toBeLessThan(layout.pageWidthMm - layout.marginMm);
    }
    expect(text.mock.calls.map(([label]) => label)).toContain(variant === "lavvande" ? "10+" : "20+");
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
