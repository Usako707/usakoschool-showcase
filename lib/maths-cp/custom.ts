import { FicheError, type SheetAccess } from "@/lib/fiches/access";
import { cleanCustomInstruction } from "@/lib/fiches/custom-text";
import type { MathsCpMode, MathsCpSheet } from "@/lib/maths-cp/types";

/** La personnalisation des fiches de maths CP est réservée à Premium, comme les autres ateliers. */
export const CUSTOM_MATHS_CP_ACCESS: SheetAccess = "premium";

export const CUSTOM_TARGET_MIN = 3;
export const CUSTOM_TARGET_MAX = 10;
export const MAX_CUSTOM_FRAMES = 3;
export const MAX_CUSTOM_LEFTS = 4;
export const MIN_CUSTOM_APPLE_ROWS = 2;
export const MAX_CUSTOM_APPLE_ROWS = 6;
export const MIN_CUSTOM_PAIRS = 2;
export const MAX_CUSTOM_PAIRS = 6;
export const CUSTOM_SUM_MAX = 10;

export type CustomDecomposeFrame = { target: number; lefts: readonly number[] };
export type CustomRelierPair = { addLeft: number; addRight: number };

/** Le contenu écrit par la personne, selon l'exercice. */
export type MathsCpCustomContent =
  | { mode: "decomposer"; frames: readonly CustomDecomposeFrame[] }
  | { mode: "pommes"; counts: readonly number[] }
  | { mode: "relier"; pairs: readonly CustomRelierPair[] };

export type MathsCpCustom = {
  content?: MathsCpCustomContent;
  instruction?: string;
};

export type PreparedMathsCpCustom = {
  content: MathsCpCustomContent | null;
  instruction: string | null;
};

function whole(value: unknown, min: number, max: number, message: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new FicheError(message);
  }
  return value;
}

function prepareContent(content: MathsCpCustomContent, mode: MathsCpMode): MathsCpCustomContent {
  if (content.mode !== mode) {
    throw new FicheError("Ces choix ne vont pas avec ce modèle.");
  }

  if (content.mode === "decomposer") {
    if (
      !Array.isArray(content.frames) ||
      content.frames.length < 1 ||
      content.frames.length > MAX_CUSTOM_FRAMES
    ) {
      throw new FicheError("Choisis entre 1 et 3 nombres à décomposer.");
    }
    const frames = content.frames.map((frame) => {
      const target = whole(
        frame?.target,
        CUSTOM_TARGET_MIN,
        CUSTOM_TARGET_MAX,
        "Choisis un nombre entre 3 et 10.",
      );
      if (
        !Array.isArray(frame.lefts) ||
        frame.lefts.length < 1 ||
        frame.lefts.length > MAX_CUSTOM_LEFTS
      ) {
        throw new FicheError("Chaque nombre a entre 1 et 4 additions.");
      }
      const lefts = frame.lefts.map((left: number) =>
        whole(left, 0, target, `Chaque addition commence par un nombre entre 0 et ${target}.`),
      );
      if (new Set(lefts).size !== lefts.length) {
        throw new FicheError("Chaque addition d'un même nombre doit être différente.");
      }
      return { target, lefts };
    });
    return { mode: "decomposer", frames };
  }

  if (content.mode === "pommes") {
    if (
      !Array.isArray(content.counts) ||
      content.counts.length < MIN_CUSTOM_APPLE_ROWS ||
      content.counts.length > MAX_CUSTOM_APPLE_ROWS
    ) {
      throw new FicheError("Le tableau a entre 2 et 6 lignes.");
    }
    const counts = content.counts.map((count) =>
      whole(count, 1, 10, "Chaque nombre de pommes est entre 1 et 10."),
    );
    return { mode: "pommes", counts };
  }

  if (
    !Array.isArray(content.pairs) ||
    content.pairs.length < MIN_CUSTOM_PAIRS ||
    content.pairs.length > MAX_CUSTOM_PAIRS
  ) {
    throw new FicheError("Choisis entre 2 et 6 paires à relier.");
  }
  const pairs = content.pairs.map((pair) => {
    const addLeft = whole(
      pair?.addLeft,
      0,
      CUSTOM_SUM_MAX,
      "Chaque nombre du calcul est entre 0 et 10.",
    );
    const addRight = whole(
      pair?.addRight,
      0,
      CUSTOM_SUM_MAX,
      "Chaque nombre du calcul est entre 0 et 10.",
    );
    if (addLeft + addRight < 1 || addLeft + addRight > CUSTOM_SUM_MAX) {
      throw new FicheError("Le résultat de chaque calcul est entre 1 et 10.");
    }
    return { addLeft, addRight };
  });
  const sums = pairs.map((pair) => pair.addLeft + pair.addRight);
  if (new Set(sums).size !== sums.length) {
    throw new FicheError(
      "Chaque calcul doit avoir un résultat différent, sinon on ne sait plus quoi relier.",
    );
  }
  return { mode: "relier", pairs };
}

export function prepareMathsCpCustom(
  custom: MathsCpCustom,
  mode: MathsCpMode,
): PreparedMathsCpCustom {
  return {
    content: custom.content ? prepareContent(custom.content, mode) : null,
    instruction: cleanCustomInstruction(custom.instruction) || null,
  };
}

/** Reprend le contenu d'une fiche déjà préparée, pour l'offrir comme point de départ à modifier. */
export function customContentFromSheet(sheet: MathsCpSheet): MathsCpCustomContent {
  if (sheet.mode === "decomposer") {
    return {
      mode: "decomposer",
      frames: sheet.frames.map((frame) => ({
        target: frame.target,
        lefts: frame.prompts.map((prompt) => prompt.left),
      })),
    };
  }
  if (sheet.mode === "pommes") {
    return { mode: "pommes", counts: sheet.rows.map((row) => row.count) };
  }
  const pairs = sheet.left
    .concat(sheet.right)
    .filter((item) => item.side === "add")
    .sort((a, b) => a.pairId.localeCompare(b.pairId, "fr", { numeric: true }))
    .map((item) => ({ addLeft: item.addLeft ?? 0, addRight: item.addRight ?? 0 }));
  return { mode: "relier", pairs };
}
