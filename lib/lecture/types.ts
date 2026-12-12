import type { SheetAccess } from "@/lib/fiches/access";

export type FicheVariant = "eleve" | "corrige";

export type LectureMode = "simple" | "complexe" | "lettre";

export type LectureTemplate = {
  id: string;
  mode: LectureMode;
  title: string;
  hint: string;
  access: SheetAccess;
};

/** Famille d'un son, pour regrouper les boutons « 1. Le son ». */
export type LectureSoundGroup = "consonnes" | "groupes" | "complexes";

export type LectureSound = {
  id: string;
  label: string;
  group: LectureSoundGroup;
  simpleGrid: readonly (readonly [string, string, string, string])[];
  complexGrid: readonly (readonly [string, string, string, string])[];
  sentences: readonly string[];
};

export type LectureSheet = {
  templateId: string;
  access: SheetAccess;
  mode: LectureMode;
  soundId: string;
  soundLabel: string;
  seed: number;
  title: string;
  instruction: string;
  grid: string[][];
  sentence: string;
  /** Vrai quand la phrase d'entraînement est affichée (facultative, masquée par défaut). */
  showSentence: boolean;
  /** Vrai quand les consonnes muettes (t de « plat », s de « gris ») sont grisées. */
  showSilentLetters: boolean;
  /** Vrai quand la grille, la phrase ou la consigne viennent de la personne (Premium). */
  custom?: boolean;
  /** Présent seulement pour « Reconnaître la lettre » : modèles et grille à entourer. */
  letters?: LetterRecognition;
};

/** Les quatre écritures d'une lettre : minuscule et MAJUSCULE, en script et en cursive. */
export type LetterScript = "minuscule" | "majuscule" | "cursive-minuscule" | "cursive-majuscule";

export type LectureLetterGroup = "voyelles" | "consonnes";

export type LectureLetter = {
  /** La lettre en minuscule : a, é, l... */
  id: string;
  upper: string;
  group: LectureLetterGroup;
  /** Pour le nom du fichier (é et è ne doivent pas se confondre avec e). */
  slug: string;
  /** Lettres qu'on confond facilement avec celle-ci (en minuscule). */
  confusables: readonly string[];
};

export type LetterCell = {
  /** Le caractère affiché : « a », « A », « é »... */
  text: string;
  script: LetterScript;
  /** Vrai quand c'est la lettre cherchée, à entourer. */
  target: boolean;
};

export type LetterRecognition = {
  letter: string;
  upper: string;
  /** Le modèle du haut : la lettre dans les quatre écritures. */
  models: LetterCell[];
  columns: number;
  rows: number;
  /** Les cases de la grille, de gauche à droite puis de haut en bas. */
  cells: LetterCell[];
  targetCount: number;
};
