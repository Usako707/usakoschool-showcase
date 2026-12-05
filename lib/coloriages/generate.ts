import { isDrawingUnlocked, type TeacherColoriageEntitlements } from "@/lib/coloriages/access";
import { drawingEdge } from "@/lib/coloriages/drawings";
import { getLevel, isOperationKind, levelRank, minimumLevelForEdge } from "@/lib/coloriages/levels";
import type { LevelDefinition } from "@/lib/coloriages/levels";
import { createRng, pickOne, shuffle, type Rng } from "@/lib/coloriages/rng";
import { COLORIAGE_SYMBOLS } from "@/lib/coloriages/symbols";
import {
  ColoriageError,
  type CellRole,
  type CellSizeId,
  type LegendEntry,
  type LevelId,
  type MysteryDrawing,
  type MysterySheet,
  type Operation,
  type OperationKind,
  type PaletteColor,
  type PromptKind,
  type SheetCell,
  type SimplifyMode,
  type SymbolId,
} from "@/lib/coloriages/types";
import {
  fitLabelText,
  gridCellMm,
  labelBoxMm,
  MIN_LABEL_PT,
  MIN_LABEL_PT_PS,
  placeZoneLabels,
  textWidthMm,
} from "@/lib/coloriages/label-fit";
import { disambiguateColorNames, nearestColorName } from "@/lib/coloriages/pixel-secret";
import {
  buildZones,
  chooseBackgroundKey,
  isNearBlack,
  mergeThinZones,
} from "@/lib/coloriages/zones";

export type GenerateSheetInput = {
  drawing: MysteryDrawing;
  levelId: LevelId;
  promptKind: PromptKind;
  seed: number;
  simplify?: SimplifyMode;
  cellSize?: CellSizeId;
  /** Absent : détection automatique. null : aucun fond supplémentaire (le blanc reste non coloriable). */
  backgroundKey?: string | null;
  /** Absent : les contours noirs sont déjà coloriés. */
  outlineBlack?: boolean;
  /** Absent : la grille gris clair est tracée dans les zones. */
  lightGrid?: boolean;
  entitlements?: TeacherColoriageEntitlements;
};

function range(min: number, max: number): number[] {
  const values: number[] = [];
  for (let value = min; value <= max; value += 1) {
    values.push(value);
  }
  return values;
}

export function additionPairs(result: number, maxOperand: number): Array<[number, number]> {
  const pairs: Array<[number, number]> = [];
  const start = result >= 2 ? 1 : 0;
  const end = result >= 2 ? result - 1 : result;
  for (let left = start; left <= end; left += 1) {
    const right = result - left;
    if (left <= maxOperand && right <= maxOperand && right >= 0) {
      pairs.push([left, right]);
    }
  }
  if (pairs.length === 0) {
    for (let left = 0; left <= result; left += 1) {
      const right = result - left;
      if (left <= maxOperand && right <= maxOperand) {
        pairs.push([left, right]);
      }
    }
  }
  return pairs;
}

export function subtractionPairs(result: number, maxMinuend: number): Array<[number, number]> {
  const pairs: Array<[number, number]> = [];
  const maxRight = maxMinuend - result;
  if (maxRight < 0) {
    return pairs;
  }
  const minRight = maxRight >= 1 ? 1 : 0;
  for (let right = minRight; right <= maxRight; right += 1) {
    const left = result + right;
    if (left >= right && left <= maxMinuend) {
      pairs.push([left, right]);
    }
  }
  return pairs;
}

export function multiplicationPairs(
  result: number,
  tables: readonly number[],
): Array<[number, number]> {
  const allowed = new Set(tables);
  const pairs: Array<[number, number]> = [];
  for (let left = 1; left <= 10; left += 1) {
    if (result % left !== 0) {
      continue;
    }
    const right = result / left;
    if (!Number.isInteger(right) || right < 1 || right > 10) {
      continue;
    }
    if (allowed.has(left) || allowed.has(right)) {
      pairs.push([left, right]);
    }
  }
  return pairs;
}

export function possibleProducts(tables: readonly number[]): number[] {
  const products = new Set<number>();
  for (const table of tables) {
    for (let factor = 1; factor <= 10; factor += 1) {
      products.add(table * factor);
    }
  }
  return [...products].sort((left, right) => left - right);
}

function resultPool(level: LevelDefinition, kind: OperationKind): number[] {
  if (kind === "addition") {
    return range(level.addition.minResult, level.addition.maxResult);
  }
  if (kind === "subtraction") {
    return range(level.subtraction.minResult, level.subtraction.maxResult);
  }
  return possibleProducts(level.multiplication.tables);
}

