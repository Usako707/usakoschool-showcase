import { labelBoxMm, labelFontPx, MAX_LABEL_PT } from "@/lib/coloriages/label-fit";

/** Integer cell size so neighboring cells share an edge, with no leftover pixel. */
export function previewCellPx(containerWidth: number, cols: number, minCell: number): number {
  const columns = Math.max(1, Math.floor(cols));
  const minimum = Math.max(1, Math.floor(minCell));
  if (!(containerWidth > 0)) return minimum;
  const fitted = Math.floor(containerWidth / columns);
  return Math.max(minimum, fitted);
}

export function previewGridSize(cellPx: number, cols: number, rows: number) {
  const cell = Math.max(1, Math.round(cellPx));
  return { cellPx: cell, width: cell * Math.max(0, cols), height: cell * Math.max(0, rows) };
}

export function cellOrigin(col: number, row: number, cellPx: number) {
  return { x: col * cellPx, y: row * cellPx };
}

/** Same zone rectangle as the PDF, in preview pixels. */
export function zoneRectPx(
  col: number,
  row: number,
  boxLeft: number,
  boxUp: number,
  spanW: number,
  spanH: number,
  cellPx: number,
) {
  return {
    x: (col - boxLeft) * cellPx,
    y: (row - boxUp) * cellPx,
    width: spanW * cellPx,
    height: spanH * cellPx,
  };
}

/** Label box scaled from the PDF inset, so the text uses the same fraction of the zone. */
export function labelBoxPx(spanW: number, spanH: number, cellPx: number, cellMm: number) {
  const millimetres = labelBoxMm(spanW, spanH, cellMm);
  const scale = cellPx / Math.max(cellMm, 0.01);
  return {
    width: Math.max(1, millimetres.width * scale),
    height: Math.max(1, millimetres.height * scale),
  };
}

/**
 * Font size for the on-screen label. Starts from the PDF cap scaled to the
 * cell, then shrinks with the real font measure until every line stays inside the box.
 */
export function previewFontPx(
  lines: readonly string[],
  spanW: number,
  spanH: number,
  cellPx: number,
  cellMm: number,
  measure: (text: string, fontPx: number) => number,
): number {
  if (lines.length === 0) return 2;
  const box = labelBoxPx(spanW, spanH, cellPx, cellMm);
  const width = Math.max(1, box.width - 1);
  const height = Math.max(1, box.height);
  const scale = cellPx / Math.max(cellMm, 0.01);
  const maxPx = Math.max(2, MAX_LABEL_PT * (25.4 / 72) * scale);
  let size = labelFontPx(lines, width, height, 2, maxPx, measure);
  const fits = (fontPx: number) =>
    lines.every((line) => measure(line, fontPx) <= width + 0.01) &&
    lines.length * fontPx * 1.22 <= height + 0.01;
  if (fits(size)) return size;
  while (size > 1) {
    size = Math.round((size - 0.25) * 100) / 100;
    if (fits(size)) return size;
  }
  return 1;
}

/** Neighboring cells share an edge, and the last row ends on the grid bottom. */
export function gridTilesWithoutGaps(cols: number, rows: number, cellPx: number): boolean {
  if (!Number.isInteger(cellPx) || cellPx < 1 || cols < 1 || rows < 1) return false;
  const { width, height } = previewGridSize(cellPx, cols, rows);
  if (width !== cols * cellPx || height !== rows * cellPx) return false;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const origin = cellOrigin(col, row, cellPx);
      if (origin.x !== col * cellPx || origin.y !== row * cellPx) return false;
      if (origin.x + cellPx !== cellOrigin(col + 1, row, cellPx).x) return false;
      if (origin.y + cellPx !== cellOrigin(col, row + 1, cellPx).y) return false;
      if (row === rows - 1 && origin.y + cellPx !== height) return false;
      if (col === cols - 1 && origin.x + cellPx !== width) return false;
    }
  }
  return true;
}
