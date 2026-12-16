import type { jsPDF } from "jspdf";
import { SOEKORT_VARIANTS, type SoekortVariant } from "@/lib/map/soekortStyle";
import type { PdfLayout } from "@/types/print";

/** Leave the inner half of the top margin for coordinate labels. */
export function drawDepthLegend(pdf: jsPDF, layout: PdfLayout, variant?: SoekortVariant, sources?: ReadonlySet<string>) {
  if (!variant) return;
  const { bands } = SOEKORT_VARIANTS[variant];
  const step = 10;
  const left = layout.pageWidthMm - layout.marginMm - bands.length * step;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(6);
  pdf.setTextColor(65);
  if (sources?.size === 0) pdf.text("Ingen dybdedata i udsnittet", layout.marginMm, 4.6);
  pdf.text("Dybde (m)", left - 2, 4.6, { align: "right" });
  pdf.setDrawColor(135, 157, 175);
  pdf.setLineWidth(0.1);
  bands.forEach(([depth, color], i) => {
    const x = left + i * step;
    const next = bands[i + 1];
    pdf.setFillColor(color);
    pdf.rect(x, 2.7, 3.2, 2.3, "FD");
    pdf.text(next ? `${depth}–${next[0]}` : `${depth}+`, x + 3.7, 4.6);
  });
}
