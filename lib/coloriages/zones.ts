import type { SimplifyMode } from "@/lib/coloriages/types";

export type ZoneAnchor = {
  id: number;
  row: number;
  col: number;
  spanW: number;
  spanH: number;
  colorKey: string;
  cells: Array<{ row: number; col: number }>;
};

export type ZonePlan = {
  zoneId: number[][];
  anchors: ZoneAnchor[];
};

const NEIGHBORS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** Au-delà de cette emprise, une région reçoit un chiffre par pavé. */
export const REGION_TILE = 6;

function blockSize(mode: SimplifyMode): number {
  if (mode === "block2") return 2;
  if (mode === "block3") return 3;
  return 0;
}

/**
 * Une grande région (plus de 6×6 cases) est recoupée par pavés,
 * pour garder un chiffre lisible sans quadriller tout le dessin.
 */
function subdivideLargeRegions(
  zoneId: number[][],
  groups: Map<number, Array<{ row: number; col: number }>>,
  nextId: number,
  span: number,
): number {
  const limit = span * span;
  let next = nextId;
  const oversized = [...groups.entries()].filter(([, cells]) => cells.length > limit);
  for (const [id, cells] of oversized) {
    const pending = new Set(cells.map((cell) => `${cell.row}:${cell.col}`));
    const pieces: Array<Array<{ row: number; col: number }>> = [];
    for (const start of cells) {
      const startKey = `${start.row}:${start.col}`;
      if (!pending.has(startKey)) continue;
      const tileRow = Math.floor(start.row / span);
      const tileCol = Math.floor(start.col / span);
      const members: Array<{ row: number; col: number }> = [];
      const stack = [start];
      pending.delete(startKey);
      while (stack.length > 0) {
        const current = stack.pop();
        if (!current) break;
        members.push(current);
        for (const [rowOffset, colOffset] of NEIGHBORS) {
          const nearRow = current.row + rowOffset;
          const nearCol = current.col + colOffset;
          const key = `${nearRow}:${nearCol}`;
          if (!pending.has(key)) continue;
          if (Math.floor(nearRow / span) !== tileRow || Math.floor(nearCol / span) !== tileCol) {
            continue;
          }
          pending.delete(key);
          stack.push({ row: nearRow, col: nearCol });
        }
      }
      pieces.push(members);
    }
    groups.delete(id);
    pieces.forEach((members, index) => {
      const pieceId = index === 0 ? id : next++;
      for (const cell of members) {
        const row = zoneId[cell.row];
        if (row) row[cell.col] = pieceId;
      }
      groups.set(pieceId, members);
    });
  }
  return next;
}

/**
 * Regroupe les pixels.
 * `off` : une case, une zone.
 * `regions` : pixels voisins de la même couleur. Une zone très grande
 * est recoupée, environ toutes les 6 cases.
 * `block2` et `block3` : ces régions sont en plus coupées en blocs.
 */
