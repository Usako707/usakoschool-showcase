import { cursiveLetterWords, isUpperText } from "@/lib/lecture/letters";
import type { LetterRecognition } from "@/lib/lecture/types";
import { rasterizeCursiveWords } from "@/lib/vocabulaire/cursive-raster";

/** Lettres cursives du PDF, dessinées avec la police Marelle (comme le vocabulaire). */
export type LetterCursiveImages = {
  /** Les grands modèles du haut. */
  models: Record<string, string>;
  /** Les cases de la grille. */
  cells: Record<string, string>;
};

export const NO_LETTER_IMAGES: LetterCursiveImages = { models: {}, cells: {} };

/**
 * Les minuscules d'un côté, les MAJUSCULES de l'autre : chaque groupe a sa hauteur et sa
 * ligne de base communes. Les majuscules cursives sont bien plus hautes que les minuscules,
 * et sur une même échelle les minuscules seraient trop petites pour un élève de CP.
 */
function rasterizeSet(words: readonly string[], fontBytes: Uint8Array): Record<string, string> {
  const options = { sharedBaseline: true };
  return {
    ...rasterizeCursiveWords(
      words.filter((word) => !isUpperText(word)),
      fontBytes,
      options,
    ),
    ...rasterizeCursiveWords(words.filter(isUpperText), fontBytes, options),
  };
}

export function rasterizeLetterImages(
  letters: LetterRecognition,
  fontBytes: Uint8Array,
): LetterCursiveImages {
  return {
    models: rasterizeSet(cursiveLetterWords({ ...letters, cells: [] }), fontBytes),
    cells: rasterizeSet(cursiveLetterWords({ ...letters, models: [] }), fontBytes),
  };
}
