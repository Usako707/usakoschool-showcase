import { assertSingleFreeTemplate, FicheError, type SheetAccess } from "@/lib/fiches/access";

import type { FicheVariant, MathsCpMode, MathsCpTemplate } from "@/lib/maths-cp/types";

function model(input: Omit<MathsCpTemplate, "access"> & { access?: SheetAccess }): MathsCpTemplate {
  return {
    ...input,
    access: input.access ?? "premium",
  };
}

export const MATHS_CP_TEMPLATES: readonly MathsCpTemplate[] = [
  model({
    id: "decomposer-nombre",
    mode: "decomposer",
    title: "Décomposer un nombre",
    hint: "Un nombre en haut, puis des additions à compléter, comme 5 + ...",
    access: "free",
  }),
  model({
    id: "dessine-les-pommes",
    mode: "pommes",
    title: "Dessine les pommes",
    hint: "Un tableau nombre / case vide. La première ligne montre un exemple.",
  }),
  model({
    id: "relier-calculs",
    mode: "relier",
    title: "Relier",
    hint: "Des nombres et des calculs à relier. Les points restent dans le couloir du milieu.",
  }),
];

const BY_ID = new Map(MATHS_CP_TEMPLATES.map((template) => [template.id, template]));

export function getMathsCpTemplate(id: string): MathsCpTemplate {
  const template = BY_ID.get(id);
  if (!template) {
    throw new FicheError("Ce modèle est introuvable.");
  }
  return template;
}

export function assertMathsCpCatalog(
  templates: readonly MathsCpTemplate[] = MATHS_CP_TEMPLATES,
): void {
  assertSingleFreeTemplate(templates, "Maths CP");
  const free = templates.find((template) => template.access === "free");
  if (free?.id !== "decomposer-nombre") {
    throw new FicheError("L'exemple gratuit doit être Décomposer un nombre.");
  }
  const modes = new Set<MathsCpMode>();
  for (const template of templates) {
    modes.add(template.mode);
  }
  for (const mode of ["decomposer", "pommes", "relier"] as const) {
    if (!modes.has(mode)) {
      throw new FicheError(`Mode manquant: ${mode}`);
    }
  }
}

export function mathsCpInstruction(mode: MathsCpMode, variant: FicheVariant): string {
  if (variant === "corrige") {
    if (mode === "decomposer") return "Voici les additions complétées.";
    if (mode === "pommes") return "Voici les pommes de chaque case.";
    return "Voici les paires reliées.";
  }
  if (mode === "decomposer") {
    return "Complète chaque addition pour retrouver le nombre écrit en haut.";
  }
  if (mode === "pommes") {
    return "Regarde l'exemple. Dessine autant de pommes que le nombre indiqué.";
  }
  return "Relie chaque nombre ou chaque calcul à son égal.";
}

/**
 * Consigne affichée sur la fiche. L'élève voit la consigne de la fiche (celle du
 * modèle, ou celle que la personne a écrite). Le corrigé garde son texte fixe.
 */
export function mathsCpSheetInstruction(
  sheet: { mode: MathsCpMode; instruction: string },
  variant: FicheVariant,
): string {
  return variant === "corrige" ? mathsCpInstruction(sheet.mode, "corrige") : sheet.instruction;
}

assertMathsCpCatalog();
