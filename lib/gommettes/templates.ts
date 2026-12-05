import { assertSingleFreeTemplate, FicheError, type SheetAccess } from "@/lib/fiches/access";

import type { LevelId, MathMode, MathTemplate } from "@/lib/gommettes/types";

const ALL_LEVELS: readonly LevelId[] = ["PS", "MS", "GS", "CP", "CE1", "CE2"];

function model(input: Omit<MathTemplate, "access"> & { access?: SheetAccess }): MathTemplate {
  return {
    ...input,
    access: input.access ?? "premium",
  };
}

export const MATH_TEMPLATES: readonly MathTemplate[] = [
  model({
    id: "compter-gommettes",
    mode: "compter",
    title: "Compter les gommettes",
    hint: "Compte les points et écris le nombre.",
    access: "free",
    levels: ALL_LEVELS,
  }),
  model({
    id: "coller-gommettes",
    mode: "coller",
    title: "Coller les gommettes",
    hint: "Le nombre est écrit. Colle autant de gommettes.",
    levels: ALL_LEVELS,
  }),
  model({
    id: "dominos-somme",
    mode: "dominos",
    title: "Dominos à additionner",
    hint: "Additionne les deux moitiés du domino.",
    levels: ALL_LEVELS,
  }),
  model({
    id: "dominos-associer",
    mode: "associer",
    title: "Associer le domino au résultat",
    hint: "Relie chaque domino au bon résultat.",
    levels: ALL_LEVELS,
  }),
  model({
    id: "jeu-decoupage",
    mode: "decoupage",
    title: "Jeu à découper",
    hint: "Découpe les cartes en pointillés et associe-les.",
    levels: ALL_LEVELS,
  }),
  model({
    id: "tableaux-multiplication",
    mode: "tableaux",
    title: "Tableaux de multiplication",
    hint: "Compte les lignes et les colonnes, puis écris le produit.",
    levels: ["CE1", "CE2"],
  }),
];

const BY_ID = new Map(MATH_TEMPLATES.map((template) => [template.id, template]));

export function getMathTemplate(id: string): MathTemplate {
  const template = BY_ID.get(id);
  if (!template) {
    throw new FicheError(`Modèle inconnu: ${id}`);
  }
  return template;
}

export function templatesForLevel(levelId: LevelId): MathTemplate[] {
  return MATH_TEMPLATES.filter((template) => template.levels.includes(levelId));
}

export function assertMathCatalog(templates: readonly MathTemplate[] = MATH_TEMPLATES): void {
  assertSingleFreeTemplate(templates, "Gommettes");
  const free = templates.find((template) => template.access === "free");
  if (free?.mode !== "compter") {
    throw new FicheError("L'exemple gratuit doit être le comptage de gommettes.");
  }
  for (const template of templates) {
    if (template.levels.length === 0) {
      throw new FicheError(`${template.id}: aucun niveau.`);
    }
    if (template.mode === "tableaux") {
      const allowed = template.levels.every((level) => level === "CE1" || level === "CE2");
      if (!allowed) {
        throw new FicheError("Les tableaux sont réservés au CE1 et au CE2.");
      }
    }
  }
}

export function mathInstruction(mode: MathMode, variant: "eleve" | "corrige"): string {
  if (variant === "corrige") {
    if (mode === "compter") return "Voici le nombre de gommettes de chaque case.";
    if (mode === "coller") return "Voici les gommettes déjà collées.";
    if (mode === "dominos") return "Voici le résultat de chaque domino.";
    if (mode === "associer") return "Voici la lettre de chaque résultat.";
    if (mode === "decoupage") return "Voici chaque image avec son nombre.";
    return "Voici la multiplication et le résultat de chaque tableau.";
  }
  if (mode === "compter") return "Compte les gommettes, puis écris le nombre.";
  if (mode === "coller") return "Colle autant de gommettes que le nombre écrit.";
  if (mode === "dominos") return "Additionne les deux moitiés du domino, puis écris le résultat.";
  if (mode === "associer") return "Relie chaque domino au bon résultat.";
  if (mode === "decoupage") {
    return "Découpe les cartes le long des pointillés, puis associe chaque image au bon nombre.";
  }
  return "Écris la multiplication du tableau, puis le résultat.";
}

/** Petite section : la quantité se voit, elle ne s'écrit pas. */
export function pointsInstruction(mode: MathMode, variant: "eleve" | "corrige"): string {
  if (variant === "corrige") {
    if (mode === "compter") return "La carte entourée a autant de points que d'animaux.";
    if (mode === "coller") return "Les gommettes collées sont aussi nombreuses que les points.";
    if (mode === "dominos") return "La carte entourée a autant de points que d'animaux.";
    if (mode === "associer") return "Chaque domino est relié à sa carte de points.";
    if (mode === "decoupage") return "Chaque image est associée à sa carte de points.";
    return mathInstruction(mode, variant);
  }
  if (mode === "compter") return "Entoure la carte qui a autant de points que d'animaux.";
  if (mode === "coller") return "Colle autant de gommettes qu'il y a de points.";
  if (mode === "dominos") {
    return "Entoure la carte qui a autant de points que d'animaux sur le domino.";
  }
  if (mode === "associer") return "Relie chaque domino à la carte qui a autant de points.";
  if (mode === "decoupage") {
    return "Découpe les cartes, puis associe chaque image à la carte qui a autant de points.";
  }
  return mathInstruction(mode, variant);
}

assertMathCatalog();
