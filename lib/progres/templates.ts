import { assertSingleFreeTemplate, FicheError, type SheetAccess } from "@/lib/fiches/access";

import type { LegendEntry, MarkStyle, ProgressTemplate } from "@/lib/progres/types";

export const DEFAULT_SKILLS = [
  "Compter jusqu'à 10",
  "Reconnaître les chiffres",
  "Écrire son prénom",
  "Découper sur le trait",
  "Nommer les couleurs",
  "Lire un mot",
] as const;

export const MAX_CLASS_SKILLS = 12;
export const MAX_STUDENT_SKILLS = 12;
export const MAX_STUDENTS = 30;
export const MAX_PERIODS = 5;
export const MAX_SKILL_LENGTH = 80;

export const STAR_LEGEND: readonly LegendEntry[] = [
  { label: "Pas encore", hex: "#e23d3d" },
  { label: "En cours", hex: "#f7c948" },
  { label: "Acquis", hex: "#3cb371" },
];

export const CHECK_LEGEND: readonly LegendEntry[] = [
  { label: "Case vide : pas encore évalué", hex: "#ffffff" },
  { label: "Case cochée : acquis", hex: "#1c2857" },
];

function model(
  input: Omit<ProgressTemplate, "access"> & { access?: SheetAccess },
): ProgressTemplate {
  return {
    ...input,
    access: input.access ?? "premium",
  };
}

export const PROGRESS_TEMPLATES: readonly ProgressTemplate[] = [
  model({
    id: "classe-cases",
    title: "Classe, cases à cocher",
    hint: "Une grille pour toute la classe, avec des cases.",
    access: "free",
    scope: "classe",
    mark: "cases",
  }),
  model({
    id: "classe-etoiles",
    title: "Classe, étoiles de couleur",
    hint: "Une étoile à colorier pour chaque compétence.",
    scope: "classe",
    mark: "etoiles",
  }),
  model({
    id: "eleve-cases",
    title: "Un élève, cases à cocher",
    hint: "Le suivi d'un seul élève, période par période.",
    scope: "eleve",
    mark: "cases",
  }),
  model({
    id: "eleve-etoiles",
    title: "Un élève, étoiles de couleur",
    hint: "Des étoiles à colorier pour un élève.",
    scope: "eleve",
    mark: "etoiles",
  }),
];

const BY_ID = new Map(PROGRESS_TEMPLATES.map((template) => [template.id, template]));

export function getProgressTemplate(id: string): ProgressTemplate {
  const template = BY_ID.get(id);
  if (!template) {
    throw new FicheError("Ce modèle est introuvable.");
  }
  return template;
}

export function legendFor(mark: MarkStyle): LegendEntry[] {
  return (mark === "etoiles" ? STAR_LEGEND : CHECK_LEGEND).map((entry) => ({ ...entry }));
}

export function assertProgressCatalog(
  templates: readonly ProgressTemplate[] = PROGRESS_TEMPLATES,
): void {
  assertSingleFreeTemplate(templates, "Progrès");
  const free = templates.find((template) => template.access === "free");
  if (free?.id !== "classe-cases") {
    throw new FicheError("L'exemple gratuit doit être la grille de classe à cases.");
  }
}

export function cleanLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0);
}

assertProgressCatalog();
