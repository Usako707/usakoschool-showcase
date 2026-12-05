import type { CellSizeId, Operation } from "@/lib/coloriages/types";
import { widestRect, type ZonePlan, type ZoneRect } from "@/lib/coloriages/zones";

const PAGE_W = 210;
const PAGE_H = 297;
const PT_TO_MM = 25.4 / 72;
const LABEL_INSET_MM = 1.05;

const WIDTH_AT_10PT: Record<string, number> = {
  "0": 1.94,
  "1": 1.94,
  "2": 1.94,
  "3": 1.94,
  "4": 1.94,
  "5": 1.94,
  "6": 1.94,
  "7": 1.94,
  "8": 1.94,
  "9": 1.94,
  " ": 0.988,
  "+": 2.046,
  "-": 1.164,
  "×": 1.976,
};

export const MIN_LABEL_PT = 7;
export const MIN_LABEL_PT_PS = 9;
/** Plafond unique, pour éviter des calculs géants à côté de tout petits. */
export const MAX_LABEL_PT = 9;

export type LabelFit = {
  lines: string[];
  fontPt: number;
  fitsAtMinimum: boolean;
};

export type LabelLayout = ZoneRect & {
  lines: string[];
};

const NEIGHBORS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export const COLOR_MARGIN = 10;
export const COLOR_HEADER = 36;
export const COLOR_GAP = 4;
export const COLOR_FOOTER = 20;

export function legendBlockMm(legendCount: number): { cols: number; height: number } {
  const count = Math.max(legendCount, 1);
  const cols = count <= 4 ? count : 4;
  const rows = Math.ceil(count / cols);
  return { cols, height: 8 + rows * 12 };
}

export function gridCellMm(
  cols: number,
  rows: number,
  cellSize: CellSizeId,
  legendCount: number,
): number {
  const legend = legendBlockMm(legendCount);
  const maxW = PAGE_W - COLOR_MARGIN * 2;
  const maxH = PAGE_H - COLOR_HEADER - COLOR_GAP - legend.height - COLOR_FOOTER;
  const fit = Math.min(maxW / Math.max(cols, 1), maxH / Math.max(rows, 1));
  const cap = cellSize === "s" ? 9 : cellSize === "m" ? 14 : 22;
  return Math.min(cap, fit);
}

export function labelBoxMm(spanW: number, spanH: number, cellMm: number) {
  return {
    width: Math.max(1, spanW * cellMm - LABEL_INSET_MM * 2),
    height: Math.max(1, spanH * cellMm - LABEL_INSET_MM * 2),
  };
}

export function textWidthMm(text: string, fontPt: number): number {
  let width = 0;
  for (const char of text) {
    width += WIDTH_AT_10PT[char] ?? 2.1;
  }
  return (width * fontPt) / 10;
}

export function lineBoxMm(fontPt: number): number {
  return fontPt * PT_TO_MM * 1.22;
}

export function labelLineChoices(label: string): string[][] {
  const choices: string[][] = [[label]];
  for (const operator of [" × ", " + ", " - "]) {
    const index = label.indexOf(operator);
    if (index <= 0) continue;
    const left = label.slice(0, index);
    const right = label.slice(index + operator.length);
    const symbol = operator.trim();
    choices.push([`${left} ${symbol}`, right]);
    choices.push([left, `${symbol} ${right}`]);
  }
  return choices;
}

function linesFit(lines: string[], fontPt: number, boxW: number, boxH: number): boolean {
  const widest = Math.max(...lines.map((line) => textWidthMm(line, fontPt)));
  return widest <= boxW + 0.02 && lines.length * lineBoxMm(fontPt) <= boxH + 0.02;
}

function largestFit(
  lines: string[],
  boxW: number,
  boxH: number,
  floorPt: number,
  maxPt: number,
): number | null {
  let size = maxPt;
  if (linesFit(lines, size, boxW, boxH)) return size;
  while (size - 0.2 > floorPt) {
    size = Math.round((size - 0.2) * 10) / 10;
    if (linesFit(lines, size, boxW, boxH)) return size;
  }
  if (linesFit(lines, floorPt, boxW, boxH)) return floorPt;
  return null;
}

export function fitLabelText(
  label: string,
  boxW: number,
  boxH: number,
  minPt: number,
  maxPt = MAX_LABEL_PT,
): LabelFit {
  const one = largestFit([label], boxW, boxH, minPt, maxPt);
  if (one !== null) {
    return { lines: [label], fontPt: one, fitsAtMinimum: true };
  }

  let best: { lines: string[]; fontPt: number } | null = null;
  for (const lines of labelLineChoices(label)) {
    if (lines.length < 2) continue;
    const size = largestFit(lines, boxW, boxH, minPt, maxPt);
    if (size === null) continue;
    if (!best || size > best.fontPt) best = { lines, fontPt: size };
  }
  if (best) {
    return { lines: best.lines, fontPt: best.fontPt, fitsAtMinimum: true };
  }

  let shrunk: LabelFit | null = null;
  for (const lines of labelLineChoices(label)) {
    const size = largestFit(lines, boxW, boxH, 2, minPt);
    if (size === null) continue;
    if (
      !shrunk ||
      size > shrunk.fontPt ||
      (size === shrunk.fontPt && lines.length < shrunk.lines.length)
    ) {
      shrunk = { lines, fontPt: size, fitsAtMinimum: false };
    }
  }
  return shrunk ?? { lines: [label], fontPt: 2, fitsAtMinimum: false };
}

