import { assertSingleFreeTemplate, FicheError, type SheetAccess } from "@/lib/fiches/access";

import type { FicheVariant, LectureMode, LectureTemplate } from "@/lib/lecture/types";

function model(input: Omit<LectureTemplate, "access"> & { access?: SheetAccess }): LectureTemplate {
  return {
    ...input,
    access: input.access ?? "premium",
  };
}

export const LECTURE_TEMPLATES: readonly LectureTemplate[] = [
  model({
    id: "syllabes-simples",
    mode: "simple",
    title: "Syllabes simples",
    hint: "Une grille 4 x 4 avec des syllabes faciles, puis une petite phrase.",
    access: "free",
  }),
  model({
    id: "syllabes-complexes",
    mode: "complexe",
    title: "Syllabes plus complexes",
    hint: "La même grille, avec des syllabes comme dru, dar, dor, dir.",
  }),
];

const BY_ID = new Map(LECTURE_TEMPLATES.map((template) => [template.id, template]));

export function getLectureTemplate(id: string): LectureTemplate {
  const template = BY_ID.get(id);
  if (!template) {
    throw new FicheError("Ce modèle est introuvable.");
  }
  return template;
}

export function assertLectureCatalog(
  templates: readonly LectureTemplate[] = LECTURE_TEMPLATES,
): void {
  assertSingleFreeTemplate(templates, "Lecture");
  const free = templates.find((template) => template.access === "free");
  if (free?.id !== "syllabes-simples") {
    throw new FicheError("L'exemple gratuit doit être Syllabes simples.");
  }
  const modes = new Set<LectureMode>();
  for (const template of templates) {
    modes.add(template.mode);
  }
  for (const mode of ["simple", "complexe"] as const) {
    if (!modes.has(mode)) {
      throw new FicheError(`Mode manquant: ${mode}`);
    }
  }
}

export function lectureInstruction(variant: FicheVariant): string {
  if (variant === "corrige") {
    return "Voici la phrase. Les lettres du son travaillé sont soulignées.";
  }
  return "Lis les syllabes à voix haute. Puis lis la phrase.";
}

/**
 * Consigne affichée sur la fiche. L'élève voit la consigne de la fiche (celle du
 * modèle, ou celle que la personne a écrite). Le corrigé garde son texte fixe.
 */
export function lectureSheetInstruction(
  sheet: { instruction: string },
  variant: FicheVariant,
): string {
  return variant === "corrige" ? lectureInstruction("corrige") : sheet.instruction;
}

assertLectureCatalog();
