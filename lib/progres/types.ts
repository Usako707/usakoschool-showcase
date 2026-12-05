import type { SheetAccess } from "@/lib/fiches/access";

export type ProgressScope = "classe" | "eleve";

export type MarkStyle = "cases" | "etoiles";

export type FicheVariant = "eleve" | "corrige";

export type ProgressTemplate = {
  id: string;
  title: string;
  hint: string;
  access: SheetAccess;
  scope: ProgressScope;
  mark: MarkStyle;
};

export type LegendEntry = {
  label: string;
  hex: string;
};

export type ProgressSheet = {
  templateId: string;
  access: SheetAccess;
  scope: ProgressScope;
  mark: MarkStyle;
  title: string;
  className: string;
  studentName: string;
  skills: string[];
  students: string[];
  periods: string[];
  legend: LegendEntry[];
};
