import {
  teacherFicheEntitlements,
  FicheError,
  isTemplateUnlocked,
  type TeacherFicheEntitlements,
} from "@/lib/fiches/access";
import { createRng, derange, shuffle, type Rng } from "@/lib/fiches/rng";
import {
  CUSTOM_MATH_ACCESS,
  resolveCustomMath,
  type CustomMathChoices,
  type ResolvedArray,
  type ResolvedPair,
} from "@/lib/gommettes/custom";
import { gommetteColor } from "@/lib/gommettes/dots";
import { getMathLevel } from "@/lib/gommettes/levels";
import { getMathTemplate, mathInstruction } from "@/lib/gommettes/templates";
import type {
  CutLabel,
  DominoItem,
  LevelDefinition,
  LevelId,
  MathMode,
  MathSheet,
  MathTemplate,
} from "@/lib/gommettes/types";

export type GenerateMathInput = {
  templateId: string;
  levelId: LevelId;
  seed: number;
  entitlements?: TeacherFicheEntitlements;
  custom?: CustomMathChoices;
};

const TARGET = 6;

export function exerciseCount(level: LevelDefinition, mode: MathMode): number {
  if (mode === "tableaux") {
    return TARGET;
  }
  if (mode === "decoupage" && (level.id === "PS" || level.id === "MS")) {
    return level.countMax - level.countMin + 1;
  }
  if (mode === "associer" || mode === "decoupage") {
    const distinct = level.addMax + level.addMax - (level.addMin + level.addMin) + 1;
    return Math.min(TARGET, distinct);
  }
  return TARGET;
}

function variedInts(rng: Rng, min: number, max: number, count: number): number[] {
  if (max < min) {
    throw new FicheError("Intervalle de nombres invalide.");
  }
  const span = max - min + 1;
  const values: number[] = [];
  while (values.length < count) {
    const cycle = shuffle(
      Array.from({ length: span }, (_, index) => min + index),
      rng,
    );
    for (const value of cycle) {
      if (values.length >= count) {
        break;
      }
      if (values.length > 0 && values[values.length - 1] === value && span > 1) {
        continue;
      }
      values.push(value);
    }
    if (span === 1) {
      while (values.length < count) {
        values.push(min);
      }
      break;
    }
  }
  return values;
}

function variedPairs(
  rng: Rng,
  min: number,
  max: number,
  count: number,
  distinctSums: boolean,
): DominoItem[] {
  const pairs: DominoItem[] = [];
  const seen = new Set<string>();
  const sums = new Set<number>();
  let guard = 0;
  while (pairs.length < count && guard < 500) {
    guard += 1;
    const left = min + Math.floor(rng() * (max - min + 1));
    const right = min + Math.floor(rng() * (max - min + 1));
    const sum = left + right;
    const key = `${left}+${right}`;
    if (seen.has(key)) {
      continue;
    }
    if (distinctSums && sums.has(sum)) {
      continue;
    }
    seen.add(key);
    sums.add(sum);
    pairs.push({ left, right, sum });
  }
  if (pairs.length < count) {
    throw new FicheError("Je n'ai pas trouvé assez de calculs différents.");
  }
  return pairs;
}

