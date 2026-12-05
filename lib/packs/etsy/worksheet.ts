import type { jsPDF } from "jspdf";

import { containRect, readDataImageSize } from "@/lib/fiches/image-fit";
import { createPdf, drawHeading, finishPdf, type PdfText } from "@/lib/fiches/pdf-kit";

export type SheetVariant = "eleve" | "corrige";

export function rasterKind(data: string): "PNG" | "JPEG" {
  if (data.startsWith("data:image/jpeg") || data.startsWith("data:image/jpg")) return "JPEG";
  return "PNG";
}

export function drawPhoto(
  pdf: jsPDF,
  data: string | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  if (!data) return;
  const size = readDataImageSize(data);
  if (!size) return;
  const rect = containRect({ x: x + 0.8, y: y + 0.8, w: w - 1.6, h: h - 1.6 }, size);
  try {
    // PNG compressé (sinon jsPDF l'écrit en brut, très lourd).
    pdf.addImage(data, rasterKind(data), rect.x, rect.y, rect.w, rect.h, undefined, "FAST");
  } catch {
    // Une image illisible laisse la case vide.
  }
}

export function sheetPair(
  draw: (pdf: jsPDF, text: PdfText, variant: SheetVariant) => void,
  footer = "Usako School",
): {
  student: Uint8Array;
  answer: Uint8Array;
} {
  const make = (variant: SheetVariant) => {
    const { pdf, text } = createPdf();
    draw(pdf, text, variant);
    return new Uint8Array(finishPdf(pdf, text, footer));
  };
  return { student: make("eleve"), answer: make("corrige") };
}

export function openPackSheet(
  pdf: jsPDF,
  text: PdfText,
  title: string,
  subtitle: string,
  instruction: string,
): number {
  return drawHeading(pdf, text, {
    title,
    subtitle,
    instruction,
    nameLabel: "Prénom : ....................................",
  });
}
