import { FicheError, type SheetAccess } from "@/lib/fiches/access";
import { getBankWord, getBankWordByUrl } from "@/lib/vocabulaire/themes";
import type { LevelDefinition, LevelId, MathMode, MathSheet } from "@/lib/gommettes/types";

export const CUSTOM_MATH_ACCESS: SheetAccess = "premium";
export const MIN_CUSTOM_ITEMS = 1;
export const MAX_CUSTOM_ITEMS = 6;

export type CountChoice = {
  count: number;
  imageId: string | null;
};

export type PairChoice = {
  left: number;
  right: number;
  leftImageId: string | null;
  rightImageId: string | null;
};

export type ArrayChoice = {
  rows: number;
  cols: number;
  imageId: string | null;
};

export type CustomMathChoices =
  | { kind: "counts"; items: CountChoice[] }
  | { kind: "pairs"; items: PairChoice[] }
  | { kind: "arrays"; items: ArrayChoice[] };

export type ResolvedCount = { count: number; imageUrl?: string };
export type ResolvedPair = {
  left: number;
  right: number;
  sum: number;
  leftImageUrl?: string;
  rightImageUrl?: string;
};
export type ResolvedArray = { rows: number; cols: number; product: number; imageUrl?: string };

export function customKindFor(mode: MathMode, levelId: LevelId): CustomMathChoices["kind"] {
  if (mode === "tableaux") {
    return "arrays";
  }
  if (mode === "dominos" || mode === "associer") {
    return "pairs";
  }
  if (mode === "decoupage" && levelId !== "PS" && levelId !== "MS") {
    return "pairs";
  }
  return "counts";
}

export function needsUniqueSums(mode: MathMode): boolean {
  return mode === "associer" || mode === "decoupage";
}

export function maxUniqueCounts(level: LevelDefinition): number {
  return level.countMax - level.countMin + 1;
}

export function maxUniqueSums(level: LevelDefinition): number {
  return level.addMax + level.addMax - (level.addMin + level.addMin) + 1;
}

function assertItemCount(count: number) {
  if (count < MIN_CUSTOM_ITEMS) {
    throw new FicheError("Ajoute au moins une case.");
  }
  if (count > MAX_CUSTOM_ITEMS) {
    throw new FicheError("Six cases maximum.");
  }
}

function assertWhole(value: number, min: number, max: number) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new FicheError(`Choisis un nombre entre ${min} et ${max}.`);
  }
}

function imageUrlFor(imageId: string | null): string | undefined {
  if (imageId === null || imageId === "") {
    return undefined;
  }
  if (typeof imageId !== "string") {
    throw new FicheError("Cette image n'est pas dans la banque.");
  }
  const word = getBankWord(imageId);
  if (!word) {
    throw new FicheError("Cette image n'est pas dans la banque.");
  }
  return word.imageUrl;
}

function imageIdFor(imageUrl?: string): string | null {
  if (!imageUrl) {
    return null;
  }
  return getBankWordByUrl(imageUrl)?.id ?? null;
}

function assertUnique(values: number[]) {
  if (new Set(values).size !== values.length) {
    throw new FicheError("Chaque résultat doit être différent.");
  }
}

export function resolveCustomMath(
  mode: MathMode,
  level: LevelDefinition,
  choices: CustomMathChoices,
): { counts: ResolvedCount[]; pairs: ResolvedPair[]; arrays: ResolvedArray[] } {
  const kind = customKindFor(mode, level.id);
  if (choices.kind !== kind) {
    throw new FicheError("Ces choix ne vont pas avec ce modèle.");
  }
  assertItemCount(choices.items.length);

  if (choices.kind === "counts") {
    const counts = choices.items.map((item) => {
      assertWhole(item.count, level.countMin, level.countMax);
      const imageUrl = imageUrlFor(item.imageId);
      return imageUrl ? { count: item.count, imageUrl } : { count: item.count };
    });
    if (needsUniqueSums(mode)) {
      assertUnique(counts.map((item) => item.count));
    }
    return { counts, pairs: [], arrays: [] };
  }

  if (choices.kind === "pairs") {
    const pairs = choices.items.map((item) => {
      assertWhole(item.left, level.addMin, level.addMax);
      assertWhole(item.right, level.addMin, level.addMax);
      const leftImageUrl = imageUrlFor(item.leftImageId);
      const rightImageUrl = imageUrlFor(item.rightImageId);
      return {
        left: item.left,
        right: item.right,
        sum: item.left + item.right,
        ...(leftImageUrl ? { leftImageUrl } : {}),
        ...(rightImageUrl ? { rightImageUrl } : {}),
      };
    });
    if (needsUniqueSums(mode)) {
      assertUnique(pairs.map((item) => item.sum));
    }
    return { counts: [], pairs, arrays: [] };
  }

  if (level.tables.length === 0 || level.colsMax < 2) {
    throw new FicheError("Les tableaux de multiplication commencent au CE1.");
  }
  const arrays = choices.items.map((item) => {
    if (!level.tables.includes(item.rows)) {
      throw new FicheError("Cette table n'est pas proposée à ce niveau.");
    }
    assertWhole(item.cols, 2, level.colsMax);
    const imageUrl = imageUrlFor(item.imageId);
    return {
      rows: item.rows,
      cols: item.cols,
      product: item.rows * item.cols,
      ...(imageUrl ? { imageUrl } : {}),
    };
  });
  return { counts: [], pairs: [], arrays };
}

