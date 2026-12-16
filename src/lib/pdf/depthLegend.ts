import type { jsPDF } from "jspdf";
import { DATA_TIERS, depthBands, LAKE_LEVELS, type SoekortVariant } from "@/lib/map/soekortStyle";
import type { PdfLayout } from "@/types/print";

/** Each sheet (including the overview) uses its own rendered sources and screen-equivalent zoom. */
export function drawDepthLegend(
  pdf: jsPDF, layout: PdfLayout, variant?: SoekortVariant, sources?: ReadonlySet<string>, screenZoom?: number
) {
  if (!variant || !sources) return;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(6);
  pdf.setTextColor(65);
  const right = layout.pageWidthMm - layout.marginMm;
  if (!sources.size) {
    pdf.text("Ingen dybdedata i udsnittet", right, 4.6, { align: "right" });
    return;
  }
  if (screenZoom === undefined) return;
  const tier = DATA_TIERS.findLast((t) => screenZoom >= t.from) ?? DATA_TIERS[0];
  const groups = [];
  // DDM and NOVANA share the same colour breaks in every tier with lakes.
  const sea = sources.has("ddm");
  const lake = sources.has("novana") && tier.lakes;
  if (sea || lake) groups.push({
    name: sea && lake ? "DDM/sø" : sea ? "DDM" : "Sø",
    bands: depthBands(variant, sea ? tier.ddm : LAKE_LEVELS),
  });
  if (sources.has("emodnet")) groups.push({ name: "EMODnet", bands: depthBands(variant, tier.emodnet) });

  // Keep the left 32 mm free for the sheet number, even on portrait A5.
  const titles = groups.map(({ name }) => groups.length > 1 ? name + " (m)" : "Dybde (m)");
  const width = groups.reduce((sum, group, i) => sum + pdf.getTextWidth(titles[i]) + 2 + group.bands.length * 10, 0);
  const scale = Math.min(1, (layout.mapWidthMm - 32) / width);
  let x = right - width * scale;
  pdf.setFontSize(6 * scale);
  pdf.setDrawColor(135, 157, 175);
  pdf.setLineWidth(0.1);
  groups.forEach(({ bands }, index) => {
    pdf.text(titles[index], x, 4.6);
    x += pdf.getTextWidth(titles[index]) + 2 * scale;
    bands.forEach(([depth, color], i) => {
      const next = bands[i + 1];
      pdf.setFillColor(color);
      pdf.rect(x, 2.7, 3.2 * scale, 2.3, "FD");
      pdf.text(next ? `${depth}–${next[0]}` : `${depth}+`, x + 3.7 * scale, 4.6);
      x += 10 * scale;
    });
  });
}
