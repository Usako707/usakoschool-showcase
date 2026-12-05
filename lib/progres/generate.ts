import {
  teacherFicheEntitlements,
  FicheError,
  isTemplateUnlocked,
  type TeacherFicheEntitlements,
} from "@/lib/fiches/access";
import {
  getProgressTemplate,
  legendFor,
  MAX_CLASS_SKILLS,
  MAX_PERIODS,
  MAX_SKILL_LENGTH,
  MAX_STUDENT_SKILLS,
  MAX_STUDENTS,
} from "@/lib/progres/templates";
import type { ProgressSheet } from "@/lib/progres/types";

export type GenerateProgressInput = {
  templateId: string;
  title?: string;
  className?: string;
  studentName?: string;
  skills: readonly string[];
  studentNames?: readonly string[];
  studentCount?: number;
  periodCount?: number;
  entitlements?: TeacherFicheEntitlements;
};

function cleanList(values: readonly string[]): string[] {
  return values
    .map((value) => value.replace(/\s+/g, " ").trim())
    .filter((value) => value.length > 0);
}

export function generateProgressSheet(input: GenerateProgressInput): ProgressSheet {
  const template = getProgressTemplate(input.templateId);
  const entitlements = input.entitlements ?? teacherFicheEntitlements();
  if (!isTemplateUnlocked(template, entitlements)) {
    throw new FicheError("Ce modèle n'est pas encore disponible.");
  }

  const skills = cleanList(input.skills);
  if (skills.length === 0) {
    throw new FicheError("Ajoute au moins une compétence.");
  }
  const skillMax = template.scope === "classe" ? MAX_CLASS_SKILLS : MAX_STUDENT_SKILLS;
  if (skills.length > skillMax) {
    throw new FicheError(
      template.scope === "classe"
        ? "Douze compétences maximum pour la classe."
        : "Douze compétences maximum pour un élève.",
    );
  }
  for (const skill of skills) {
    if (skill.length > MAX_SKILL_LENGTH) {
      throw new FicheError("Une compétence est trop longue.");
    }
  }

  const className = input.className?.replace(/\s+/g, " ").trim() || "Ma classe";
  const title = input.title?.replace(/\s+/g, " ").trim() || "Tableau de progrès";
  const names = cleanList(input.studentNames ?? []);

  let students: string[];
  if (template.scope === "eleve") {
    const name = input.studentName?.replace(/\s+/g, " ").trim() || names[0] || "Élève";
    students = [name];
  } else if (names.length > 0) {
    if (names.length > MAX_STUDENTS) {
      throw new FicheError("Trente élèves maximum sur une fiche.");
    }
    students = names;
  } else {
    const count = input.studentCount ?? 10;
    if (!Number.isInteger(count) || count < 1 || count > MAX_STUDENTS) {
      throw new FicheError("Choisis entre 1 et 30 élèves.");
    }
    students = Array.from({ length: count }, (_, index) => `Élève ${index + 1}`);
  }

  let periods: string[] = [];
  if (template.scope === "eleve") {
    const count = input.periodCount ?? 3;
    if (!Number.isInteger(count) || count < 1 || count > MAX_PERIODS) {
      throw new FicheError("Choisis entre 1 et 5 périodes.");
    }
    periods = Array.from({ length: count }, (_, index) => `Période ${index + 1}`);
  }

  return {
    templateId: template.id,
    access: template.access,
    scope: template.scope,
    mark: template.mark,
    title,
    className,
    studentName: students[0] ?? "Élève",
    skills,
    students,
    periods,
    legend: legendFor(template.mark),
  };
}
