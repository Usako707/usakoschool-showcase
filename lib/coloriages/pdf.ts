import { jsPDF } from "jspdf";

import { shouldDrawLightGrid, shouldDrawZoneEdge } from "@/lib/coloriages/grid-lines";
import {
  COLOR_GAP,
  COLOR_HEADER,
  COLOR_MARGIN,
  gridCellMm,
  labelBoxMm,
  legendBlockMm,
  lineBoxMm,
  MAX_LABEL_PT,
} from "@/lib/coloriages/label-fit";
import { getLevel } from "@/lib/coloriages/levels";
import type {
  CellRole,
  LegendEntry,
  MysteryDrawing,
  MysterySheet,
  SheetVariant,
  SymbolId,
} from "@/lib/coloriages/types";

const PAGE_W = 210;
const PAGE_H = 297;

type Rgb = [number, number, number];

const INK: Rgb = [28, 40, 87];
const GRID_LIGHT: Rgb = [213, 217, 228];
const GRID_EDGE: Rgb = [58, 68, 104];
const PAPER: Rgb = [255, 255, 255];
const LEGEND_PAPER: Rgb = [247, 248, 252];

function hexToRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function contrastInk(hex: string): Rgb {
  const [red, green, blue] = hexToRgb(hex);
  const luminance = 0.299 * red + 0.587 * green + 0.114 * blue;
  return luminance > 168 ? INK : [255, 255, 255];
}

function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/œ/g, "oe")
    .replace(/Œ/g, "oe")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function mysteryPdfFileName(
  drawing: MysteryDrawing,
  sheet: MysterySheet,
  variant: SheetVariant,
): string {
  const suffix = variant === "corrige" ? "-corrige" : "";
  return `coloriage-${slugify(drawing.title)}-${sheet.levelId.toLowerCase()}-${sheet.promptKind}${suffix}.pdf`;
}

function zoneWord(sheet: MysterySheet): string {
  return sheet.simplify === "off" ? "case" : "zone";
}

function instruction(sheet: MysterySheet, variant: SheetVariant): string {
  const place = zoneWord(sheet);
  if (variant === "corrige") {
    return "Voici le dessin terminé, avec les vraies couleurs.";
  }
  const base =
    sheet.promptKind === "symbol"
      ? `Regarde le signe de chaque ${place}, puis colorie avec la couleur de la légende.`
      : sheet.promptKind === "number"
        ? `Regarde le chiffre de chaque ${place}, puis colorie avec la couleur de la légende.`
        : `Calcule chaque ${place}, puis colorie avec la couleur du résultat.`;
  const extras: string[] = [];
  if (sheet.backgroundKey || sheet.cells.some((cell) => cell.role === "background")) {
    extras.push("Le fond blanc ne se colorie pas.");
  }
  if (sheet.outlineBlack && sheet.cells.some((cell) => cell.role === "outline")) {
    extras.push("Les contours noirs sont déjà coloriés.");
  }
  return extras.length > 0 ? `${base} ${extras.join(" ")}` : base;
}

function kindLabel(sheet: MysterySheet): string {
  if (sheet.promptKind === "symbol") return "Couleurs";
  if (sheet.promptKind === "number") return "Chiffres";
  if (sheet.promptKind === "addition") return "Additions";
  if (sheet.promptKind === "subtraction") return "Soustractions";
  return "Multiplications";
}

function legendCaption(entry: LegendEntry, sheet: MysterySheet): string {
  if (sheet.promptKind === "symbol") return entry.colorName;
  return `${entry.result}  ${entry.colorName}`;
}

