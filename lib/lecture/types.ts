import type { SheetAccess } from "@/lib/fiches/access";

export type FicheVariant = "eleve" | "corrige";

export type LectureMode = "simple" | "complexe";

export type LectureTemplate = {
  id: string;
  mode: LectureMode;
  title: string;
  hint: string;
  access: SheetAccess;
};

export type LectureSound = {
  id: string;
  label: string;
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
  /** Vrai quand la grille, la phrase ou la consigne viennent de la personne (Premium). */
  custom?: boolean;
};
