import type { SheetAccess } from "@/lib/fiches/access";

export type VocabMode = "relier" | "ecrire" | "etiquettes";

export type ScriptId = "capitales" | "script" | "cursive";

export type FicheVariant = "eleve" | "corrige";

export type VocabTemplate = {
  id: string;
  mode: VocabMode;
  title: string;
  hint: string;
  access: SheetAccess;
};

export type ScriptChoice = {
  id: ScriptId;
  label: string;
  hint: string;
};

export type VocabWord = {
  id: string;
  label: string;
  imageUrl: string;
  imageRemoved?: boolean;
};

export type VocabTheme = {
  id: string;
  title: string;
  words: readonly VocabWord[];
};

export type VocabCard = {
  id: string;
  label: string;
  formatted: string;
  imageUrl: string;
  imageRemoved?: boolean;
};

export type VocabLabel = {
  cardId: string;
  formatted: string;
};

export type VocabSheet = {
  templateId: string;
  access: SheetAccess;
  mode: VocabMode;
  script: ScriptId;
  themeId: string;
  themeTitle: string;
  seed: number;
  title: string;
  instruction: string;
  cards: VocabCard[];
  labels: VocabLabel[];
};
