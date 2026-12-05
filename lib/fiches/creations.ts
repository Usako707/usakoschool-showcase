import { parseScheduleConfig, type ScheduleConfig } from "@/lib/emploi-du-temps/model";
import {
  FicheError,
  teacherFicheEntitlements,
  type TeacherFicheEntitlements,
} from "@/lib/fiches/access";
import {
  customKindFor,
  type ArrayChoice,
  type CountChoice,
  type CustomMathChoices,
  type PairChoice,
} from "@/lib/gommettes/custom";
import { generateMathSheet } from "@/lib/gommettes/generate";
import { getMathLevel } from "@/lib/gommettes/levels";
import { getMathTemplate } from "@/lib/gommettes/templates";
import type { LevelId } from "@/lib/gommettes/types";
import { generateProgressSheet } from "@/lib/progres/generate";
import { MAX_PERIODS, MAX_STUDENTS, getProgressTemplate } from "@/lib/progres/templates";
import { REJECT_TEACHER_IMAGES, type TeacherImageAccess } from "@/lib/teacher-images/format";
import { prepareCustomWords } from "@/lib/vocabulaire/custom";
import { generateVocabSheet } from "@/lib/vocabulaire/generate";
import { getVocabTemplate } from "@/lib/vocabulaire/templates";
import { getVocabTheme } from "@/lib/vocabulaire/themes";
import type { ScriptId } from "@/lib/vocabulaire/types";

export const FICHE_TOOLS = ["vocabulaire", "gommettes", "progres", "emploi_du_temps"] as const;
export type FicheTool = (typeof FICHE_TOOLS)[number];

export const MAX_CREATION_NAME = 80;
export const MIN_CREATION_NAME = 2;
export const MAX_CREATIONS_PER_TEACHER = 40;
export const MAX_TEXT_LENGTH = 1500;

const LEVELS = new Set<LevelId>(["PS", "MS", "GS", "CP", "CE1", "CE2"]);
const SCRIPTS = new Set<ScriptId>(["capitales", "script", "cursive"]);
const FORBIDDEN_KEYS = new Set(["share", "shared", "shares", "resourceId", "publish", "public"]);

export type VocabCreationConfig = {
  version: 1;
  templateId: string;
  script: ScriptId;
  source: "theme" | "custom";
  themeId: string;
  seed: number;
  words: Array<{ id: string; label: string }>;
};

export type GommetteCreationConfig = {
  version: 1;
  templateId: string;
  levelId: LevelId;
  seed: number;
  source: "auto" | "custom";
  choices: CustomMathChoices | null;
};

export type ProgressCreationConfig = {
  version: 1;
  templateId: string;
  title: string;
  className: string;
  studentName: string;
  skillsText: string;
  namesText: string;
  studentCount: number;
  periodCount: number;
};

export type ScheduleCreationConfig = ScheduleConfig;

export type CreationConfig =
  | VocabCreationConfig
  | GommetteCreationConfig
  | ProgressCreationConfig
  | ScheduleCreationConfig;

export type TeacherCreation = {
  id: string;
  tool: FicheTool;
  name: string;
  config: CreationConfig;
  createdAt: string;
  updatedAt: string;
};

export type TeacherCreationListItem = {
  id: string;
  tool: FicheTool;
  name: string;
  config: CreationConfig | null;
  invalid: boolean;
  createdAt: string;
  updatedAt: string;
};

export function isFicheTool(value: unknown): value is FicheTool {
  return typeof value === "string" && (FICHE_TOOLS as readonly string[]).includes(value);
}

export function isVocabConfig(config: CreationConfig): config is VocabCreationConfig {
  return "script" in config;
}

export function isGommetteConfig(config: CreationConfig): config is GommetteCreationConfig {
  return "levelId" in config;
}

export function isProgressConfig(config: CreationConfig): config is ProgressCreationConfig {
  return "skillsText" in config;
}

export function isScheduleConfig(config: CreationConfig): config is ScheduleCreationConfig {
  return "rows" in config && "wednesday" in config;
}

export function parseCreationName(value: unknown): string {
  if (typeof value !== "string") {
    throw new FicheError("Donne un nom à ta création.");
  }
  const name = value.replace(/\s+/g, " ").trim();
  if (name.length < MIN_CREATION_NAME) {
    throw new FicheError("Le nom doit faire au moins 2 caractères.");
  }
  if (name.length > MAX_CREATION_NAME) {
    throw new FicheError("Le nom est trop long.");
  }
  return name;
}

export function duplicateCreationName(name: string): string {
  const prefix = "Copie de ";
  const next = name.startsWith(prefix) ? name : `${prefix}${name}`;
  return next.slice(0, MAX_CREATION_NAME);
}