function strokePolygon(pdf: jsPDF, points: Array<[number, number]>, style: "S" | "F" | "FD") {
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

function drawSymbol(
  pdf: jsPDF,
  id: SymbolId,
  cx: number,
  cy: number,
  size: number,
  style: "S" | "F" | "FD" = "S",
) {
  const radius = size / 2;
  pdf.setLineWidth(Math.max(0.18, size * 0.07));
  pdf.setLineJoin("round");
  pdf.setLineCap("round");

  if (id === "circle") {
    pdf.circle(cx, cy, radius * 0.72, style);
    return;
  }
  if (id === "square") {
    const side = radius * 1.28;
    pdf.rect(cx - side / 2, cy - side / 2, side, side, style);
    return;
  }
  if (id === "triangle") {
    pdf.triangle(
      cx,
      cy - radius * 0.78,
      cx - radius * 0.74,
      cy + radius * 0.62,
      cx + radius * 0.74,
      cy + radius * 0.62,
      style,
    );
    return;
  }
  if (id === "diamond") {
    strokePolygon(
      pdf,
      [
        [cx, cy - radius * 0.82],
        [cx + radius * 0.7, cy],
        [cx, cy + radius * 0.82],
        [cx - radius * 0.7, cy],
      ],
      style,
    );
    return;
  }
  if (id === "star") {
    const points: Array<[number, number]> = [];
    for (let index = 0; index < 10; index += 1) {
      const pointRadius = index % 2 === 0 ? radius * 0.82 : radius * 0.36;
      const angle = -Math.PI / 2 + index * (Math.PI / 5);
      points.push([cx + pointRadius * Math.cos(angle), cy + pointRadius * Math.sin(angle)]);
    }
    strokePolygon(pdf, points, style);
    return;
  }
  if (id === "plus") {
    const arm = radius * 0.28;
    const reach = radius * 0.78;
    pdf.rect(cx - arm, cy - reach, arm * 2, reach * 2, style);
    pdf.rect(cx - reach, cy - arm, reach * 2, arm * 2, style);
    return;
  }
  if (id === "drop") {
    pdf.circle(cx, cy - radius * 0.18, radius * 0.42, style);
    pdf.triangle(
      cx - radius * 0.4,
      cy - radius * 0.08,
      cx + radius * 0.4,
      cy - radius * 0.08,
      cx,
      cy + radius * 0.82,
      style,
    );
    return;
  }

  pdf.circle(cx - radius * 0.24, cy - radius * 0.16, radius * 0.34, style);
  pdf.circle(cx + radius * 0.24, cy - radius * 0.16, radius * 0.34, style);
  pdf.triangle(
    cx - radius * 0.58,
    cy - radius * 0.02,
    cx + radius * 0.58,
    cy - radius * 0.02,
    cx,
    cy + radius * 0.7,
    style,
  );
}

function fontFittingLines(
  pdf: jsPDF,
  lines: readonly string[],
  boxW: number,
  boxH: number,
): number {
  pdf.setFont("helvetica", "bold");
  let size = MAX_LABEL_PT;
  const fits = (fontPt: number) => {
    pdf.setFontSize(fontPt);
    const widthOk = lines.every((line) => pdf.getTextWidth(line) <= boxW);
    return widthOk && lines.length * lineBoxMm(fontPt) <= boxH;
  };
  if (fits(size)) return size;
  while (size > 2) {
    size = Math.round((size - 0.2) * 10) / 10;
    if (fits(size)) return size;
  }
  return 2;
}

type Layout = {
  margin: number;
  cell: number;
  gridX: number;
  gridY: number;
  gridW: number;
  gridH: number;
  legendTop: number;
  legendH: number;
  legendCols: number;
};

function layoutSheet(sheet: MysterySheet): Layout {
  const legend = legendBlockMm(sheet.legend.length);
  const cell = gridCellMm(sheet.cols, sheet.rows, sheet.cellSize, sheet.legend.length);
  const gridW = cell * sheet.cols;
  const gridH = cell * sheet.rows;
  return {
    margin: COLOR_MARGIN,
    cell,
    gridX: (PAGE_W - gridW) / 2,
    gridY: COLOR_HEADER,
    gridW,
    gridH,
    legendTop: COLOR_HEADER + gridH + COLOR_GAP,
    legendH: legend.height,
    legendCols: legend.cols,
  };
}

function zoneFill(role: CellRole, hex: string, colored: boolean): Rgb {
  if (role === "background") return PAPER;
  if (role === "outline" || colored) return hexToRgb(hex);
  return PAPER;
}

function drawPixelZones(
  pdf: jsPDF,
  sheet: MysterySheet,
  layout: Layout,
  colorByKey: Map<string, string>,
  colored: boolean,
) {
  const byPosition = new Map(sheet.cells.map((cell) => [`${cell.row}:${cell.col}`, cell]));
  const neighbor = (row: number, col: number) => byPosition.get(`${row}:${col}`);
  const zoneEdge = (row: number, col: number, otherRow: number, otherCol: number) =>
    shouldDrawZoneEdge(byPosition.get(`${row}:${col}`), neighbor(otherRow, otherCol));

  for (const cell of sheet.cells) {
    const x = layout.gridX + cell.col * layout.cell;
    const y = layout.gridY + cell.row * layout.cell;
    const hex = colorByKey.get(cell.colorKey) ?? "#FFFFFF";
    pdf.setFillColor(...zoneFill(cell.role, hex, colored));
    pdf.rect(x, y, layout.cell, layout.cell, "F");
  }

  pdf.setDrawColor(...GRID_LIGHT);
  pdf.setLineWidth(0.12);
  for (const cell of sheet.cells) {
    if (!shouldDrawLightGrid(cell.role, sheet.lightGrid)) continue;
    const x = layout.gridX + cell.col * layout.cell;
    const y = layout.gridY + cell.row * layout.cell;
    pdf.rect(x, y, layout.cell, layout.cell, "S");
  }

  pdf.setDrawColor(...GRID_EDGE);
  pdf.setLineWidth(0.32);
  for (const cell of sheet.cells) {
    const x = layout.gridX + cell.col * layout.cell;
    const y = layout.gridY + cell.row * layout.cell;
    if (zoneEdge(cell.row, cell.col, cell.row - 1, cell.col)) {
      pdf.line(x, y, x + layout.cell, y);
    }
    if (zoneEdge(cell.row, cell.col, cell.row, cell.col - 1)) {
      pdf.line(x, y, x, y + layout.cell);
    }
    if (zoneEdge(cell.row, cell.col, cell.row, cell.col + 1)) {
      pdf.line(x + layout.cell, y, x + layout.cell, y + layout.cell);
    }
    if (zoneEdge(cell.row, cell.col, cell.row + 1, cell.col)) {
      pdf.line(x, y + layout.cell, x + layout.cell, y + layout.cell);
    }
  }
}

export function buildMysteryPdf(
  drawing: MysteryDrawing,
  sheet: MysterySheet,
  variant: SheetVariant,
  levelLabel?: string,
  studentInstruction?: string,
): ArrayBuffer {
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const level = getLevel(sheet.levelId);
  const colored = variant === "corrige";
  const layout = layoutSheet(sheet);
  const colorByKey = new Map(drawing.palette.map((color) => [color.key, color.hex]));

  pdf.setFillColor(...PAPER);
  pdf.rect(0, 0, PAGE_W, PAGE_H, "F");

  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.4);
  pdf.rect(8, 8, PAGE_W - 16, PAGE_H - 16);

  pdf.setTextColor(...INK);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(16);
  const title = colored ? "Corrigé du coloriage" : "Coloriage mystère";
  pdf.text(title, layout.margin, 16);

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(11);
  const shownLevel = levelLabel ?? level.label;
  pdf.text(`${drawing.title}. ${shownLevel}. ${kindLabel(sheet)}.`, layout.margin, 22);

  if (!colored) {
    pdf.setFontSize(11);
    pdf.text("Prénom : ....................................", PAGE_W - layout.margin, 16, {
      align: "right",
    });
  }

  const shownInstruction =
    variant === "eleve" && studentInstruction ? studentInstruction : instruction(sheet, variant);
  const lines = pdf.splitTextToSize(shownInstruction, PAGE_W - layout.margin * 2);
  pdf.setFontSize(10);
  pdf.text(lines, layout.margin, 28);

  drawPixelZones(pdf, sheet, layout, colorByKey, colored);

  for (const cell of sheet.cells) {
    if (colored) continue;
    if (!cell.anchor) continue;
    const x = layout.gridX + cell.col * layout.cell;
    const y = layout.gridY + cell.row * layout.cell;
    const hex = colorByKey.get(cell.colorKey) ?? "#FFFFFF";
    const originX = x - cell.boxLeft * layout.cell;
    const originY = y - cell.boxUp * layout.cell;
    const rectW = cell.spanW * layout.cell;
    const rectH = cell.spanH * layout.cell;
    const box = labelBoxMm(cell.spanW, cell.spanH, layout.cell);

    if (cell.symbol && sheet.promptKind === "symbol") {
      const ink = colored ? contrastInk(hex) : INK;
      pdf.setDrawColor(...ink);
      pdf.setFillColor(...ink);
      drawSymbol(
        pdf,
        cell.symbol,
        originX + rectW / 2,
        originY + rectH / 2,
        Math.min(box.width, box.height) * 0.58,
        "S",
      );
      continue;
    }

    const lines = cell.labelLines.length > 0 ? cell.labelLines : cell.label ? [cell.label] : [];
    if (lines.length === 0) continue;
    const ink = colored ? contrastInk(hex) : INK;
    pdf.setTextColor(...ink);
    const size = fontFittingLines(pdf, lines, box.width, box.height);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(size);
    const gap = lineBoxMm(size);
    const total = lines.length * gap;
    let cursor = originY + rectH / 2 - total / 2 + gap / 2;
    for (const line of lines) {
      pdf.text(line, originX + rectW / 2, cursor, { align: "center", baseline: "middle" });
      cursor += gap;
    }
  }

  const legendX = layout.margin;
  const legendW = PAGE_W - layout.margin * 2;
  pdf.setFillColor(...LEGEND_PAPER);
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.35);
  pdf.roundedRect(legendX, layout.legendTop, legendW, layout.legendH, 2, 2, "FD");

  const inner = 4;
  const legendWidth = (legendW - inner * 2) / layout.legendCols;
  sheet.legend.forEach((entry, index) => {
    const column = index % layout.legendCols;
    const row = Math.floor(index / layout.legendCols);
    const x = legendX + inner + column * legendWidth;
    const y = layout.legendTop + 4 + row * 12;
    const swatch = 8;

    pdf.setFillColor(...hexToRgb(entry.hex));
    pdf.setDrawColor(...INK);
    pdf.setLineWidth(0.3);
    pdf.roundedRect(x, y, swatch, swatch, 1.2, 1.2, "FD");

    let textX = x + swatch + 2;
    if (sheet.promptKind === "symbol" && entry.symbol) {
      pdf.setDrawColor(...INK);
      pdf.setFillColor(...INK);
      drawSymbol(pdf, entry.symbol, x + swatch + 6, y + swatch / 2, 6.2, "S");
      textX = x + swatch + 10;
    }

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11);
    pdf.setTextColor(...INK);
    pdf.text(legendCaption(entry, sheet), textX, y + 5.6);
  });

  pdf.setFontSize(8);
  pdf.setTextColor(90, 98, 120);
  pdf.text(levelLabel ? `Usako School · ${levelLabel}` : "Usako School", PAGE_W / 2, PAGE_H - 13, {
    align: "center",
    baseline: "top",
  });

  return pdf.output("arraybuffer");
}
