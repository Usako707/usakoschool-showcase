import type { SheetAccess } from "@/lib/fiches/access";

export type LevelId = "PS" | "MS" | "GS" | "CP" | "CE1" | "CE2";

export type MathMode = "compter" | "coller" | "dominos" | "associer" | "decoupage" | "tableaux";

export type FicheVariant = "eleve" | "corrige";

export type MathTemplate = {
  id: string;
  mode: MathMode;
  title: string;
  hint: string;
  access: SheetAccess;
  levels: readonly LevelId[];
};

export type LevelDefinition = {
  id: LevelId;
  label: string;
  countMin: number;
  countMax: number;
  addMin: number;
  addMax: number;
  tables: readonly number[];
  colsMax: number;
};

type SheetBase = {
  templateId: string;
  access: SheetAccess;
  levelId: LevelId;
  seed: number;
  title: string;
  instruction: string;
};

export type CountItem = {
  count: number;
  color: string;
  imageUrl?: string;
};

export type DominoItem = {
  left: number;
  right: number;
  sum: number;
  leftImageUrl?: string;
  rightImageUrl?: string;
};

export type CodedDomino = DominoItem & {
  code: string;
};

export type CutPicture = {
  code: string;
  kind: "gommettes" | "domino";
  left: number;
  right: number;
  sum: number;
  color: string;
  imageUrl?: string;
  leftImageUrl?: string;
  rightImageUrl?: string;
};

export type CutLabel = {
  code: string;
  sum: number;
};

export type ArrayItem = {
  rows: number;
  cols: number;
  product: number;
  color: string;
  imageUrl?: string;
};

export type CountSheet = SheetBase & {
  mode: "compter" | "coller";
  items: CountItem[];
};

export type DominoSheet = SheetBase & {
  mode: "dominos";
  items: DominoItem[];
};

export type MatchSheet = SheetBase & {
  mode: "associer";
  items: CodedDomino[];
  results: CutLabel[];
};

export type CutSheet = SheetBase & {
  mode: "decoupage";
  pictures: CutPicture[];
  labels: CutLabel[];
};

export type ArraySheet = SheetBase & {
  mode: "tableaux";
  items: ArrayItem[];
};

export type MathSheet = CountSheet | DominoSheet | MatchSheet | CutSheet | ArraySheet;