export function buildZones(rows: readonly string[], mode: SimplifyMode): ZonePlan {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  const zoneId = rows.map((row) => Array.from(row, () => -1));
  const groups = new Map<number, Array<{ row: number; col: number }>>();
  const block = blockSize(mode);
  let next = 0;

  if (mode === "off") {
    for (let row = 0; row < height; row += 1) {
      for (let col = 0; col < width; col += 1) {
        zoneId[row][col] = next;
        groups.set(next, [{ row, col }]);
        next += 1;
      }
    }
  } else {
    for (let row = 0; row < height; row += 1) {
      for (let col = 0; col < width; col += 1) {
        if (zoneId[row][col] !== -1) continue;
        const colorKey = rows[row][col] ?? "";
        const tileRow = block === 0 ? 0 : Math.floor(row / block);
        const tileCol = block === 0 ? 0 : Math.floor(col / block);
        const stack = [{ row, col }];
        const members: Array<{ row: number; col: number }> = [];
        zoneId[row][col] = next;
        while (stack.length > 0) {
          const current = stack.pop();
          if (!current) break;
          members.push(current);
          for (const [rowOffset, colOffset] of NEIGHBORS) {
            const nearRow = current.row + rowOffset;
            const nearCol = current.col + colOffset;
            if (nearRow < 0 || nearCol < 0 || nearRow >= height || nearCol >= width) continue;
            if (zoneId[nearRow][nearCol] !== -1) continue;
            if ((rows[nearRow]?.[nearCol] ?? "") !== colorKey) continue;
            if (block !== 0) {
              if (Math.floor(nearRow / block) !== tileRow) continue;
              if (Math.floor(nearCol / block) !== tileCol) continue;
            }
            zoneId[nearRow][nearCol] = next;
            stack.push({ row: nearRow, col: nearCol });
          }
        }
        groups.set(next, members);
        next += 1;
      }
    }
  }

  if (mode === "regions") {
    next = subdivideLargeRegions(zoneId, groups, next, REGION_TILE);
  }

  const anchors: ZoneAnchor[] = [];
  for (const [id, members] of groups) {
    anchors.push(anchorFromMembers(id, members, zoneId, rows, false));
  }

  anchors.sort((left, right) => left.row - right.row || left.col - right.col);
  return { zoneId, anchors };
}

function spansAt(
  zoneId: number[][],
  id: number,
  row: number,
  col: number,
  height: number,
  width: number,
): { spanW: number; spanH: number } {
  let up = 0;
  let down = 0;
  let left = 0;
  let right = 0;
  while (row - up - 1 >= 0 && zoneId[row - up - 1]?.[col] === id) up += 1;
  while (row + down + 1 < height && zoneId[row + down + 1]?.[col] === id) down += 1;
  while (col - left - 1 >= 0 && zoneId[row]?.[col - left - 1] === id) left += 1;
  while (col + right + 1 < width && zoneId[row]?.[col + right + 1] === id) right += 1;
  return { spanW: left + right + 1, spanH: up + down + 1 };
}

export type ZoneRect = {
  row: number;
  col: number;
  left: number;
  right: number;
  up: number;
  down: number;
  spanW: number;
  spanH: number;
};

function rectangleScore(rect: ZoneRect): number {
  const narrow = Math.min(rect.spanW, rect.spanH);
  return narrow * 1_000_000 + rect.spanW * rect.spanH;
}

/**
 * Plus grand rectangle de la zone qui contient cette case.
 * Le rectangle part de la rangée la plus large, puis monte et descend tant que toute la largeur reste dans la zone.
 */
export function inscribedRect(
  zoneId: number[][],
  id: number,
  row: number,
  col: number,
  height: number,
  width: number,
): ZoneRect {
  let left = 0;
  let right = 0;
  while (col - left - 1 >= 0 && zoneId[row]?.[col - left - 1] === id) left += 1;
  while (col + right + 1 < width && zoneId[row]?.[col + right + 1] === id) right += 1;
  const startCol = col - left;
  const endCol = col + right;
  const rowFits = (nearRow: number) => {
    if (nearRow < 0 || nearRow >= height) return false;
    for (let nearCol = startCol; nearCol <= endCol; nearCol += 1) {
      if (zoneId[nearRow]?.[nearCol] !== id) return false;
    }
    return true;
  };
  let up = 0;
  let down = 0;
  while (rowFits(row - up - 1)) up += 1;
  while (rowFits(row + down + 1)) down += 1;
  const spanW = left + right + 1;
  const spanH = up + down + 1;
  const centerCol = startCol + Math.floor((spanW - 1) / 2);
  const centerRow = row - up + Math.floor((spanH - 1) / 2);
  return {
    row: centerRow,
    col: centerCol,
    left: centerCol - startCol,
    right: endCol - centerCol,
    up: centerRow - (row - up),
    down: row + down - centerRow,
    spanW,
    spanH,
  };
}

