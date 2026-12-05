import type { jsPDF } from "jspdf";

import {
  createPdf,
  drawFrame,
  drawHeading,
  drawStar,
  finishPdf,
  hexToRgb,
  INK,
  type PdfText,
  slugify,
  strokeSolidRect,
} from "@/lib/fiches/pdf-kit";
import type { FicheVariant, ProgressSheet } from "@/lib/progres/types";

const MARGIN = 14;
const BOTTOM = 18;

export function progressPdfFileName(sheet: ProgressSheet, variant: FicheVariant): string {
  const suffix = variant === "corrige" ? "-legende" : "";
  return `progres-${slugify(sheet.templateId)}${suffix}.pdf`;
}

function progressInstruction(sheet: ProgressSheet, variant: FicheVariant): string {
  if (variant === "corrige") {
    if (sheet.mark === "etoiles") {
      return "Colorie l'étoile selon la légende. Rouge : pas encore. Jaune : en cours. Vert : acquis.";
    }
    return "Coche la case quand la compétence est acquise. Une case vide n'est pas encore évaluée.";
  }
  if (sheet.mark === "etoiles") {
    return "Colorie une étoile pour chaque compétence, selon la légende.";
  }
  return "Coche la case quand la compétence est acquise.";
}

export function buildProgressPdf(sheet: ProgressSheet, variant: FicheVariant): ArrayBuffer {
  const wide = sheet.scope === "classe" && sheet.skills.length > 8;
  const { pdf, text } = createPdf(wide ? "landscape" : "portrait");
  let y = drawHeading(pdf, text, {
    title: variant === "corrige" ? `Légende. ${sheet.title}` : sheet.title,
    subtitle:
      sheet.scope === "eleve" ? `${sheet.studentName}. ${sheet.className}.` : `${sheet.className}.`,
    instruction: progressInstruction(sheet, variant),
    nameLabel: null,
  });

  const columns = sheet.scope === "classe" ? sheet.skills : sheet.periods;
  const rows = sheet.scope === "classe" ? sheet.students : sheet.skills;
  const rowHeader = sheet.scope === "classe" ? "Élève" : "Compétence";
  const pageW = text.sheetSize().w;
  const pageH = text.sheetSize().h;
  const tableW = pageW - MARGIN * 2;
  const nameW = sheet.scope === "classe" ? (wide ? 40 : 42) : 62;
  const colW = (tableW - nameW) / Math.max(columns.length, 1);
  const headerInset = wide ? 2 : 3;
  text.set("bold");
  text.size(8);
  const headerLines = Math.min(
    3,
    Math.max(
      1,
      ...columns.map((column) => text.wrap(column, Math.max(4, colW - headerInset)).length),
    ),
  );
  const headerH = wide ? Math.max(16, headerLines * 3.2 + 4) : 16;
  const rowH = wide ? 8 : 9;

  const paintHeader = (origin: number) => {
    paintCell(pdf, text, MARGIN, origin, nameW, headerH, rowHeader, true, headerInset);
    columns.forEach((column, index) => {
      paintCell(
        pdf,
        text,
        MARGIN + nameW + index * colW,
        origin,
        colW,
        headerH,
        column,
        true,
        headerInset,
      );
    });
    return origin + headerH;
  };

  y = paintHeader(y);
  rows.forEach((rowLabel) => {
    if (y + rowH > pageH - BOTTOM) {
      pdf.addPage();
      drawFrame(pdf);
      text.set("bold");
      text.size(12);
      text.color(INK);
      text.draw(`${sheet.title}, suite`, MARGIN, 18);
      y = paintHeader(24);
    }
    paintCell(pdf, text, MARGIN, y, nameW, rowH, rowLabel, false);
    columns.forEach((_, index) => {
      const x = MARGIN + nameW + index * colW;
      strokeSolidRect(pdf, x, y, colW, rowH);
      drawMark(pdf, sheet, x + colW / 2, y + rowH / 2);
    });
    y += rowH;
  });

  if (variant === "corrige") {
    y += 8;
    if (y > pageH - 40) {
      pdf.addPage();
      drawFrame(pdf);
      y = 20;
    }
    drawLegend(pdf, text, sheet, variant, y);
  }
  return finishPdf(pdf, text);
}

function paintCell(
  pdf: jsPDF,
  text: PdfText,
  x: number,
  y: number,
  w: number,
  h: number,
  value: string,
  header: boolean,
  inset = 3,
) {
  if (header) {
    pdf.setFillColor(243, 238, 248);
    pdf.rect(x, y, w, h, "F");
  }
  strokeSolidRect(pdf, x, y, w, h);
  text.set("bold");
  text.size(header ? 8 : 9);
  text.color(INK);
  const lineH = 3.2;
  const lines = text.wrap(value, Math.max(4, w - inset)).slice(0, header ? 3 : 2);
  const block = lines.length * lineH;
  let cursor = y + h / 2 - block / 2 + lineH / 2;
  for (const line of lines) {
    text.draw(line, x + w / 2, cursor, { align: "center", baseline: "middle" });
    cursor += lineH;
  }
}

function drawMark(pdf: jsPDF, sheet: ProgressSheet, cx: number, cy: number) {
  if (sheet.mark === "etoiles") {
    drawStar(pdf, cx, cy, 2.3, INK, null);
    return;
  }
  const size = 4.2;
  strokeSolidRect(pdf, cx - size / 2, cy - size / 2, size, size);
}

function drawLegend(
  pdf: jsPDF,
  text: PdfText,
  sheet: ProgressSheet,
  variant: FicheVariant,
  y: number,
) {
  text.set("bold");
  text.size(12);
  text.color(INK);
  text.draw(variant === "corrige" ? "Légende des marques" : "Rappel", MARGIN, y);
  let cursor = y + 8;
  if (sheet.mark === "etoiles") {
    sheet.legend.forEach((entry, index) => {
      const x = MARGIN + index * 58;
      const fill = variant === "corrige" ? hexToRgb(entry.hex) : null;
      drawStar(pdf, x + 4, cursor, 3.2, fill ?? INK, fill);
      text.set("regular");
      text.size(11);
      text.color(INK);
      text.draw(entry.label, x + 10, cursor + 1);
    });
    return;
  }

  strokeSolidRect(pdf, MARGIN, cursor - 4, 4.4, 4.4);
  text.set("regular");
  text.size(11);
  text.color(INK);
  text.draw(sheet.legend[0]?.label ?? "Case vide", MARGIN + 8, cursor);
  const checkedX = MARGIN + 96;
  strokeSolidRect(pdf, checkedX, cursor - 4, 4.4, 4.4);
  if (variant === "corrige") {
    pdf.setDrawColor(...INK);
    pdf.setLineWidth(0.45);
    pdf.line(checkedX + 0.8, cursor - 1.6, checkedX + 1.8, cursor - 0.4);
    pdf.line(checkedX + 1.8, cursor - 0.4, checkedX + 3.6, cursor - 3.2);
  }
  text.draw(sheet.legend[1]?.label ?? "Case cochée", checkedX + 8, cursor);
}
