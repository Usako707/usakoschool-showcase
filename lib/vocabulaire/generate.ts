import {
  teacherFicheEntitlements,
  FicheError,
  isTemplateUnlocked,
  type TeacherFicheEntitlements,
} from "@/lib/fiches/access";
import { createRng, derange, shuffle } from "@/lib/fiches/rng";
import type { TeacherImageAccess } from "@/lib/teacher-images/format";
import {
  CUSTOM_THEME_ID,
  CUSTOM_THEME_TITLE,
  CUSTOM_VOCAB_ACCESS,
  prepareCustomWords,
  type CustomWordDraft,
} from "@/lib/vocabulaire/custom";
import { formatWord, vocabInstruction } from "@/lib/vocabulaire/script";
import { getVocabTemplate } from "@/lib/vocabulaire/templates";
import { FAMILY_LOOKALIKES, getVocabTheme, MATCHING_EXCLUDED_IDS } from "@/lib/vocabulaire/themes";
import type {
  ScriptId,
  VocabMode,
  VocabSheet,
  VocabTheme,
  VocabWord,
} from "@/lib/vocabulaire/types";

const MATCHING_MODES = new Set<VocabMode>(["relier", "etiquettes"]);

const WANTED: Record<VocabMode, number> = {
  relier: 6,
  ecrire: 6,
  etiquettes: 6,
};

export type GenerateVocabInput = {
  templateId: string;
  themeId: string;
  script: ScriptId;
  seed: number;
  entitlements?: TeacherFicheEntitlements;
  words?: readonly CustomWordDraft[];
  images?: TeacherImageAccess;
};

export function pickWithoutLookalikes(
  words: readonly VocabWord[],
  count: number,
  rng: ReturnType<typeof createRng>,
  pairs: readonly (readonly [string, string])[],
): VocabWord[] {
  const picked: VocabWord[] = [];
  const ids = new Set<string>();
  for (const word of shuffle(words, rng)) {
    if (picked.length >= count) break;
    const blocked = pairs.some(
      ([left, right]) =>
        (word.id === left && ids.has(right)) || (word.id === right && ids.has(left)),
    );
    if (blocked) continue;
    picked.push(word);
    ids.add(word.id);
  }
  return picked;
}

function wordsForMode(theme: VocabTheme, mode: VocabMode): readonly VocabWord[] {
  if (!MATCHING_MODES.has(mode)) return theme.words;
  return theme.words.filter((word) => !MATCHING_EXCLUDED_IDS.has(word.id));
}

export function generateVocabSheet(input: GenerateVocabInput): VocabSheet {
  const template = getVocabTemplate(input.templateId);
  const entitlements = input.entitlements ?? teacherFicheEntitlements();
  if (!isTemplateUnlocked(template, entitlements)) {
    throw new FicheError("Ce modèle n'est pas encore disponible.");
  }
  if (!["capitales", "script", "cursive"].includes(input.script)) {
    throw new FicheError("Cette écriture n'est pas disponible.");
  }

  const custom = input.words !== undefined;
  if (custom && !isTemplateUnlocked({ access: CUSTOM_VOCAB_ACCESS }, entitlements)) {
    throw new FicheError("Le mode personnalisé n'est pas encore disponible.");
  }

  const rng = createRng(input.seed);
  const theme = custom ? null : getVocabTheme(input.themeId);
  const pool = theme ? wordsForMode(theme, template.mode) : [];
  const count = Math.min(WANTED[template.mode], pool.length);
  const pairs = theme?.id === "famille" ? FAMILY_LOOKALIKES : [];
  const picked = custom
    ? prepareCustomWords(input.words ?? [], input.images)
    : pickWithoutLookalikes(pool, count, rng, pairs);
  const cards = picked.map((word) => ({
    id: word.id,
    label: word.label,
    formatted: formatWord(word.label, input.script),
    imageUrl: word.imageUrl,
    ...(word.imageRemoved ? { imageRemoved: true } : {}),
  }));

  let labels = cards.map((card) => ({ cardId: card.id, formatted: card.formatted }));
  if (template.mode === "relier" || template.mode === "etiquettes") {
    labels = derange(labels, rng);
  }

  return {
    templateId: template.id,
    access: custom ? CUSTOM_VOCAB_ACCESS : template.access,
    mode: template.mode,
    script: input.script,
    themeId: custom ? CUSTOM_THEME_ID : (theme?.id ?? input.themeId),
    themeTitle: custom ? CUSTOM_THEME_TITLE : (theme?.title ?? ""),
    seed: input.seed,
    title: template.title,
    instruction: vocabInstruction(template.mode, "eleve"),
    cards,
    labels,
  };
}
