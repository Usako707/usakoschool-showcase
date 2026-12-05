import type { SheetAccess } from "@/lib/fiches/access";

export type FicheVariant = "eleve" | "corrige";

export type MathsCpMode = "decomposer" | "pommes" | "relier";

export type MathsCpTemplate = {
  id: string;
  mode: MathsCpMode;
  title: string;
  hint: string;
  access: SheetAccess;
};

type SheetBase = {
  templateId: string;
  access: SheetAccess;
  seed: number;
  title: string;
  instruction: string;
  /** Vrai quand le contenu ou la consigne viennent de la personne (Premium). */
  custom?: boolean;
};

export type DecomposePrompt = {
  left: number;
  missing: number;
};

export type DecomposeFrame = {
  target: number;
  prompts: DecomposePrompt[];
};

export type DecomposeSheet = SheetBase & {
  mode: "decomposer";
  frames: DecomposeFrame[];
};

export type AppleRow = {
  count: number;
  example: boolean;
};

export type AppleSheet = SheetBase & {
  mode: "pommes";
  rows: AppleRow[];
};

export type RelierSide = "number" | "add";

export type RelierItem = {
  pairId: string;
  side: RelierSide;
  value: number;
  addLeft?: number;
  addRight?: number;
  label: string;
};

export type RelierSheet = SheetBase & {
  mode: "relier";
  left: RelierItem[];
  right: RelierItem[];
};

export type MathsCpSheet = DecomposeSheet | AppleSheet | RelierSheet;
