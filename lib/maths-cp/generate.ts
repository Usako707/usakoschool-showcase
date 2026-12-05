import {
  teacherFicheEntitlements,
  FicheError,
  isTemplateUnlocked,
  type TeacherFicheEntitlements,
} from "@/lib/fiches/access";
import { createRng, shuffle } from "@/lib/fiches/rng";
import {
  CUSTOM_MATHS_CP_ACCESS,
  prepareMathsCpCustom,
  type CustomRelierPair,
  type MathsCpCustom,
} from "@/lib/maths-cp/custom";
import { getMathsCpTemplate, mathsCpInstruction } from "@/lib/maths-cp/templates";
import type {
  AppleRow,
  DecomposeFrame,
  DecomposePrompt,
  MathsCpSheet,
  RelierItem,
} from "@/lib/maths-cp/types";

export const MATHS_CP_MIN = 3;
export const MATHS_CP_MAX = 10;

export type GenerateMathsCpInput = {
  templateId: string;
  seed: number;
  target?: number | "auto";
  entitlements?: TeacherFicheEntitlements;
  /** Contenu et consigne écrits par la personne (Premium). */
  custom?: MathsCpCustom;
};

function assertTarget(value: number): number {
  if (!Number.isInteger(value) || value < MATHS_CP_MIN || value > MATHS_CP_MAX) {
    throw new FicheError("Choisis un nombre entre 3 et 10.");
  }
  return value;
}

function pickDistinct(count: number, pool: number[], rng: () => number): number[] {
  if (pool.length < count) {
    throw new FicheError("Il n'y a pas assez de nombres pour cette fiche.");
  }
  return shuffle(pool, rng).slice(0, count);
}

function makePrompts(target: number, rng: () => number): DecomposePrompt[] {
  const lefts = [0, target];
  const middle = [];
  for (let value = 1; value < target; value += 1) {
    middle.push(value);
  }
  const needed = Math.max(0, 4 - lefts.length);
  lefts.push(...pickDistinct(Math.min(needed, middle.length), middle, rng));
  while (lefts.length < 4 && middle.length > 0) {
    const extra = middle.find((value) => !lefts.includes(value));
    if (extra === undefined) break;
    lefts.push(extra);
  }
  const unique = [...new Set(lefts)];
  return shuffle(unique, rng)
    .slice(0, 4)
    .map((left) => ({ left, missing: target - left }));
}

function makeFrames(target: number | "auto", rng: () => number): DecomposeFrame[] {
  if (target !== "auto") {
    return [{ target, prompts: makePrompts(target, rng) }];
  }
  const numbers = pickDistinct(3, [3, 4, 5, 6, 7, 8, 9, 10], rng);
  numbers.sort((a, b) => a - b);
  return numbers.map((value) => ({ target: value, prompts: makePrompts(value, rng) }));
}

function makeAppleRows(rng: () => number): AppleRow[] {
  const example = 3;
  const others = pickDistinct(
    4,
    [1, 2, 4, 5, 6, 7, 8, 9, 10].filter((value) => value !== example),
    rng,
  );
  return [{ count: example, example: true }, ...others.map((count) => ({ count, example: false }))];
}

function additionFor(sum: number, rng: () => number): { addLeft: number; addRight: number } {
  const options = [];
  for (let left = 0; left <= sum; left += 1) {
    // On évite de n'avoir que 0 + n ou n + 0 si d'autres choix existent.
    options.push({ addLeft: left, addRight: sum - left });
  }
  const preferred = options.filter((item) => item.addLeft !== 0 && item.addRight !== 0);
  const pool = preferred.length > 0 ? preferred : options;
  return pool[Math.floor(rng() * pool.length)] ?? { addLeft: 0, addRight: sum };
}

function formatRelier(item: Omit<RelierItem, "label">): RelierItem {
  if (item.side === "add") {
    return { ...item, label: `${item.addLeft}+${item.addRight}` };
  }
  return { ...item, label: String(item.value) };
}

function makeRelier(
  rng: () => number,
  chosen?: readonly CustomRelierPair[],
): { left: RelierItem[]; right: RelierItem[] } {
  const sums = chosen
    ? chosen.map((pair) => pair.addLeft + pair.addRight)
    : pickDistinct(6, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], rng);
  const left: RelierItem[] = [];
  const right: RelierItem[] = [];
  sums.forEach((value, index) => {
    const pairId = `p${index + 1}`;
    const add = chosen?.[index] ?? additionFor(value, rng);
    const numberItem = formatRelier({ pairId, side: "number", value });
    const addItem = formatRelier({
      pairId,
      side: "add",
      value,
      addLeft: add.addLeft,
      addRight: add.addRight,
    });
    if (rng() < 0.5) {
      left.push(numberItem);
      right.push(addItem);
    } else {
      left.push(addItem);
      right.push(numberItem);
    }
  });
  return { left: shuffle(left, rng), right: shuffle(right, rng) };
}

export function generateMathsCpSheet(input: GenerateMathsCpInput): MathsCpSheet {
  const template = getMathsCpTemplate(input.templateId);
  const entitlements = input.entitlements ?? teacherFicheEntitlements();
  if (!isTemplateUnlocked(template, entitlements)) {
    throw new FicheError("Ce modèle n'est pas encore disponible.");
  }

  const custom = input.custom;
  if (custom && !isTemplateUnlocked({ access: CUSTOM_MATHS_CP_ACCESS }, entitlements)) {
    throw new FicheError("Le mode personnalisé n'est pas encore disponible.");
  }
  const prepared = custom ? prepareMathsCpCustom(custom, template.mode) : null;
  const content = prepared?.content ?? null;

  const target =
    input.target === undefined || input.target === "auto" ? "auto" : assertTarget(input.target);
  if (template.mode !== "decomposer" && input.target !== undefined && input.target !== "auto") {
    throw new FicheError("Le choix du nombre sert seulement pour la décomposition.");
  }

  const rng = createRng(input.seed);
  const base = {
    templateId: template.id,
    access: custom ? CUSTOM_MATHS_CP_ACCESS : template.access,
    seed: input.seed,
    title: template.title,
    instruction: prepared?.instruction ?? mathsCpInstruction(template.mode, "eleve"),
    ...(custom ? { custom: true as const } : {}),
  };

  if (template.mode === "decomposer") {
    if (content?.mode === "decomposer") {
      const frames = content.frames.map((frame) => ({
        target: frame.target,
        prompts: frame.lefts.map((left) => ({ left, missing: frame.target - left })),
      }));
      return { ...base, mode: "decomposer", frames };
    }
    return { ...base, mode: "decomposer", frames: makeFrames(target, rng) };
  }
  if (template.mode === "pommes") {
    if (content?.mode === "pommes") {
      const rows = content.counts.map((count, index) => ({ count, example: index === 0 }));
      return { ...base, mode: "pommes", rows };
    }
    return { ...base, mode: "pommes", rows: makeAppleRows(rng) };
  }
  const pair = makeRelier(rng, content?.mode === "relier" ? content.pairs : undefined);
  return { ...base, mode: "relier", left: pair.left, right: pair.right };
}