function zoneNeighbors(
  zoneId: number[][],
  id: number,
  cells: Array<{ row: number; col: number }>,
  rows: readonly string[],
): number[] {
  const found = new Set<number>();
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  for (const cell of cells) {
    const colorKey = rows[cell.row]?.[cell.col] ?? "";
    for (const [rowOffset, colOffset] of NEIGHBORS) {
      const nearRow = cell.row + rowOffset;
      const nearCol = cell.col + colOffset;
      if (nearRow < 0 || nearCol < 0 || nearRow >= height || nearCol >= width) continue;
      const nearZone = zoneId[nearRow]?.[nearCol];
      if (nearZone === undefined || nearZone === id) continue;
      if ((rows[nearRow]?.[nearCol] ?? "") !== colorKey) continue;
      found.add(nearZone);
    }
  }
  return [...found];
}

export function placeZoneLabels(input: {
  plan: ZonePlan;
  rows: readonly string[];
  labelByZone: Map<number, string>;
  operationByZone: Map<number, Operation>;
  cellMm: number;
  minPt: number;
  paintableKeys: Set<string>;
}): {
  plan: ZonePlan;
  labelByZone: Map<number, string>;
  operationByZone: Map<number, Operation>;
  layoutByZone: Map<number, LabelLayout>;
} {
  const height = input.rows.length;
  const width = input.rows[0]?.length ?? 0;
  const zoneId = input.plan.zoneId.map((row) => row.slice());
  const groups = new Map<number, Array<{ row: number; col: number }>>();
  for (const anchor of input.plan.anchors) {
    groups.set(
      anchor.id,
      anchor.cells.map((cell) => ({ row: cell.row, col: cell.col })),
    );
  }
  const labels = new Map(input.labelByZone);
  const operations = new Map(input.operationByZone);

  const fits = (id: number) => {
    const label = labels.get(id);
    const cells = groups.get(id);
    if (!label || !cells || cells.length === 0) return true;
    const rect = widestRect(zoneId, id, cells, height, width);
    const box = labelBoxMm(rect.spanW, rect.spanH, input.cellMm);
    return fitLabelText(label, box.width, box.height, input.minPt).fitsAtMinimum;
  };

  let guard = groups.size + 1;
  while (guard > 0) {
    guard -= 1;
    let merged = false;
    for (const id of [...groups.keys()]) {
      if (!groups.has(id) || fits(id)) continue;
      const cells = groups.get(id);
      if (!cells) continue;
      const nearIds = zoneNeighbors(zoneId, id, cells, input.rows).filter((nearId) =>
        groups.has(nearId),
      );
      if (nearIds.length === 0) continue;

      let bestNear = nearIds[0];
      let bestWidth = -1;
      for (const nearId of nearIds) {
        const nearCells = groups.get(nearId) ?? [];
        const rect = widestRect(zoneId, nearId, nearCells, height, width);
        if (rect.spanW > bestWidth) {
          bestWidth = rect.spanW;
          bestNear = nearId;
        }
      }

      const target = groups.get(bestNear);
      if (!target) continue;
      for (const cell of cells) {
        zoneId[cell.row][cell.col] = bestNear;
        target.push(cell);
      }
      groups.delete(id);

      const kept = labels.get(bestNear) ?? "";
      const incoming = labels.get(id) ?? "";
      const rect = widestRect(zoneId, bestNear, target, height, width);
      const box = labelBoxMm(rect.spanW, rect.spanH, input.cellMm);
      const keptFits = kept
        ? fitLabelText(kept, box.width, box.height, input.minPt).fitsAtMinimum
        : false;
      const incomingFits = incoming
        ? fitLabelText(incoming, box.width, box.height, input.minPt).fitsAtMinimum
        : false;
      if (
        incoming &&
        (!kept ||
          (!keptFits && (incomingFits || textWidthMm(incoming, 10) < textWidthMm(kept, 10))))
      ) {
        labels.set(bestNear, incoming);
        const operation = operations.get(id);
        if (operation) operations.set(bestNear, operation);
      }
      labels.delete(id);
      operations.delete(id);
      merged = true;
      break;
    }
    if (!merged) break;
  }

  const layoutByZone = new Map<number, LabelLayout>();
  const anchors = [];
  for (const [id, cells] of groups) {
    const rect = widestRect(zoneId, id, cells, height, width);
    const colorKey = input.rows[rect.row]?.[rect.col] ?? "";
    anchors.push({
      id,
      row: rect.row,
      col: rect.col,
      spanW: rect.spanW,
      spanH: rect.spanH,
      colorKey,
      cells,
    });
    if (!input.paintableKeys.has(colorKey)) continue;
    const label = labels.get(id) ?? "";
    const box = labelBoxMm(rect.spanW, rect.spanH, input.cellMm);
    const fit = label
      ? fitLabelText(label, box.width, box.height, input.minPt)
      : { lines: [] as string[], fontPt: input.minPt, fitsAtMinimum: true };
    layoutByZone.set(id, { ...rect, lines: fit.lines });
  }

  anchors.sort((left, right) => left.row - right.row || left.col - right.col);
  return {
    plan: { zoneId, anchors },
    labelByZone: labels,
    operationByZone: operations,
    layoutByZone,
  };
}

export function labelFontPx(
  lines: readonly string[],
  boxW: number,
  boxH: number,
  minPx: number,
  maxPx: number,
  measure: (text: string, fontPx: number) => number = (text, fontPx) =>
    textWidthMm(text, (fontPx * 72) / 96) * (96 / 25.4),
): number {
  if (lines.length === 0) return minPx;
  const fitsAt = (size: number) =>
    lines.every((line) => measure(line, size) <= boxW) && lines.length * size * 1.22 <= boxH;
  let size = maxPx;
  if (fitsAt(size)) return size;
  while (size > 2) {
    size = Math.round((size - 0.25) * 100) / 100;
    if (fitsAt(size)) return size;
  }
  return 2;
}