type Pair = [number, number];

function pairsFor(kind: OperationKind, result: number, level: LevelDefinition): Pair[] {
  if (kind === "addition") {
    return additionPairs(result, level.addition.maxOperand);
  }
  if (kind === "subtraction") {
    return subtractionPairs(result, level.subtraction.maxMinuend);
  }
  return multiplicationPairs(result, level.multiplication.tables);
}

const MIN_VARIETY = 4;

function colorCounts(drawing: MysteryDrawing): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of drawing.rows) {
    for (const key of row) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

export function formatPrompt(operation: Operation): string {
  if (operation.kind === "addition") {
    return `${operation.left} + ${operation.right}`;
  }
  if (operation.kind === "subtraction") {
    return `${operation.left} - ${operation.right}`;
  }
  return `${operation.left} × ${operation.right}`;
}

/** Le calcul le plus large de ce niveau, pour choisir une taille qui tient dans une case. */
function widestOperationLabel(kind: OperationKind, level: LevelDefinition): string {
  let widest = "0";
  let width = 0;
  for (const result of resultPool(level, kind)) {
    for (const [left, right] of pairsFor(kind, result, level)) {
      const label = formatPrompt({ kind, left, right, result });
      const next = textWidthMm(label, 10);
      if (next > width) {
        width = next;
        widest = label;
      }
    }
  }
  return widest;
}

function pointSizeForCell(
  promptKind: PromptKind,
  level: LevelDefinition,
  levelId: LevelId,
  cellMm: number,
  simplify: SimplifyMode,
): number {
  const preferred = levelId === "PS" ? MIN_LABEL_PT_PS : MIN_LABEL_PT;
  if (!isOperationKind(promptKind) || simplify !== "off") return preferred;
  const box = labelBoxMm(1, 1, cellMm);
  const fitted = fitLabelText(
    widestOperationLabel(promptKind, level),
    box.width,
    box.height,
    4,
    preferred,
  );
  if (fitted.fontPt >= preferred) return preferred;
  return Math.max(4, Math.round(fitted.fontPt * 10) / 10);
}

function assignResults(
  colors: readonly PaletteColor[],
  counts: Map<string, number>,
  level: LevelDefinition,
  kind: OperationKind,
  rng: Rng,
): Map<string, number> {
  const varietyOf = (result: number) => pairsFor(kind, result, level).length;
  const pool = resultPool(level, kind).filter((result) => varietyOf(result) > 0);

  if (pool.length < colors.length) {
    throw new ColoriageError("Pas assez de résultats pour ce dessin et ce niveau.");
  }

  const rich = pool.filter((result) => varietyOf(result) >= MIN_VARIETY);
  const bySize = colors
    .slice()
    .sort(
      (left, right) =>
        (counts.get(right.key) ?? 0) - (counts.get(left.key) ?? 0) ||
        left.key.localeCompare(right.key),
    );

  const assignment = new Map<string, number>();
  if (rich.length >= colors.length) {
    const chosen = shuffle(rich, rng).slice(0, colors.length);
    shuffle(bySize, rng).forEach((color, index) => {
      assignment.set(color.key, chosen[index]);
    });
    return assignment;
  }

  const extras = pool
    .filter((result) => varietyOf(result) < MIN_VARIETY)
    .sort((left, right) => varietyOf(right) - varietyOf(left) || left - right)
    .slice(0, colors.length - rich.length);
  const richOrder = shuffle(rich, rng);
  bySize.forEach((color, index) => {
    const result = index < richOrder.length ? richOrder[index] : extras[index - richOrder.length];
    assignment.set(color.key, result);
  });
  return assignment;
}

function isUnpaintableWhite(color: PaletteColor): boolean {
  return color.name === "blanc" || nearestColorName(color.hex) === "blanc";
}

function drawingFitsLevel(drawing: MysteryDrawing, level: LevelDefinition): boolean {
  const edge = drawingEdge(drawing);
  if (levelRank(level.id) < levelRank(minimumLevelForEdge(edge))) return false;
  return (
    drawing.palette.length <= level.maxColors && edge <= level.maxEdge && edge >= level.minEdge
  );
}

export function isDrawingOffered(
  drawing: MysteryDrawing,
  levelId: LevelId,
  entitlements?: TeacherColoriageEntitlements,
): boolean {
  if (!isDrawingUnlocked(drawing, entitlements)) {
    return false;
  }
  const level = getLevel(levelId);
  return drawingFitsLevel(drawing, level);
}

export type DrawingAvailability = "available" | "too-detailed" | "premium";

export function drawingAvailability(
  drawing: MysteryDrawing,
  levelId: LevelId,
  entitlements?: TeacherColoriageEntitlements,
): DrawingAvailability {
  if (!isDrawingUnlocked(drawing, entitlements)) {
    return "premium";
  }
  return isDrawingOffered(drawing, levelId, entitlements) ? "available" : "too-detailed";
}

export function drawingsForLevel(
  drawings: readonly MysteryDrawing[],
  levelId: LevelId,
  entitlements?: TeacherColoriageEntitlements,
): MysteryDrawing[] {
  return drawings.filter((item) => isDrawingOffered(item, levelId, entitlements));
}

export function generateMysterySheet(input: GenerateSheetInput): MysterySheet {
  const { drawing, levelId, promptKind, seed } = input;
  const simplify = input.simplify ?? "off";
  const cellSize = input.cellSize ?? "m";
  const outlineBlack = input.outlineBlack ?? true;
  const lightGrid = input.lightGrid ?? true;
  const level = getLevel(levelId);
  const detected = chooseBackgroundKey(drawing.rows, drawing.palette);
  const requested = input.backgroundKey === undefined ? detected : input.backgroundKey;
  const requestedKey =
    requested && drawing.palette.some((color) => color.key === requested) ? requested : null;

  const roleByKey = new Map<string, CellRole>();
  for (const color of drawing.palette) {
    if (isUnpaintableWhite(color)) {
      roleByKey.set(color.key, "background");
    } else if (requestedKey && color.key === requestedKey) {
      roleByKey.set(color.key, "background");
    } else if (outlineBlack && isNearBlack(color.hex)) {
      roleByKey.set(color.key, "outline");
    } else {
      roleByKey.set(color.key, "paint");
    }
  }
  const backgroundKey =
    drawing.palette.find(
      (color) => roleByKey.get(color.key) === "background" && isUnpaintableWhite(color),
    )?.key ??
    drawing.palette.find((color) => roleByKey.get(color.key) === "background")?.key ??
    null;
  const paintable = drawing.palette.filter((color) => roleByKey.get(color.key) === "paint");

  if (!isDrawingUnlocked(drawing, input.entitlements)) {
    throw new ColoriageError("Ce dessin n'est pas encore disponible.");
  }
  if (paintable.length === 0) {
    throw new ColoriageError("Il ne reste aucune couleur à colorier.");
  }
  if (promptKind === "symbol" && paintable.length > COLORIAGE_SYMBOLS.length) {
    throw new ColoriageError("Il y a trop de couleurs pour les symboles.");
  }
  if (
    promptKind === "number" &&
    (paintable.length > level.numberMax || paintable.length < level.numberMin)
  ) {
    throw new ColoriageError("Il y a trop de couleurs pour les chiffres de ce niveau.");
  }

  const rng = createRng(seed);
  const resultByColor = new Map<string, number>();
  const symbolByColor = new Map<string, SymbolId>();
  const pairsByColor = new Map<string, Pair[]>();

  if (promptKind === "number") {
    paintable.forEach((color, index) => {
      resultByColor.set(color.key, index + 1);
    });
  } else if (promptKind === "symbol") {
    paintable.forEach((color, index) => {
      symbolByColor.set(color.key, COLORIAGE_SYMBOLS[index].id);
    });
  } else if (isOperationKind(promptKind)) {
    for (const [key, result] of assignResults(
      paintable,
      colorCounts(drawing),
      level,
      promptKind,
      rng,
    )) {
      resultByColor.set(key, result);
      const pairs = pairsFor(promptKind, result, level);
      if (pairs.length === 0) {
        throw new ColoriageError("Impossible de préparer un calcul pour cette couleur.");
      }
      pairsByColor.set(key, pairs);
    }
  }

  const built = buildZones(drawing.rows, simplify);
  const zoned =
    levelId === "PS" && simplify !== "off" ? mergeThinZones(built, drawing.rows) : built;
  const labelByZone = new Map<number, string>();
  const operationByZone = new Map<number, Operation>();
  const usage = new Map<string, number>();

  zoned.anchors.forEach((anchor) => {
    if (roleByKey.get(anchor.colorKey) !== "paint") return;
    const zone = anchor.id;
    const colorKey = anchor.colorKey;
    const result = resultByColor.get(colorKey) ?? null;
    if (!isOperationKind(promptKind)) {
      if (promptKind === "number") {
        labelByZone.set(zone, String(result));
      }
      return;
    }
    if (result === null) {
      throw new ColoriageError("Une couleur n'a pas de résultat.");
    }
    const pairs = pairsByColor.get(colorKey) ?? [];
    const forbidden = new Set<string>();
    for (const cell of anchor.cells) {
      for (const [rowOffset, colOffset] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nearRow = cell.row + rowOffset;
        const nearCol = cell.col + colOffset;
        const nearZone = zoned.zoneId[nearRow]?.[nearCol];
        if (nearZone === undefined || nearZone === zone) continue;
        if ((drawing.rows[nearRow]?.[nearCol] ?? "") !== colorKey) continue;
        const nearLabel = labelByZone.get(nearZone);
        if (nearLabel) forbidden.add(nearLabel);
      }
    }
    let pool = pairs.filter(
      (pair) =>
        !forbidden.has(formatPrompt({ kind: promptKind, left: pair[0], right: pair[1], result })),
    );
    if (pool.length === 0) pool = pairs;
    const useOf = (pair: Pair) => usage.get(`${colorKey}|${pair[0]}|${pair[1]}`) ?? 0;
    const lowest = Math.min(...pool.map((pair) => useOf(pair)));
    const [left, right] = pickOne(
      pool.filter((pair) => useOf(pair) === lowest),
      rng,
    );
    const operation = { kind: promptKind, left, right, result };
    const label = formatPrompt(operation);
    operationByZone.set(zone, operation);
    labelByZone.set(zone, label);
    usage.set(`${colorKey}|${left}|${right}`, useOf([left, right]) + 1);
  });

  const cellMm = gridCellMm(
    drawing.rows[0]?.length ?? 0,
    drawing.rows.length,
    cellSize,
    paintable.length,
  );
  const placed = placeZoneLabels({
    plan: zoned,
    rows: drawing.rows,
    labelByZone,
    operationByZone,
    cellMm,
    minPt: pointSizeForCell(promptKind, level, levelId, cellMm, simplify),
    paintableKeys: new Set(paintable.map((color) => color.key)),
  });
  const cells: SheetCell[] = [];
  drawing.rows.forEach((row, rowIndex) => {
    [...row].forEach((colorKey, colIndex) => {
      const zone = placed.plan.zoneId[rowIndex]?.[colIndex] ?? 0;
      const layout = placed.layoutByZone.get(zone);
      const role = roleByKey.get(colorKey) ?? "paint";
      const isAnchor = role === "paint" && layout?.row === rowIndex && layout?.col === colIndex;
      const result = resultByColor.get(colorKey) ?? null;
      const symbol = symbolByColor.get(colorKey) ?? null;
      cells.push({
        row: rowIndex,
        col: colIndex,
        colorKey,
        label: isAnchor ? (placed.labelByZone.get(zone) ?? "") : "",
        symbol: isAnchor ? symbol : null,
        operation: isAnchor ? (placed.operationByZone.get(zone) ?? null) : null,
        zoneId: zone,
        anchor: isAnchor,
        spanW: isAnchor ? (layout?.spanW ?? 1) : 1,
        spanH: isAnchor ? (layout?.spanH ?? 1) : 1,
        boxLeft: isAnchor ? (layout?.left ?? 0) : 0,
        boxUp: isAnchor ? (layout?.up ?? 0) : 0,
        labelLines: isAnchor ? (layout?.lines ?? []) : [],
        role,
      });
      if (isAnchor && promptKind === "number" && result === null) {
        throw new ColoriageError("Une couleur n'a pas de résultat.");
      }
    });
  });

  const displayNames = disambiguateColorNames(paintable);
  const legend: LegendEntry[] = paintable.map((color) => ({
    colorKey: color.key,
    colorName: displayNames.get(color.key) ?? color.name,
    hex: color.hex,
    result: resultByColor.get(color.key) ?? null,
    symbol: symbolByColor.get(color.key) ?? null,
  }));

  legend.sort((left, right) => {
    if (left.result !== null && right.result !== null) {
      return left.result - right.result;
    }
    return left.colorName.localeCompare(right.colorName, "fr");
  });

  return {
    drawingId: drawing.id,
    levelId,
    promptKind,
    seed,
    rows: drawing.rows.length,
    cols: drawing.rows[0]?.length ?? 0,
    simplify,
    cellSize,
    backgroundKey,
    outlineBlack,
    lightGrid,
    cells,
    legend,
  };
}
