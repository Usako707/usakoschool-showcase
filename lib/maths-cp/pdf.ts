import type { jsPDF } from "jspdf";

import {
  createPdf,
  drawHeading,
  finishPdf,
  INK,
  MUTED,
  PAGE_H,
  PAGE_W,
  type PdfText,
  slugify,
  strokeSolidRect,
} from "@/lib/fiches/pdf-kit";
import { appleSlots } from "@/lib/maths-cp/apples";
import { connectingLines, relierLayout } from "@/lib/maths-cp/relier-layout";
import { mathsCpSheetInstruction } from "@/lib/maths-cp/templates";
import type { DecomposeFrame, FicheVariant, MathsCpSheet, RelierSheet } from "@/lib/maths-cp/types";

const MARGIN = 14;
const CONTENT_BOTTOM = PAGE_H - 18;

export function mathsCpPdfFileName(sheet: MathsCpSheet, variant: FicheVariant): string {
  const suffix = variant === "corrige" ? "-corrige" : "";
  return `maths-cp-${slugify(sheet.title)}${suffix}.pdf`;
}

function drawAdultNote(pdf: jsPDF, text: PdfText, y: number, pictogram: "book" | "apple" | "link") {
  if (pictogram === "apple") {
    drawApple(pdf, MARGIN, y - 1, 8, false);
  } else if (pictogram === "link") {
    pdf.setDrawColor(...INK);
    pdf.setLineWidth(0.45);
    pdf.circle(MARGIN + 1.8, y + 2.4, 1.3, "S");
    pdf.circle(MARGIN + 7.2, y + 2.4, 1.3, "S");
    pdf.line(MARGIN + 3.1, y + 2.4, MARGIN + 5.9, y + 2.4);
  } else {
    pdf.setDrawColor(...INK);
    pdf.setLineWidth(0.45);
    pdf.roundedRect(MARGIN, y, 8, 6.2, 0.5, 0.5, "S");
    pdf.line(MARGIN + 4, y, MARGIN + 4, y + 6.2);
  }
  text.set("regular");
  text.size(9);
  text.color(MUTED);
  text.draw("Consigne à lire par l'adulte.", MARGIN + 11, y + 4);
  return y + 10;
}

export function drawApple(pdf: jsPDF, x: number, y: number, size: number, filled: boolean) {
  const cx = x + size / 2;
  const cy = y + size * 0.58;
  const rx = size * 0.34;
  const ry = size * 0.36;
  pdf.setLineWidth(Math.max(0.28, size * 0.045));
  pdf.setDrawColor(...INK);
  if (filled) {
    pdf.setFillColor(220, 72, 72);
    pdf.ellipse(cx, cy, rx, ry, "FD");
  } else {
    pdf.ellipse(cx, cy, rx, ry, "S");
  }
  pdf.setDrawColor(...INK);
  pdf.line(cx, cy - ry + 0.2, cx + size * 0.04, y + size * 0.1);
  if (filled) {
    pdf.setFillColor(46, 130, 72);
    pdf.ellipse(cx + size * 0.16, y + size * 0.22, size * 0.12, size * 0.07, "FD");
  } else {
    pdf.ellipse(cx + size * 0.16, y + size * 0.22, size * 0.12, size * 0.07, "S");
  }
}

export function buildMathsCpPdf(sheet: MathsCpSheet, variant: FicheVariant): ArrayBuffer {
  const { pdf, text } = createPdf();
  let y = drawHeading(pdf, text, {
    title: sheet.title,
    subtitle: variant === "corrige" ? "Corrigé" : "Fiche élève",
    instruction: mathsCpSheetInstruction(sheet, variant),
    nameLabel: "Prénom : ................",
  });
  const picto = sheet.mode === "pommes" ? "apple" : sheet.mode === "relier" ? "link" : "book";
  y = drawAdultNote(pdf, text, y, picto);

  if (sheet.mode === "decomposer") {
    drawDecompose(pdf, text, sheet.frames, variant, y);
  } else if (sheet.mode === "pommes") {
    drawPommes(pdf, text, sheet.rows, variant, y);
  } else {
    drawRelier(pdf, text, sheet, variant, y);
  }

  return finishPdf(pdf, text);
}

