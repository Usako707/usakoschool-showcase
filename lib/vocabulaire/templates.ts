import { assertSingleFreeTemplate, FicheError, type SheetAccess } from "@/lib/fiches/access";

import type { VocabMode, VocabTemplate } from "@/lib/vocabulaire/types";

function model(input: Omit<VocabTemplate, "access"> & { access?: SheetAccess }): VocabTemplate {
  return {
    ...input,
    access: input.access ?? "premium",
  };
}

export const VOCAB_TEMPLATES: readonly VocabTemplate[] = [
  model({
    id: "relier-image-mot",
    mode: "relier",
    title: "Relier l'image au mot",
    hint: "Les images d'un côté, les mots mélangés de l'autre.",
    access: "free",
  }),
  model({
    id: "ecrire-le-mot",
    mode: "ecrire",
    title: "Écrire le mot",
    hint: "L'image est seule. L'élève écrit le mot.",
  }),
  model({
    id: "etiquettes-a-decouper",
    mode: "etiquettes",
    title: "Étiquettes à découper",
    hint: "Découpe les mots en pointillés et colle-les dans la case sous l'image.",
  }),
];

const BY_ID = new Map(VOCAB_TEMPLATES.map((template) => [template.id, template]));

export function getVocabTemplate(id: string): VocabTemplate {
  const template = BY_ID.get(id);
  if (!template) {
    throw new FicheError("Ce modèle est introuvable.");
  }
  return template;
}

export function assertVocabCatalog(templates: readonly VocabTemplate[] = VOCAB_TEMPLATES): void {
  assertSingleFreeTemplate(templates, "Vocabulaire");
  const free = templates.find((template) => template.access === "free");
  if (free?.id !== "relier-image-mot") {
    throw new FicheError("L'exemple gratuit doit être Relier l'image au mot.");
  }
  const modes = new Set<VocabMode>();
  for (const template of templates) {
    modes.add(template.mode);
  }
  for (const mode of ["relier", "ecrire", "etiquettes"] as const) {
    if (!modes.has(mode)) {
      throw new FicheError(`Mode manquant: ${mode}`);
    }
  }
}

assertVocabCatalog();
