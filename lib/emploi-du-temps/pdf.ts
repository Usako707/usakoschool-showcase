import type { jsPDF } from "jspdf";

import {
  createPdf,
  drawFrame,
  finishPdf,
  hexToRgb,
  INK,
  LINE,
  MUTED,
  type PdfText,
  slugify,
} from "@/lib/fiches/pdf-kit";
import {
  buildScheduleLayout,
  type LayoutCell,
  type ScheduleConfig,
  type ScheduleLayout,
} from "@/lib/emploi-du-temps/model";

// A4 paysage : 297 x 210 mm, cadre à 8 mm (pdf-kit).
const MARGIN = 14;
const GRID_TOP = 32;
const BOTTOM = 18;
const TIME_W = 30;
const HEADER_H = 10;
const BREAK_H = 5;
const PT_TO_MM = 0.3528;

export function schedulePdfFileName(config: ScheduleConfig, blank = false): string {
  if (blank) return "emploi-du-temps-vierge.pdf";
  const slug = slugify(config.className);
  return slug ? `emploi-du-temps-${slug}.pdf` : "emploi-du-temps.pdf";
}

export type ScheduleGeometry = {
  pageW: number;
  pageH: number;
  dayW: number;
  rowH: number;
  fontSize: number;
};

export function scheduleGeometry(layout: ScheduleLayout): ScheduleGeometry {
  const pageW = 297;
  const pageH = 210;
  const slots = layout.lines.filter((line) => line.type === "slot").length;
  const breaks = layout.lines.length - slots;
  const available = pageH - BOTTOM - GRID_TOP - HEADER_H - breaks * BREAK_H;
  const rowH = Math.min(22, available / Math.max(slots, 1));
  const dayW = (pageW - MARGIN * 2 - TIME_W) / Math.max(layout.days.length, 1);
  const fontSize = rowH >= 13 ? 12 : rowH >= 10 ? 10.5 : 9;
  return { pageW, pageH, dayW, rowH, fontSize };
}

export function buildSchedulePdf(
  config: ScheduleConfig,
  options: { blank?: boolean } = {},
): ArrayBuffer {
  const layout = buildScheduleLayout(config);
  const { pdf, text } = createPdf("landscape");
  const geometry = scheduleGeometry(layout);
  drawFrame(pdf);
  drawHeader(text, layout, geometry);
  if (options.blank && layout.details.length === 0) {
    drawHandwritingFields(pdf, text, geometry);
  }

  let y = GRID_TOP;
  const headerFill = config.colors ? hexToRgb("#F3EEF8") : null;
  drawBox(pdf, MARGIN, y, TIME_W, HEADER_H, headerFill);
  writeCentered(text, "Horaires", MARGIN, y, TIME_W, HEADER_H, 10, "bold", 1);
  layout.days.forEach((day, index) => {
    const x = MARGIN + TIME_W + index * geometry.dayW;
    drawBox(pdf, x, y, geometry.dayW, HEADER_H, headerFill);
    writeCentered(text, day.label, x, y, geometry.dayW, HEADER_H, 12, "bold", 1);
  });
  y += HEADER_H;

  for (const line of layout.lines) {
    if (line.type === "break") {
      // Pause méridienne : un trait discret sépare le matin de l'après-midi.
      pdf.setDrawColor(...MUTED);
      pdf.setLineWidth(0.3);
      pdf.setLineDashPattern([1.2, 1], 0);
      const middle = y + BREAK_H / 2;
      pdf.line(MARGIN, middle, geometry.pageW - MARGIN, middle);
      pdf.setLineDashPattern([], 0);
      y += BREAK_H;
      continue;
    }
    drawBox(pdf, MARGIN, y, TIME_W, geometry.rowH, null);
    writeCentered(text, line.timeLabel, MARGIN, y, TIME_W, geometry.rowH, 9.5, "bold", 2);
    line.cells.forEach((cell, index) => {
      const x = MARGIN + TIME_W + index * geometry.dayW;
      drawCell(pdf, text, cell, x, y, geometry, config.colors);
    });
    y += geometry.rowH;
  }

  return finishPdf(pdf, text);
}

