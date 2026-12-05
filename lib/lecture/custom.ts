import { FicheError, type SheetAccess } from "@/lib/fiches/access";
import { cleanCustomInstruction, cleanCustomText } from "@/lib/fiches/custom-text";

/** La personnalisation des fiches de lecture est réservée à Premium, comme les autres ateliers. */
export const CUSTOM_LECTURE_ACCESS: SheetAccess = "premium";
export const LECTURE_GRID_SIZE = 4;
export const MAX_CUSTOM_SYLLABLE = 8;
export const MAX_CUSTOM_SENTENCE = 160;

/** Ce que la personne a écrit elle-même. Chaque champ absent garde le contenu du modèle. */
export type LectureCustom = {
  grid?: readonly (readonly string[])[];
  sentence?: string;
  instruction?: string;
};

export type PreparedLectureCustom = {
  grid: string[][] | null;
  sentence: string | null;
  instruction: string | null;
};

function prepareGrid(grid: readonly (readonly string[])[]): string[][] {
  if (!Array.isArray(grid) || grid.length !== LECTURE_GRID_SIZE) {
    throw new FicheError("La grille doit avoir 4 lignes de 4 cases.");
  }
  const cleaned = grid.map((row) => {
    if (!Array.isArray(row) || row.length !== LECTURE_GRID_SIZE) {
      throw new FicheError("La grille doit avoir 4 lignes de 4 cases.");
    }
    return row.map((cell) =>
      cleanCustomText(
        cell,
        MAX_CUSTOM_SYLLABLE,
        "Une syllabe est trop longue (8 lettres au maximum).",
      ),
    );
  });
  if (cleaned.every((row) => row.every((cell) => cell === ""))) {
    throw new FicheError("Écris au moins une syllabe dans la grille.");
  }
  return cleaned;
}

export function prepareLectureCustom(custom: LectureCustom): PreparedLectureCustom {
  const grid = custom.grid === undefined ? null : prepareGrid(custom.grid);
  let sentence: string | null = null;
  if (custom.sentence !== undefined) {
    sentence = cleanCustomText(
      custom.sentence,
      MAX_CUSTOM_SENTENCE,
      `La phrase est trop longue (${MAX_CUSTOM_SENTENCE} caractères au maximum).`,
    );
    if (!sentence) {
      throw new FicheError("Écris la phrase à lire.");
    }
  }
  const instruction = cleanCustomInstruction(custom.instruction) || null;
  return { grid, sentence, instruction };
}
