import { jsPDF } from "jspdf";

export const PAGE_W = 210;
export const PAGE_H = 297;

export type Rgb = [number, number, number];

export const INK: Rgb = [28, 40, 87];
export const MUTED: Rgb = [90, 98, 120];
export const PAPER: Rgb = [255, 255, 255];
export const LINE: Rgb = [36, 48, 86];

type FontStyle = "regular" | "bold" | "cursive";

// Helvetica (WinAnsi) imprime le français. jsPDF embarque un TTF en Identity-H,
// et ces glyphes restent invisibles dans plusieurs lecteurs. Les mots cursifs
// sont des images de la police Marelle. L'aperçu à l'écran charge la même police.

export function hexToRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function slugify(value: string): string {
  return value
    .replace(/Œ/g, "oe")
    .replace(/œ/g, "oe")
    .replace(/Æ/g, "ae")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export class PdfText {
  private pdf: jsPDF;

  constructor(pdf: jsPDF) {
    this.pdf = pdf;
    this.set("regular");
  }

  set(style: FontStyle) {
    this.pdf.setFont(
      "helvetica",
      style === "bold" ? "bold" : style === "cursive" ? "italic" : "normal",
    );
  }

  size(points: number) {
    this.pdf.setFontSize(points);
  }

  color(rgb: Rgb) {
    this.pdf.setTextColor(rgb[0], rgb[1], rgb[2]);
  }

  clean(value: string): string {
    return value.replace(/œ/g, "oe").replace(/Œ/g, "OE").replace(/æ/g, "ae").replace(/Æ/g, "AE");
  }

  draw(
    value: string,
    x: number,
    y: number,
    options?: { align?: "left" | "center" | "right"; baseline?: "alphabetic" | "middle" | "top" },
  ) {
    this.pdf.text(this.clean(value), x, y, options);
  }

  width(value: string): number {
    return this.pdf.getTextWidth(this.clean(value));
  }

  wrap(value: string, maxWidth: number): string[] {
    const lines = this.pdf.splitTextToSize(this.clean(value), maxWidth);
    return Array.isArray(lines) ? lines : [String(lines)];
  }

  sheetSize(): { w: number; h: number } {
    return sheetPageSize(this.pdf);
  }
}

export function sheetPageSize(pdf: jsPDF): { w: number; h: number } {
  const w = pdf.internal.pageSize.getWidth();
  const h = pdf.internal.pageSize.getHeight();
  if (Math.abs(w - PAGE_W) < 1 && Math.abs(h - PAGE_H) < 1) {
    return { w: PAGE_W, h: PAGE_H };
  }
  return { w, h };
}

export function createPdf(orientation: "portrait" | "landscape" = "portrait"): {
  pdf: jsPDF;
  text: PdfText;
} {
  const pdf = new jsPDF({ orientation, unit: "mm", format: "a4" });
  return { pdf, text: new PdfText(pdf) };
}

export function drawFrame(pdf: jsPDF) {
  const { w, h } = sheetPageSize(pdf);
  pdf.setFillColor(...PAPER);
  pdf.rect(0, 0, w, h, "F");
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.4);
  pdf.setLineDashPattern([], 0);
  pdf.rect(8, 8, w - 16, h - 16, "S");
}

export function drawFooter(text: PdfText, footer = "Usako School") {
  const { w, h } = text.sheetSize();
  text.set("regular");
  text.size(8);
  text.color(MUTED);
  // The frame line is at h-8. Size 8 is about 3 mm tall, so a top at h-13
  // keeps the words fully inside, with a gap above the line.
  text.draw(footer, w / 2, h - 13, { align: "center", baseline: "top" });
}

export type SheetHeading = {
  title: string;
  subtitle: string;
  instruction: string;
  nameLabel: string | null;
};

export function drawHeading(pdf: jsPDF, text: PdfText, heading: SheetHeading): number {
  const { w } = sheetPageSize(pdf);
  drawFrame(pdf);
  text.set("bold");
  text.size(16);
  text.color(INK);
  text.draw(heading.title, 14, 18);

  if (heading.nameLabel) {
    text.set("regular");
    text.size(11);
    text.color(INK);
    text.draw(heading.nameLabel, w - 14, 18, { align: "right" });
  }

  text.set("regular");
  text.size(11);
  text.color(INK);
  text.draw(heading.subtitle, 14, 25);

  text.size(10);
  const lines = text.wrap(heading.instruction, w - 28);
  let y = 31;
  for (const line of lines) {
    text.draw(line, 14, y);
    y += 4.6;
  }
  return y + 3;
}

export function strokePolygon(
  pdf: jsPDF,
  points: Array<[number, number]>,
  style: "S" | "F" | "FD",
) {
  if (points.length < 2) {
    return;
  }
  const [start, ...rest] = points;
  const relative: Array<[number, number]> = [];
  let previousX = start[0];
  let previousY = start[1];
  for (const [x, y] of rest) {
    relative.push([x - previousX, y - previousY]);
    previousX = x;
    previousY = y;
  }
  relative.push([start[0] - previousX, start[1] - previousY]);
  pdf.lines(relative, start[0], start[1], [1, 1], style, true);
}

export function starPoints(cx: number, cy: number, outer: number): Array<[number, number]> {
  const inner = outer * 0.42;
  const points: Array<[number, number]> = [];
  for (let index = 0; index < 10; index += 1) {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + index * (Math.PI / 5);
    points.push([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)]);
  }
  return points;
}

export function drawStar(
  pdf: jsPDF,
  cx: number,
  cy: number,
  outer: number,
  stroke: Rgb,
  fill: Rgb | null,
) {
  pdf.setDrawColor(...stroke);
  pdf.setLineWidth(0.35);
  pdf.setLineJoin("round");
  if (fill) {
    pdf.setFillColor(...fill);
    strokePolygon(pdf, starPoints(cx, cy, outer), "FD");
    return;
  }
  strokePolygon(pdf, starPoints(cx, cy, outer), "S");
}

export function strokeDashedRect(pdf: jsPDF, x: number, y: number, w: number, h: number) {
  pdf.setLineDashPattern([1.2, 0.9], 0);
  pdf.setDrawColor(...LINE);
  pdf.setLineWidth(0.35);
  pdf.rect(x, y, w, h, "S");
  pdf.setLineDashPattern([], 0);
}

export function strokeSolidRect(pdf: jsPDF, x: number, y: number, w: number, h: number) {
  pdf.setLineDashPattern([], 0);
  pdf.setDrawColor(...LINE);
  pdf.setLineWidth(0.4);
  pdf.rect(x, y, w, h, "S");
}

export function finishPdf(pdf: jsPDF, text: PdfText, footer = "Usako School"): ArrayBuffer {
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    pdf.setPage(page);
    drawFooter(text, footer);
  }
  return pdf.output("arraybuffer");
}