export function blankCountChoice(
  level: LevelDefinition,
  items: readonly CountChoice[],
): CountChoice {
  const used = new Set(items.map((item) => item.count));
  for (let value = level.countMin; value <= level.countMax; value += 1) {
    if (!used.has(value)) {
      return { count: value, imageId: null };
    }
  }
  return { count: level.countMin, imageId: null };
}

export function blankPairChoice(
  level: LevelDefinition,
  items: readonly PairChoice[],
  unique: boolean,
): PairChoice {
  const empty = {
    left: level.addMin,
    right: level.addMin,
    leftImageId: null,
    rightImageId: null,
  };
  if (!unique) {
    return empty;
  }
  const used = new Set(items.map((item) => item.left + item.right));
  for (let left = level.addMin; left <= level.addMax; left += 1) {
    for (let right = level.addMin; right <= level.addMax; right += 1) {
      if (!used.has(left + right)) {
        return { left, right, leftImageId: null, rightImageId: null };
      }
    }
  }
  return empty;
}

export function blankArrayChoice(
  level: LevelDefinition,
  items: readonly ArrayChoice[],
): ArrayChoice {
  const rows = level.tables[0] ?? 2;
  const used = new Set(items.map((item) => `${item.rows}x${item.cols}`));
  for (const row of level.tables) {
    for (let cols = 2; cols <= level.colsMax; cols += 1) {
      if (!used.has(`${row}x${cols}`)) {
        return { rows: row, cols, imageId: null };
      }
    }
  }
  return { rows, cols: Math.min(2, level.colsMax), imageId: null };
}

export function choicesFromSheet(sheet: MathSheet): CustomMathChoices {
  if (sheet.mode === "compter" || sheet.mode === "coller") {
    return {
      kind: "counts",
      items: sheet.items.map((item) => ({
        count: item.count,
        imageId: imageIdFor(item.imageUrl),
      })),
    };
  }
  if (sheet.mode === "dominos" || sheet.mode === "associer") {
    return {
      kind: "pairs",
      items: sheet.items.map((item) => ({
        left: item.left,
        right: item.right,
        leftImageId: imageIdFor(item.leftImageUrl),
        rightImageId: imageIdFor(item.rightImageUrl),
      })),
    };
  }
  if (sheet.mode === "decoupage") {
    if (sheet.pictures.some((picture) => picture.kind === "domino")) {
      return {
        kind: "pairs",
        items: sheet.pictures.map((picture) => ({
          left: picture.left,
          right: picture.right,
          leftImageId: imageIdFor(picture.leftImageUrl),
          rightImageId: imageIdFor(picture.rightImageUrl),
        })),
      };
    }
    return {
      kind: "counts",
      items: sheet.pictures.map((picture) => ({
        count: picture.sum,
        imageId: imageIdFor(picture.imageUrl),
      })),
    };
  }
  if (sheet.mode !== "tableaux") {
    throw new FicheError("Ce modèle est introuvable.");
  }
  return {
    kind: "arrays",
    items: sheet.items.map((item) => ({
      rows: item.rows,
      cols: item.cols,
      imageId: imageIdFor(item.imageUrl),
    })),
  };
}

export function mathImageUrls(sheet: MathSheet): string[] {
  const urls = new Set<string>();
  const add = (url?: string) => {
    if (url) {
      urls.add(url);
    }
  };
  if (sheet.mode === "compter" || sheet.mode === "coller") {
    sheet.items.forEach((item) => add(item.imageUrl));
  } else if (sheet.mode === "dominos" || sheet.mode === "associer") {
    sheet.items.forEach((item) => {
      add(item.leftImageUrl);
      add(item.rightImageUrl);
    });
  } else if (sheet.mode === "decoupage") {
    sheet.pictures.forEach((picture) => {
      add(picture.imageUrl);
      add(picture.leftImageUrl);
      add(picture.rightImageUrl);
    });
  } else if (sheet.mode === "tableaux") {
    sheet.items.forEach((item) => add(item.imageUrl));
  }
  return [...urls];
}
