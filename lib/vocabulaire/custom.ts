import { FicheError, type SheetAccess } from "@/lib/fiches/access";
import {
  isTeacherImageId,
  teacherImageUrl,
  type TeacherImageAccess,
} from "@/lib/teacher-images/format";
import { getBankWord } from "@/lib/vocabulaire/themes";
import type { VocabWord } from "@/lib/vocabulaire/types";

export const CUSTOM_VOCAB_ACCESS: SheetAccess = "premium";
export const CUSTOM_THEME_ID = "personnalise";
export const CUSTOM_THEME_TITLE = "Mes mots";
export const MIN_CUSTOM_WORDS = 2;
export const MAX_CUSTOM_WORDS = 6;
export const MAX_CUSTOM_LABEL = 32;

export type CustomWordDraft = {
  id: string;
  label: string;
  removed?: boolean;
};

export function prepareCustomWords(
  words: readonly CustomWordDraft[],
  access?: TeacherImageAccess,
): VocabWord[] {
  if (words.length < MIN_CUSTOM_WORDS) {
    throw new FicheError("Choisis au moins 2 images.");
  }
  if (words.length > MAX_CUSTOM_WORDS) {
    throw new FicheError("Six images maximum.");
  }
  const seen = new Set<string>();
  return words.map((word) => {
    if (!word || typeof word.id !== "string") {
      throw new FicheError("Cette image n'est pas dans la banque.");
    }
    const label = typeof word.label === "string" ? word.label.replace(/\s+/g, " ").trim() : "";
    if (!label) {
      throw new FicheError("Écris un mot pour chaque image.");
    }
    if (label.length > MAX_CUSTOM_LABEL) {
      throw new FicheError("Un mot est trop long.");
    }
    const prepared = resolveCustomWord(word.id, label, Boolean(word.removed), access);
    if (seen.has(prepared.id)) {
      throw new FicheError("Cette image est déjà choisie.");
    }
    seen.add(prepared.id);
    return prepared;
  });
}

function resolveCustomWord(
  id: string,
  label: string,
  removed: boolean,
  access: TeacherImageAccess | undefined,
): VocabWord {
  const bank = getBankWord(id);
  if (bank) {
    return { id: bank.id, label, imageUrl: bank.imageUrl };
  }
  if (!isTeacherImageId(id)) {
    throw new FicheError("Cette image n'est pas dans la banque.");
  }
  if (access) {
    const status = access.status(id);
    if (status === "foreign") {
      throw new FicheError("Cette image est introuvable.");
    }
    if (status === "missing") {
      return { id, label, imageUrl: "", imageRemoved: true };
    }
    return { id, label, imageUrl: teacherImageUrl(id) };
  }
  if (removed) {
    return { id, label, imageUrl: "", imageRemoved: true };
  }
  return { id, label, imageUrl: teacherImageUrl(id) };
}