export function widestRect(
  zoneId: number[][],
  id: number,
  cells: ReadonlyArray<{ row: number; col: number }>,
  height: number,
  width: number,
): ZoneRect {
  let best = inscribedRect(zoneId, id, cells[0]?.row ?? 0, cells[0]?.col ?? 0, height, width);
  let bestScore = rectangleScore(best);
  for (const cell of cells) {
    const rect = inscribedRect(zoneId, id, cell.row, cell.col, height, width);
    const score = rectangleScore(rect);
    if (score > bestScore) {
      best = rect;
      bestScore = score;
    }
  }
  return best;
}

function anchorFromMembers(
  id: number,
  members: Array<{ row: number; col: number }>,
  zoneId: number[][],
  rows: readonly string[],
  preferWide: boolean,
): ZoneAnchor {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  const meanRow = members.reduce((sum, cell) => sum + cell.row, 0) / members.length;
  const meanCol = members.reduce((sum, cell) => sum + cell.col, 0) / members.length;
  let best = members[0];
  let bestDistance = Number.POSITIVE_INFINITY;
  let bestMinSpan = -1;
  let bestArea = -1;

  for (const cell of members) {
    const distance = (cell.row - meanRow) ** 2 + (cell.col - meanCol) ** 2;
    if (!preferWide) {
      if (distance < bestDistance) {
        best = cell;
        bestDistance = distance;
      }
      continue;
    }
    const span = spansAt(zoneId, id, cell.row, cell.col, height, width);
    const minSpan = Math.min(span.spanW, span.spanH);
    const area = span.spanW * span.spanH;
    if (
      minSpan > bestMinSpan ||
      (minSpan === bestMinSpan && area > bestArea) ||
      (minSpan === bestMinSpan && area === bestArea && distance < bestDistance)
    ) {
      best = cell;
      bestMinSpan = minSpan;
      bestArea = area;
      bestDistance = distance;
    }
  }

  const span = spansAt(zoneId, id, best.row, best.col, height, width);
  return {
    id,
    row: best.row,
    col: best.col,
    spanW: span.spanW,
    spanH: span.spanH,
    colorKey: rows[best.row]?.[best.col] ?? "",
    cells: members,
  };
}

function widestSpan(anchor: ZoneAnchor, zoneId: number[][], height: number, width: number): number {
  let best = 0;
  for (const cell of anchor.cells) {
    const span = spansAt(zoneId, anchor.id, cell.row, cell.col, height, width);
    best = Math.max(best, Math.min(span.spanW, span.spanH));
  }
  return best;
}

export function isNearBlack(hex: string): boolean {
  const value = Number.parseInt(hex.replace("#", ""), 16);
  if (!Number.isFinite(value)) return false;
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return 0.299 * red + 0.587 * green + 0.114 * blue < 40;
}

function luminance(hex: string): number {
  const value = Number.parseInt(hex.replace("#", ""), 16);
  if (!Number.isFinite(value)) return 0;
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return 0.299 * red + 0.587 * green + 0.114 * blue;
}

/**
 * Couleur la plus présente sur le bord. À égalité, la plus claire
 * (le papier blanc plutôt que le trait noir).
 */
export function chooseBackgroundKey(
  rows: readonly string[],
  palette: readonly { key: string; hex: string }[],
): string | null {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  if (height === 0 || width === 0) return null;
  const border = new Map<string, number>();
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      if (row !== 0 && col !== 0 && row !== height - 1 && col !== width - 1) continue;
      const key = rows[row]?.[col] ?? "";
      border.set(key, (border.get(key) ?? 0) + 1);
    }
  }
  let best = 0;
  for (const count of border.values()) best = Math.max(best, count);
  const leaders = [...border.keys()].filter((key) => (border.get(key) ?? 0) === best);
  leaders.sort((left, right) => {
    const leftHex = palette.find((color) => color.key === left)?.hex ?? "#000000";
    const rightHex = palette.find((color) => color.key === right)?.hex ?? "#000000";
    return luminance(rightHex) - luminance(leftHex) || left.localeCompare(right);
  });
  return leaders[0] ?? null;
}

/**
 * Couleur de la plus grande région qui touche le bord de la grille.
 */