function drawDecompose(
  pdf: jsPDF,
  text: PdfText,
  frames: DecomposeFrame[],
  variant: FicheVariant,
  startY: number,
) {
  const available = CONTENT_BOTTOM - startY;
  const gap = 5;
  const frameH = Math.min(86, (available - gap * (frames.length - 1)) / frames.length);
  frames.forEach((frame, index) => {
    const y = startY + index * (frameH + gap);
    strokeSolidRect(pdf, MARGIN, y, PAGE_W - MARGIN * 2, frameH);
    text.set("bold");
    text.size(frames.length === 1 ? 28 : 22);
    text.color(INK);
    text.draw(String(frame.target), PAGE_W / 2, y + (frames.length === 1 ? 16 : 12), {
      align: "center",
    });

    const innerTop = y + (frames.length === 1 ? 22 : 18);
    const innerH = frameH - (innerTop - y) - 4;
    const cellW = (PAGE_W - MARGIN * 2 - 12) / 2;
    const cellH = (innerH - 4) / 2;
    frame.prompts.forEach((prompt, promptIndex) => {
      const col = promptIndex % 2;
      const row = Math.floor(promptIndex / 2);
      const x = MARGIN + 4 + col * (cellW + 4);
      const cellY = innerTop + row * (cellH + 4);
      strokeSolidRect(pdf, x, cellY, cellW, cellH);
      text.set("bold");
      text.size(frames.length === 1 ? 18 : 16);
      text.color(INK);
      const label =
        variant === "corrige" ? `${prompt.left} + ${prompt.missing}` : `${prompt.left} + ......`;
      text.draw(label, x + cellW / 2, cellY + cellH / 2 + 1, {
        align: "center",
        baseline: "middle",
      });
    });
  });
}

function drawPommes(
  pdf: jsPDF,
  text: PdfText,
  rows: { count: number; example: boolean }[],
  variant: FicheVariant,
  startY: number,
) {
  const tableW = PAGE_W - MARGIN * 2;
  const numberW = 32;
  const drawW = tableW - numberW;
  const headerH = 10;
  const rowH = Math.min(28, (CONTENT_BOTTOM - startY - headerH) / rows.length);

  strokeSolidRect(pdf, MARGIN, startY, numberW, headerH);
  strokeSolidRect(pdf, MARGIN + numberW, startY, drawW, headerH);
  text.set("bold");
  text.size(10);
  text.color(INK);
  text.draw("Nombre", MARGIN + numberW / 2, startY + headerH / 2 + 0.6, {
    align: "center",
    baseline: "middle",
  });
  text.draw("Dessine les pommes", MARGIN + numberW + drawW / 2, startY + headerH / 2 + 0.6, {
    align: "center",
    baseline: "middle",
  });

  rows.forEach((row, index) => {
    const y = startY + headerH + index * rowH;
    strokeSolidRect(pdf, MARGIN, y, numberW, rowH);
    strokeSolidRect(pdf, MARGIN + numberW, y, drawW, rowH);
    text.set("bold");
    text.size(16);
    text.color(INK);
    text.draw(String(row.count), MARGIN + numberW / 2, y + rowH / 2 + 1, {
      align: "center",
      baseline: "middle",
    });
    if (row.example) {
      text.set("regular");
      text.size(7);
      text.color(MUTED);
      text.draw("exemple", MARGIN + numberW + 3, y + 4);
    }
    const show = variant === "corrige" || row.example;
    if (show) {
      const slots = appleSlots(row.count, drawW - 6, rowH - (row.example ? 6 : 4), 2);
      for (const slot of slots) {
        drawApple(
          pdf,
          MARGIN + numberW + 3 + slot.x,
          y + (row.example ? 4 : 2) + slot.y,
          slot.size,
          variant === "corrige",
        );
      }
    }
  });
}

function drawRelier(
  pdf: jsPDF,
  text: PdfText,
  sheet: RelierSheet,
  variant: FicheVariant,
  startY: number,
) {
  const area = {
    x: MARGIN,
    y: startY,
    w: PAGE_W - MARGIN * 2,
    h: CONTENT_BOTTOM - startY,
  };
  const layout = relierLayout(sheet.left.length, area);

  sheet.left.forEach((item, index) => {
    const box = layout.leftBoxes[index];
    if (!box) return;
    strokeSolidRect(pdf, box.x, box.y, box.w, box.h);
    text.set("bold");
    text.size(16);
    text.color(INK);
    text.draw(formatLabel(item.label), box.x + box.w / 2 - 2, box.y + box.h / 2 + 1, {
      align: "center",
      baseline: "middle",
    });
  });
  sheet.right.forEach((item, index) => {
    const box = layout.rightBoxes[index];
    if (!box) return;
    strokeSolidRect(pdf, box.x, box.y, box.w, box.h);
    text.set("bold");
    text.size(16);
    text.color(INK);
    text.draw(formatLabel(item.label), box.x + box.w / 2 + 2, box.y + box.h / 2 + 1, {
      align: "center",
      baseline: "middle",
    });
  });

  for (const dot of [...layout.leftDots, ...layout.rightDots]) {
    pdf.setFillColor(...INK);
    pdf.circle(dot.x, dot.y, layout.dotRadius, "F");
  }

  if (variant === "corrige") {
    const map = new Map(sheet.right.map((item, index) => [item.pairId, index]));
    const links = connectingLines(
      layout,
      sheet.left.map((item) => map.get(item.pairId) ?? 0),
    );
    pdf.setDrawColor(...INK);
    pdf.setLineWidth(0.7);
    for (const link of links) {
      pdf.line(link.x1, link.y1, link.x2, link.y2);
    }
  }
}

function formatLabel(label: string): string {
  return label.replace("+", " + ");
}