export function parseCreationConfig(
  tool: FicheTool,
  raw: unknown,
  access: TeacherImageAccess = REJECT_TEACHER_IMAGES,
  // Sans précision, aucun droit Premium : le serveur doit passer le droit réel.
  entitlements: TeacherFicheEntitlements = teacherFicheEntitlements(),
): CreationConfig {
  const record = asRecord(raw);
  assertNoShare(record);
  if (tool === "vocabulaire") {
    return parseVocabConfig(record, access, entitlements);
  }
  if (tool === "gommettes") {
    return parseGommetteConfig(record, entitlements);
  }
  if (tool === "emploi_du_temps") {
    return parseScheduleConfig(record);
  }
  return parseProgressConfig(record, entitlements);
}

function parseVocabConfig(
  record: Record<string, unknown>,
  access: TeacherImageAccess,
  entitlements: TeacherFicheEntitlements,
): VocabCreationConfig {
  assertKeys(record, ["version", "templateId", "script", "source", "themeId", "seed", "words"]);
  const script = record.script;
  const source = record.source;
  if (typeof script !== "string" || !SCRIPTS.has(script as ScriptId)) {
    throw new FicheError("Cette écriture n'est pas disponible.");
  }
  if (source !== "theme" && source !== "custom") {
    throw new FicheError("Choisis un thème ou tes propres images.");
  }
  const themeId = readShortText(record.themeId, "Ce thème est introuvable.");
  const templateId = readShortText(record.templateId, "Ce modèle est introuvable.");
  getVocabTemplate(templateId);
  getVocabTheme(themeId);
  const seed = readSeed(record.seed);
  const words = readWordDrafts(record.words);
  const config: VocabCreationConfig = {
    version: readVersion(record.version),
    templateId,
    script: script as ScriptId,
    source,
    themeId,
    seed,
    words: source === "custom" ? words : [],
  };
  if (source === "theme" && words.length > 0) {
    throw new FicheError("Les mots personnels vont avec le mode personnalisé.");
  }
  generateVocabSheet({
    templateId,
    themeId,
    script: config.script,
    seed,
    entitlements,
    ...(source === "custom" ? { words, images: access } : {}),
  });
  if (source === "custom") {
    config.words = prepareCustomWords(words, access).map((word) => ({
      id: word.id,
      label: word.label,
    }));
  }
  return config;
}

function parseGommetteConfig(
  record: Record<string, unknown>,
  entitlements: TeacherFicheEntitlements,
): GommetteCreationConfig {
  assertKeys(record, ["version", "templateId", "levelId", "seed", "source", "choices"]);
  const levelId = record.levelId;
  const source = record.source;
  if (typeof levelId !== "string" || !LEVELS.has(levelId as LevelId)) {
    throw new FicheError("Ce niveau est inconnu.");
  }
  if (source !== "auto" && source !== "custom") {
    throw new FicheError("Choisis les nombres automatiques ou tes propres valeurs.");
  }
  const templateId = readShortText(record.templateId, "Ce modèle est introuvable.");
  const template = getMathTemplate(templateId);
  const level = getMathLevel(levelId as LevelId);
  const seed = readSeed(record.seed);
  const choices = source === "custom" ? readChoices(record.choices, template.mode, level.id) : null;
  if (source === "auto" && record.choices !== null) {
    throw new FicheError("Les choix personnels vont avec le mode personnalisé.");
  }
  const config: GommetteCreationConfig = {
    version: readVersion(record.version),
    templateId,
    levelId: level.id,
    seed,
    source,
    choices,
  };
  generateMathSheet({
    templateId,
    levelId: level.id,
    seed,
    entitlements,
    ...(choices ? { custom: choices } : {}),
  });
  return config;
}

function parseProgressConfig(
  record: Record<string, unknown>,
  entitlements: TeacherFicheEntitlements,
): ProgressCreationConfig {
  assertKeys(record, [
    "version",
    "templateId",
    "title",
    "className",
    "studentName",
    "skillsText",
    "namesText",
    "studentCount",
    "periodCount",
  ]);
  const templateId = readShortText(record.templateId, "Ce modèle est introuvable.");
  getProgressTemplate(templateId);
  const title = readBoundedText(record.title, 80);
  const className = readBoundedText(record.className, 80);
  const studentName = readBoundedText(record.studentName, 80);
  const skillsText = readBoundedText(record.skillsText, MAX_TEXT_LENGTH);
  const namesText = readBoundedText(record.namesText, MAX_TEXT_LENGTH);
  const studentCount = readInt(
    record.studentCount,
    1,
    MAX_STUDENTS,
    "Choisis entre 1 et 30 élèves.",
  );
  const periodCount = readInt(record.periodCount, 1, MAX_PERIODS, "Choisis entre 1 et 5 périodes.");
  const skills = skillsText
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0);
  if (skills.length > 0) {
    generateProgressSheet({
      templateId,
      title,
      className,
      studentName,
      skills,
      studentNames: namesText
        .split(/\r?\n/)
        .map((line) => line.replace(/\s+/g, " ").trim())
        .filter((line) => line.length > 0),
      studentCount,
      periodCount,
      entitlements,
    });
  }
  return {
    version: readVersion(record.version),
    templateId,
    title,
    className,
    studentName,
    skillsText,
    namesText,
    studentCount,
    periodCount,
  };
}