function variedArrays(rng: Rng, level: LevelDefinition, count: number) {
  if (level.tables.length === 0 || level.colsMax < 2) {
    throw new FicheError("Les tableaux de multiplication commencent au CE1.");
  }
  const items: Array<{ rows: number; cols: number; product: number }> = [];
  const seen = new Set<string>();
  let guard = 0;
  while (items.length < count && guard < 400) {
    guard += 1;
    const rows = level.tables[Math.floor(rng() * level.tables.length)];
    const cols = 2 + Math.floor(rng() * (level.colsMax - 1));
    const key = `${rows}x${cols}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    items.push({ rows, cols, product: rows * cols });
  }
  if (items.length < count) {
    throw new FicheError("Je n'ai pas trouvé assez de multiplications différentes.");
  }
  return items;
}

function codeAt(index: number): string {
  return String.fromCharCode(65 + index);
}

function baseSheet(
  templateId: string,
  access: MathSheet["access"],
  levelId: LevelId,
  seed: number,
  title: string,
  mode: MathMode,
) {
  return {
    templateId,
    access,
    levelId,
    seed,
    title,
    instruction: mathInstruction(mode, "eleve"),
  };
}

export function generateMathSheet(input: GenerateMathInput): MathSheet {
  const template = getMathTemplate(input.templateId);
  const level = getMathLevel(input.levelId);
  const entitlements = input.entitlements ?? teacherFicheEntitlements();
  if (!isTemplateUnlocked(template, entitlements)) {
    throw new FicheError("Ce modèle n'est pas encore disponible.");
  }
  if (!template.levels.includes(level.id)) {
    throw new FicheError("Ce modèle n'est pas proposé à ce niveau.");
  }

  if (input.custom) {
    if (!isTemplateUnlocked({ access: CUSTOM_MATH_ACCESS }, entitlements)) {
      throw new FicheError("Le mode personnalisé n'est pas encore disponible.");
    }
    return buildCustomMathSheet(template, level, input.seed, input.custom);
  }

  const rng = createRng(input.seed);
  const count = exerciseCount(level, template.mode);
  const shared = baseSheet(
    template.id,
    template.access,
    level.id,
    input.seed,
    template.title,
    template.mode,
  );

  if (template.mode === "compter" || template.mode === "coller") {
    const numbers = variedInts(rng, level.countMin, level.countMax, count);
    return {
      ...shared,
      mode: template.mode,
      items: numbers.map((value, index) => ({
        count: value,
        color: gommetteColor(index),
      })),
    };
  }

  if (template.mode === "dominos") {
    return {
      ...shared,
      mode: "dominos",
      items: variedPairs(rng, level.addMin, level.addMax, count, false),
    };
  }

  if (template.mode === "associer") {
    const pairs = variedPairs(rng, level.addMin, level.addMax, count, true);
    const items = pairs.map((pair, index) => ({ ...pair, code: codeAt(index) }));
    const results: CutLabel[] = derange(items, rng).map((item) => ({
      code: item.code,
      sum: item.sum,
    }));
    return { ...shared, mode: "associer", items, results };
  }

  if (template.mode === "decoupage") {
    const early = level.id === "PS" || level.id === "MS";
    if (early) {
      const numbers = shuffle(variedInts(rng, level.countMin, level.countMax, count), rng);
      const pictures = numbers.map((value, index) => ({
        code: codeAt(index),
        kind: "gommettes" as const,
        left: value,
        right: 0,
        sum: value,
        color: gommetteColor(index),
      }));
      const labels = derange(pictures, rng).map((item) => ({ code: item.code, sum: item.sum }));
      return { ...shared, mode: "decoupage", pictures, labels };
    }
    const pairs = variedPairs(rng, level.addMin, level.addMax, count, true);
    const pictures = pairs.map((pair, index) => ({
      code: codeAt(index),
      kind: "domino" as const,
      ...pair,
      color: gommetteColor(index),
    }));
    const labels = derange(pictures, rng).map((item) => ({ code: item.code, sum: item.sum }));
    return { ...shared, mode: "decoupage", pictures, labels };
  }

  const arrays = variedArrays(rng, level, count);
  return {
    ...shared,
    mode: "tableaux",
    items: arrays.map((item, index) => ({ ...item, color: gommetteColor(index) })),
  };
}

function withColor<T extends { imageUrl?: string }>(item: T, index: number): T & { color: string } {
  return { ...item, color: gommetteColor(index) };
}

function buildCustomMathSheet(
  template: MathTemplate,
  level: LevelDefinition,
  seed: number,
  choices: CustomMathChoices,
): MathSheet {
  const resolved = resolveCustomMath(template.mode, level, choices);
  const shared = {
    ...baseSheet(template.id, CUSTOM_MATH_ACCESS, level.id, seed, template.title, template.mode),
  };
  const rng = createRng(seed);

  if (template.mode === "compter" || template.mode === "coller") {
    return {
      ...shared,
      mode: template.mode,
      items: resolved.counts.map((item, index) => withColor(item, index)),
    };
  }

  if (template.mode === "dominos") {
    return {
      ...shared,
      mode: "dominos",
      items: resolved.pairs.map((item) => pairItem(item)),
    };
  }

  if (template.mode === "associer") {
    const items = resolved.pairs.map((item, index) => ({ ...pairItem(item), code: codeAt(index) }));
    const results: CutLabel[] = derange(items, rng).map((item) => ({
      code: item.code,
      sum: item.sum,
    }));
    return { ...shared, mode: "associer", items, results };
  }

  if (template.mode === "decoupage") {
    const early = level.id === "PS" || level.id === "MS";
    if (early) {
      const pictures = resolved.counts.map((item, index) => ({
        code: codeAt(index),
        kind: "gommettes" as const,
        left: item.count,
        right: 0,
        sum: item.count,
        color: gommetteColor(index),
        ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
      }));
      const labels = derange(pictures, rng).map((item) => ({ code: item.code, sum: item.sum }));
      return { ...shared, mode: "decoupage", pictures, labels };
    }
    const pictures = resolved.pairs.map((item, index) => ({
      code: codeAt(index),
      kind: "domino" as const,
      ...pairItem(item),
      color: gommetteColor(index),
    }));
    const labels = derange(pictures, rng).map((item) => ({ code: item.code, sum: item.sum }));
    return { ...shared, mode: "decoupage", pictures, labels };
  }

  return {
    ...shared,
    mode: "tableaux",
    items: resolved.arrays.map((item, index) => arrayItem(item, index)),
  };
}

function pairItem(item: ResolvedPair): DominoItem {
  return {
    left: item.left,
    right: item.right,
    sum: item.sum,
    ...(item.leftImageUrl ? { leftImageUrl: item.leftImageUrl } : {}),
    ...(item.rightImageUrl ? { rightImageUrl: item.rightImageUrl } : {}),
  };
}

function arrayItem(item: ResolvedArray, index: number) {
  return {
    rows: item.rows,
    cols: item.cols,
    product: item.product,
    color: gommetteColor(index),
    ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
  };
}

export function sheetNumbers(sheet: MathSheet): number[] {
  if (sheet.mode === "compter" || sheet.mode === "coller") {
    return sheet.items.map((item) => item.count);
  }
  if (sheet.mode === "dominos") {
    return sheet.items.flatMap((item) => [item.left, item.right, item.sum]);
  }
  if (sheet.mode === "associer") {
    return [
      ...sheet.items.flatMap((item) => [item.left, item.right, item.sum]),
      ...sheet.results.map((item) => item.sum),
    ];
  }
  if (sheet.mode === "decoupage") {
    return [
      ...sheet.pictures.flatMap((item) => [item.left, item.right, item.sum]),
      ...sheet.labels.map((item) => item.sum),
    ];
  }
  if (sheet.mode === "tableaux") {
    return sheet.items.flatMap((item) => [item.rows, item.cols, item.product]);
  }
  return [];
}