export function detectBackgroundKey(rows: readonly string[]): string | null {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  if (height === 0 || width === 0) return null;

  const seen = rows.map((row) => Array.from(row, () => false));
  const onBorder = (row: number, col: number) =>
    row === 0 || col === 0 || row === height - 1 || col === width - 1;

  let bestKey: string | null = null;
  let bestSize = 0;
  let bestBorder = 0;

  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      if (!onBorder(row, col) || seen[row][col]) continue;
      const colorKey = rows[row]?.[col] ?? "";
      const stack = [{ row, col }];
      seen[row][col] = true;
      let size = 0;
      let border = 0;
      while (stack.length > 0) {
        const current = stack.pop();
        if (!current) break;
        size += 1;
        if (onBorder(current.row, current.col)) border += 1;
        for (const [rowOffset, colOffset] of NEIGHBORS) {
          const nearRow = current.row + rowOffset;
          const nearCol = current.col + colOffset;
          if (nearRow < 0 || nearCol < 0 || nearRow >= height || nearCol >= width) continue;
          if (seen[nearRow][nearCol]) continue;
          if ((rows[nearRow]?.[nearCol] ?? "") !== colorKey) continue;
          seen[nearRow][nearCol] = true;
          stack.push({ row: nearRow, col: nearCol });
        }
      }
      if (size > bestSize || (size === bestSize && border > bestBorder)) {
        bestSize = size;
        bestBorder = border;
        bestKey = colorKey;
      }
    }
  }

  return bestKey;
}

/**
 * En petite section, une zone trop fine rejoint la zone voisine de la même couleur.
 * Sinon le chiffre est posé à l'endroit le plus large de la zone.
 */
export function mergeThinZones(plan: ZonePlan, rows: readonly string[], minSpan = 2): ZonePlan {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  const zoneId = plan.zoneId.map((row) => row.slice());
  const groups = new Map<number, Array<{ row: number; col: number }>>();
  for (const anchor of plan.anchors) {
    groups.set(
      anchor.id,
      anchor.cells.map((cell) => ({ row: cell.row, col: cell.col })),
    );
  }

  const snapshot = (id: number) => anchorFromMembers(id, groups.get(id) ?? [], zoneId, rows, true);

  let guard = groups.size + 1;
  while (guard > 0) {
    guard -= 1;
    const thin = [...groups.keys()]
      .map((id) => snapshot(id))
      .filter((anchor) => widestSpan(anchor, zoneId, height, width) < minSpan);
    if (thin.length === 0) break;

    let merged = false;
    for (const anchor of thin) {
      const neighbors = new Set<number>();
      for (const cell of anchor.cells) {
        for (const [rowOffset, colOffset] of NEIGHBORS) {
          const nearRow = cell.row + rowOffset;
          const nearCol = cell.col + colOffset;
          const nearZone = zoneId[nearRow]?.[nearCol];
          if (nearZone === undefined || nearZone === anchor.id) continue;
          if ((rows[nearRow]?.[nearCol] ?? "") !== anchor.colorKey) continue;
          neighbors.add(nearZone);
        }
      }
      if (neighbors.size === 0) continue;

      let bestId = -1;
      let bestScore = -1;
      for (const nearZone of neighbors) {
        const near = snapshot(nearZone);
        const readable = widestSpan(near, zoneId, height, width) >= minSpan ? 1 : 0;
        const score = readable * 1_000_000 + near.cells.length;
        if (score > bestScore) {
          bestScore = score;
          bestId = nearZone;
        }
      }
      const target = groups.get(bestId);
      const source = groups.get(anchor.id);
      if (!target || !source) continue;
      for (const cell of source) {
        zoneId[cell.row][cell.col] = bestId;
        target.push(cell);
      }
      groups.delete(anchor.id);
      merged = true;
      break;
    }
    if (!merged) break;
  }

  const anchors = [...groups.entries()].map(([id, members]) =>
    anchorFromMembers(id, members, zoneId, rows, true),
  );
  anchors.sort((left, right) => left.row - right.row || left.col - right.col);
  return { zoneId, anchors };
}