/** Choix personnels d'une fiche de gommettes, vérifiés comme dans « Mes créations ». */
export function parseGommetteChoices(
  raw: unknown,
  mode: Parameters<typeof customKindFor>[0],
  levelId: LevelId,
): CustomMathChoices {
  return readChoices(raw, mode, levelId);
}

function readChoices(
  raw: unknown,
  mode: Parameters<typeof customKindFor>[0],
  levelId: LevelId,
): CustomMathChoices {
  const record = asRecord(raw);
  assertNoShare(record);
  const kind = customKindFor(mode, levelId);
  if (record.kind !== kind) {
    throw new FicheError("Ces choix ne vont pas avec ce modèle.");
  }
  if (!Array.isArray(record.items)) {
    throw new FicheError("Ajoute au moins une case.");
  }
  if (kind === "counts") {
    assertKeys(record, ["kind", "items"]);
    return { kind, items: record.items.map(readCountChoice) };
  }
  if (kind === "pairs") {
    assertKeys(record, ["kind", "items"]);
    return { kind, items: record.items.map(readPairChoice) };
  }
  assertKeys(record, ["kind", "items"]);
  return { kind: "arrays", items: record.items.map(readArrayChoice) };
}

function readCountChoice(raw: unknown): CountChoice {
  const record = asRecord(raw);
  assertKeys(record, ["count", "imageId"]);
  if (typeof record.count !== "number") {
    throw new FicheError("Choisis un nombre entier.");
  }
  return { count: record.count, imageId: readImageId(record.imageId) };
}

function readPairChoice(raw: unknown): PairChoice {
  const record = asRecord(raw);
  assertKeys(record, ["left", "right", "leftImageId", "rightImageId"]);
  if (typeof record.left !== "number" || typeof record.right !== "number") {
    throw new FicheError("Choisis un nombre entier.");
  }
  return {
    left: record.left,
    right: record.right,
    leftImageId: readImageId(record.leftImageId),
    rightImageId: readImageId(record.rightImageId),
  };
}

function readArrayChoice(raw: unknown): ArrayChoice {
  const record = asRecord(raw);
  assertKeys(record, ["rows", "cols", "imageId"]);
  if (typeof record.rows !== "number" || typeof record.cols !== "number") {
    throw new FicheError("Choisis un nombre entier.");
  }
  return { rows: record.rows, cols: record.cols, imageId: readImageId(record.imageId) };
}

function readImageId(value: unknown): string | null {
  if (value === null) {
    return null;
  }
  if (typeof value !== "string" || value.length > 80) {
    throw new FicheError("Cette image n'est pas dans la banque.");
  }
  return value;
}

function readWordDrafts(raw: unknown): Array<{ id: string; label: string }> {
  if (!Array.isArray(raw)) {
    throw new FicheError("Choisis les images de la fiche.");
  }
  return raw.map((item) => {
    const record = asRecord(item);
    assertKeys(record, ["id", "label"]);
    if (typeof record.id !== "string" || typeof record.label !== "string") {
      throw new FicheError("Cette image n'est pas dans la banque.");
    }
    return { id: record.id, label: record.label };
  });
}

function readVersion(value: unknown): 1 {
  if (value !== 1) {
    throw new FicheError("Cette création vient d'une version plus récente.");
  }
  return 1;
}

function readSeed(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 1_000_000_000) {
    throw new FicheError("Le mélange de la fiche est invalide.");
  }
  return value;
}

function readShortText(value: unknown, message: string): string {
  if (typeof value !== "string") {
    throw new FicheError(message);
  }
  const text = value.trim();
  if (!text || text.length > 80) {
    throw new FicheError(message);
  }
  return text;
}

function readBoundedText(value: unknown, max: number): string {
  if (typeof value !== "string") {
    throw new FicheError("Un texte de la fiche est invalide.");
  }
  const text = value.replace(/\r\n/g, "\n");
  if (text.length > max) {
    throw new FicheError("Un texte de la fiche est trop long.");
  }
  return text;
}

function readInt(value: unknown, min: number, max: number, message: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new FicheError(message);
  }
  return value;
}

function asRecord(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new FicheError("La configuration est incomplète.");
  }
  return raw as Record<string, unknown>;
}

function assertNoShare(record: Record<string, unknown>) {
  for (const key of Object.keys(record)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new FicheError("Le partage vers les ressources n'est pas disponible.");
    }
  }
}

function assertKeys(record: Record<string, unknown>, allowed: readonly string[]) {
  assertNoShare(record);
  const known = new Set(allowed);
  for (const key of Object.keys(record)) {
    if (!known.has(key)) {
      throw new FicheError("Ce réglage n'est pas reconnu.");
    }
  }
  for (const key of allowed) {
    if (!(key in record)) {
      throw new FicheError("La configuration est incomplète.");
    }
  }
}