function drawHeader(text: PdfText, layout: ScheduleLayout, geometry: ScheduleGeometry) {
  text.set("bold");
  text.size(18);
  text.color(INK);
  text.draw(layout.title, MARGIN, 20);
  if (layout.details.length > 0) {
    text.set("regular");
    text.size(11);
    text.color(MUTED);
    text.draw(layout.details.join("  |  "), geometry.pageW - MARGIN, 20, { align: "right" });
  }
}

// PDF vierge : de quoi écrire la classe et l'année à la main.
function drawHandwritingFields(pdf: jsPDF, text: PdfText, geometry: ScheduleGeometry) {
  const fields = [
    { label: "Classe :", width: 60 },
    { label: "Année :", width: 32 },
  ];
  text.set("regular");
  text.size(11);
  text.color(MUTED);
  let x = geometry.pageW - MARGIN;
  for (const field of [...fields].reverse()) {
    const lineStart = x - field.width;
    pdf.setDrawColor(...MUTED);
    pdf.setLineWidth(0.25);
    pdf.line(lineStart, 21, x, 21);
    text.draw(field.label, lineStart - 2, 20, { align: "right" });
    x = lineStart - text.width(field.label) - 8;
  }
}

function drawCell(
  pdf: jsPDF,
  text: PdfText,
  cell: LayoutCell,
  x: number,
  y: number,
  geometry: ScheduleGeometry,
  colors: boolean,
) {
  const fill = cell.fill.toUpperCase() === "#FFFFFF" ? null : hexToRgb(cell.fill);
  drawBox(pdf, x, y, geometry.dayW, geometry.rowH, fill);
  if (cell.off) {
    if (!colors) {
      // Sans couleur, une diagonale fine montre que la case est fermée.
      pdf.setDrawColor(...MUTED);
      pdf.setLineWidth(0.2);
      pdf.line(x + 2, y + geometry.rowH - 2, x + geometry.dayW - 2, y + 2);
    }
    return;
  }
  if (!cell.text) return;
  const lineH = geometry.fontSize * PT_TO_MM * 1.2;
  const maxLines = Math.max(1, Math.floor((geometry.rowH - 1.5) / lineH));
  writeCentered(
    text,
    cell.text,
    x,
    y,
    geometry.dayW,
    geometry.rowH,
    geometry.fontSize,
    "bold",
    maxLines,
  );
}

function drawBox(
  pdf: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: [number, number, number] | null,
) {
  pdf.setLineDashPattern([], 0);
  pdf.setDrawColor(...LINE);
  pdf.setLineWidth(0.35);
  if (fill) {
    pdf.setFillColor(...fill);
    pdf.rect(x, y, w, h, "FD");
    return;
  }
  pdf.rect(x, y, w, h, "S");
}

function writeCentered(
  text: PdfText,
  value: string,
  x: number,
  y: number,
  w: number,
  h: number,
  size: number,
  style: "regular" | "bold",
  maxLines: number,
) {
  text.set(style);
  text.size(size);
  text.color(INK);
  const lineH = size * PT_TO_MM * 1.2;
  const wrapped = value.split("\n").flatMap((part) => text.wrap(part, Math.max(4, w - 3)));
  const lines = wrapped.slice(0, maxLines);
  if (wrapped.length > maxLines && lines.length > 0) {
    lines[lines.length - 1] = `${lines[lines.length - 1].replace(/\s+$/, "")}...`;
  }
  let cursor = y + h / 2 - (lines.length * lineH) / 2 + lineH / 2;
  for (const line of lines) {
    text.draw(line, x + w / 2, cursor, { align: "center", baseline: "middle" });
    cursor += lineH;
  }
}
