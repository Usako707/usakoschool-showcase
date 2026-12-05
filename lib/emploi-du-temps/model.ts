import { FicheError } from "@/lib/fiches/access";

// Emploi du temps de maternelle. Tout est pur ici : l'atelier, le PDF et la
// sauvegarde dans Mes créations partagent les mêmes règles.

export const SCHEDULE_DAYS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi"] as const;
export type ScheduleDay = (typeof SCHEDULE_DAYS)[number];

// Jours cochables à part le mercredi, qui a son propre réglage.
export const REGULAR_DAYS = ["lundi", "mardi", "jeudi", "vendredi"] as const;
export type RegularDay = (typeof REGULAR_DAYS)[number];

export const DAY_LABELS: Record<ScheduleDay, string> = {
  lundi: "Lundi",
  mardi: "Mardi",
  mercredi: "Mercredi",
  jeudi: "Jeudi",
  vendredi: "Vendredi",
};

export const WEDNESDAY_MODES = ["aucun", "matin", "journee"] as const;
export type WednesdayMode = (typeof WEDNESDAY_MODES)[number];

export const WEDNESDAY_LABELS: Record<WednesdayMode, string> = {
  aucun: "Pas de mercredi",
  matin: "Mercredi matin seulement",
  journee: "Mercredi toute la journée",
};

export const ACTIVITY_KINDS = [
  "accueil",
  "rituels",
  "ateliers",
  "motricite",
  "recreation",
  "repos",
  "repas",
  "autre",
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

// Couleurs pastel. Le texte reste bleu nuit (#1c2857) sur chaque fond, avec un
// contraste supérieur à 10:1, à l'écran comme à l'impression.
export const ACTIVITY_STYLES: Record<ActivityKind, { label: string; fill: string }> = {
  accueil: { label: "Accueil", fill: "#FFF0B8" },
  rituels: { label: "Rituels, regroupement", fill: "#FFD9E2" },
  ateliers: { label: "Ateliers", fill: "#D7E8FF" },
  motricite: { label: "Motricité", fill: "#D3F2DD" },
  recreation: { label: "Récréation", fill: "#FFE1C6" },
  repos: { label: "Sieste, repos", fill: "#E6DDFF" },
  repas: { label: "Repas, goûter", fill: "#D5F3F1" },
  autre: { label: "Autre", fill: "#ECEFF3" },
};

export const PLAIN_FILL = "#FFFFFF";
export const OFF_FILL = "#F1F3F6";

export const MAX_ROWS = 20;
export const MAX_CELL_TEXT = 60;
export const MAX_HEADER_TEXT = 80;
// Un créneau qui commence avant midi est un créneau du matin.
export const NOON = 12 * 60;
// Un trou d'au moins 30 minutes entre deux lignes sépare le matin de l'après-midi.
export const BREAK_GAP = 30;

export type ScheduleCell = { text: string; kind: ActivityKind };

export type ScheduleRow = {
  id: string;
  start: string;
  end: string;
  cells: Record<ScheduleDay, ScheduleCell>;
};

export type ScheduleConfig = {
  version: 1;
  title: string;
  className: string;
  teacherName: string;
  schoolYear: string;
  days: RegularDay[];
  wednesday: WednesdayMode;
  colors: boolean;
  rows: ScheduleRow[];
};

export type VisibleDay = { day: ScheduleDay; label: string; morningOnly: boolean };

const DEFAULT_SLOTS: Array<[string, string, string, ActivityKind]> = [
  ["08:30", "09:00", "Accueil", "accueil"],
  ["09:00", "09:20", "Rituels", "rituels"],
  ["09:20", "10:15", "Ateliers", "ateliers"],
  ["10:15", "10:35", "Récréation", "recreation"],
  ["10:35", "11:15", "Motricité", "motricite"],
  ["11:15", "11:30", "Rangement / chants", "rituels"],
  ["13:30", "15:00", "Sieste / repos", "repos"],
  ["15:00", "15:20", "Goûter", "repas"],
  ["15:20", "16:15", "Ateliers / jeux", "ateliers"],
  ["16:15", "16:30", "Regroupement / sortie", "rituels"],
];

let rowCounter = 0;

export function newRowId(): string {
  rowCounter += 1;
  const random = Math.random().toString(36).slice(2, 8);
  return `l${Date.now().toString(36)}${rowCounter.toString(36)}${random}`;
}

function sameCells(text: string, kind: ActivityKind): Record<ScheduleDay, ScheduleCell> {
  return {
    lundi: { text, kind },
    mardi: { text, kind },
    mercredi: { text, kind },
    jeudi: { text, kind },
    vendredi: { text, kind },
  };
}

export function defaultScheduleConfig(): ScheduleConfig {
  return {
    version: 1,
    title: "Emploi du temps",
    className: "",
    teacherName: "",
    schoolYear: "",
    days: [...REGULAR_DAYS],
    wednesday: "aucun",
    colors: true,
    rows: DEFAULT_SLOTS.map(([start, end, text, kind], index) => ({
      id: `defaut-${index + 1}`,
      start,
      end,
      cells: sameCells(text, kind),
    })),
  };
}

// Grille du PDF vierge : horaires et jours par défaut, cases vides, sans fond.
export function blankScheduleConfig(): ScheduleConfig {
  return { ...clearCells(defaultScheduleConfig()), colors: false };
}

export function parseTime(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function formatMinutes(total: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, total));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

// "08:30" devient "8h30".
export function formatTimeLabel(value: string): string {
  const minutes = parseTime(value);
  if (minutes === null) return value;
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`;
}

export function rowTimeLabel(row: Pick<ScheduleRow, "start" | "end">): string {
  return `${formatTimeLabel(row.start)} - ${formatTimeLabel(row.end)}`;
}

export function isMorningRow(row: Pick<ScheduleRow, "start">): boolean {
  const start = parseTime(row.start);
  return start !== null && start < NOON;
}

export function visibleDays(config: Pick<ScheduleConfig, "days" | "wednesday">): VisibleDay[] {
  const chosen = new Set<ScheduleDay>(config.days);
  if (config.wednesday !== "aucun") chosen.add("mercredi");
  return SCHEDULE_DAYS.filter((day) => chosen.has(day)).map((day) => ({
    day,
    label: day === "mercredi" && config.wednesday === "matin" ? "Mercredi matin" : DAY_LABELS[day],
    morningOnly: day === "mercredi" && config.wednesday === "matin",
  }));
}

// Une case est "fermée" le mercredi après-midi quand l'école n'a que le matin.
export function isCellOff(day: VisibleDay, row: Pick<ScheduleRow, "start">): boolean {
  return day.morningOnly && !isMorningRow(row);
}

export function cellFill(kind: ActivityKind, colors: boolean, off = false): string {
  if (off) return colors ? OFF_FILL : PLAIN_FILL;
  return colors ? ACTIVITY_STYLES[kind].fill : PLAIN_FILL;
}

export type LayoutCell = {
  day: ScheduleDay;
  text: string;
  kind: ActivityKind;
  off: boolean;
  fill: string;
};
export type LayoutLine =
  | { type: "slot"; rowId: string; timeLabel: string; cells: LayoutCell[] }
  | { type: "break" };

export type ScheduleLayout = {
  title: string;
  details: string[];
  days: VisibleDay[];
  lines: LayoutLine[];
};

// Vrai quand un trou d'au moins 30 minutes précède la ligne (pause du midi).
export function hasBreakBefore(rows: readonly ScheduleRow[], index: number): boolean {
  if (index <= 0 || index >= rows.length) return false;
  const end = parseTime(rows[index - 1].end);
  const start = parseTime(rows[index].start);
  return end !== null && start !== null && start - end >= BREAK_GAP;
}

// Ce que l'aperçu et le PDF dessinent, dans l'ordre.
export function buildScheduleLayout(config: ScheduleConfig): ScheduleLayout {
  const days = visibleDays(config);
  const lines: LayoutLine[] = [];
  config.rows.forEach((row, index) => {
    if (hasBreakBefore(config.rows, index)) {
      lines.push({ type: "break" });
    }
    lines.push({
      type: "slot",
      rowId: row.id,
      timeLabel: rowTimeLabel(row),
      cells: days.map((day) => {
        const cell = row.cells[day.day];
        const off = isCellOff(day, row);
        return {
          day: day.day,
          text: off ? "" : cell.text.trim(),
          kind: cell.kind,
          off,
          fill: cellFill(cell.kind, config.colors, off),
        };
      }),
    });
  });
  return {
    title: config.title.trim() || "Emploi du temps",
    details: [config.className, config.teacherName, config.schoolYear]
      .map((value) => value.trim())
      .filter((value) => value.length > 0),
    days,
    lines,
  };
}

// Vue téléphone : un seul jour à la fois. Si le jour voulu n'est plus coché,
// on prend le premier jour visible.
export function pickActiveDay(
  days: readonly VisibleDay[],
  wanted: ScheduleDay | null,
): VisibleDay | null {
  return days.find((day) => day.day === wanted) ?? days[0] ?? null;
}

export type DayViewLine =
  | { type: "slot"; row: ScheduleRow; index: number; cell: ScheduleCell; off: boolean }
  | { type: "break" };

// Les lignes d'un seul jour, dans l'ordre de la grille, avec la pause du midi.
export function dayViewLines(config: ScheduleConfig, day: VisibleDay): DayViewLine[] {
  const lines: DayViewLine[] = [];
  config.rows.forEach((row, index) => {
    if (hasBreakBefore(config.rows, index)) {
      lines.push({ type: "break" });
    }
    lines.push({ type: "slot", row, index, cell: row.cells[day.day], off: isCellOff(day, row) });
  });
  return lines;
}

export function scheduleProblems(config: ScheduleConfig): string[] {
  const problems: string[] = [];
  if (visibleDays(config).length === 0) {
    problems.push("Coche au moins un jour.");
  }
  config.rows.forEach((row, index) => {
    const start = parseTime(row.start);
    const end = parseTime(row.end);
    if (start === null || end === null) {
      problems.push(`Ligne ${index + 1} : l'horaire est incomplet.`);
    } else if (end <= start) {
      problems.push(`Ligne ${index + 1} : la fin doit venir après le début.`);
    }
  });
  return problems;
}

// "Tout vider" garde les lignes, les horaires, les jours et les couleurs.
export function clearCells(config: ScheduleConfig): ScheduleConfig {
  return {
    ...config,
    rows: config.rows.map((row) => ({
      ...row,
      cells: mapCells(row.cells, (cell) => ({ ...cell, text: "" })),
    })),
  };
}

export function updateCell(
  config: ScheduleConfig,
  rowId: string,
  day: ScheduleDay,
  patch: Partial<ScheduleCell>,
): ScheduleConfig {
  return mapRow(config, rowId, (row) => ({
    ...row,
    cells: { ...row.cells, [day]: { ...row.cells[day], ...patch } },
  }));
}

export function setRowKind(
  config: ScheduleConfig,
  rowId: string,
  kind: ActivityKind,
): ScheduleConfig {
  return mapRow(config, rowId, (row) => ({
    ...row,
    cells: mapCells(row.cells, (cell) => ({ ...cell, kind })),
  }));
}

export function setRowText(config: ScheduleConfig, rowId: string, text: string): ScheduleConfig {
  return mapRow(config, rowId, (row) => ({
    ...row,
    cells: mapCells(row.cells, (cell) => ({ ...cell, text })),
  }));
}

export function updateRowTime(
  config: ScheduleConfig,
  rowId: string,
  patch: Partial<Pick<ScheduleRow, "start" | "end">>,
): ScheduleConfig {
  return mapRow(config, rowId, (row) => ({ ...row, ...patch }));
}

// Ajoute une ligne vide juste après `rowId` (ou à la fin), de 30 minutes.
export function addRowAfter(
  config: ScheduleConfig,
  rowId: string | null,
  id: string = newRowId(),
): ScheduleConfig {
  if (config.rows.length >= MAX_ROWS) return config;
  const index = rowId ? config.rows.findIndex((row) => row.id === rowId) : config.rows.length - 1;
  const previous = index >= 0 ? config.rows[index] : null;
  const start = previous ? (parseTime(previous.end) ?? 8 * 60 + 30) : 8 * 60 + 30;
  const row: ScheduleRow = {
    id,
    start: formatMinutes(start),
    end: formatMinutes(start + 30),
    cells: sameCells("", "autre"),
  };
  const rows = [...config.rows];
  rows.splice(index + 1, 0, row);
  return { ...config, rows };
}

export function removeRow(config: ScheduleConfig, rowId: string): ScheduleConfig {
  if (config.rows.length <= 1) return config;
  return { ...config, rows: config.rows.filter((row) => row.id !== rowId) };
}

export function moveRow(config: ScheduleConfig, rowId: string, direction: -1 | 1): ScheduleConfig {
  const index = config.rows.findIndex((row) => row.id === rowId);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= config.rows.length) return config;
  const rows = [...config.rows];
  [rows[index], rows[target]] = [rows[target], rows[index]];
  return { ...config, rows };
}

export function toggleDay(config: ScheduleConfig, day: RegularDay): ScheduleConfig {
  const chosen = new Set<RegularDay>(config.days);
  if (chosen.has(day)) chosen.delete(day);
  else chosen.add(day);
  return { ...config, days: REGULAR_DAYS.filter((item) => chosen.has(item)) };
}

function mapRow(
  config: ScheduleConfig,
  rowId: string,
  change: (row: ScheduleRow) => ScheduleRow,
): ScheduleConfig {
  return { ...config, rows: config.rows.map((row) => (row.id === rowId ? change(row) : row)) };
}

function mapCells(
  cells: Record<ScheduleDay, ScheduleCell>,
  change: (cell: ScheduleCell) => ScheduleCell,
): Record<ScheduleDay, ScheduleCell> {
  return {
    lundi: change(cells.lundi),
    mardi: change(cells.mardi),
    mercredi: change(cells.mercredi),
    jeudi: change(cells.jeudi),
    vendredi: change(cells.vendredi),
  };
}

// Lecture stricte d'une configuration enregistrée (API, brouillon local).
export function parseScheduleConfig(raw: unknown): ScheduleConfig {
  const record = asRecord(raw);
  assertKeys(record, [
    "version",
    "title",
    "className",
    "teacherName",
    "schoolYear",
    "days",
    "wednesday",
    "colors",
    "rows",
  ]);
  if (record.version !== 1) {
    throw new FicheError("Cette création vient d'une version plus récente.");
  }
  if (!Array.isArray(record.days)) {
    throw new FicheError("Les jours de l'emploi du temps sont invalides.");
  }
  const days = new Set<RegularDay>();
  for (const day of record.days) {
    if (typeof day !== "string" || !(REGULAR_DAYS as readonly string[]).includes(day)) {
      throw new FicheError("Les jours de l'emploi du temps sont invalides.");
    }
    days.add(day as RegularDay);
  }
  const wednesday = record.wednesday;
  if (
    typeof wednesday !== "string" ||
    !(WEDNESDAY_MODES as readonly string[]).includes(wednesday)
  ) {
    throw new FicheError("Le réglage du mercredi est invalide.");
  }
  if (typeof record.colors !== "boolean") {
    throw new FicheError("Le choix des couleurs est invalide.");
  }
  if (!Array.isArray(record.rows) || record.rows.length === 0) {
    throw new FicheError("Ajoute au moins une ligne.");
  }
  if (record.rows.length > MAX_ROWS) {
    throw new FicheError(`${MAX_ROWS} lignes maximum.`);
  }
  const ids = new Set<string>();
  const rows = record.rows.map((item) => {
    const row = readRow(item);
    if (ids.has(row.id)) {
      throw new FicheError("Deux lignes ont le même identifiant.");
    }
    ids.add(row.id);
    return row;
  });
  return {
    version: 1,
    title: readText(record.title, MAX_HEADER_TEXT),
    className: readText(record.className, MAX_HEADER_TEXT),
    teacherName: readText(record.teacherName, MAX_HEADER_TEXT),
    schoolYear: readText(record.schoolYear, MAX_HEADER_TEXT),
    days: REGULAR_DAYS.filter((day) => days.has(day)),
    wednesday: wednesday as WednesdayMode,
    colors: record.colors,
    rows,
  };
}

function readRow(raw: unknown): ScheduleRow {
  const record = asRecord(raw);
  assertKeys(record, ["id", "start", "end", "cells"]);
  if (typeof record.id !== "string" || !/^[a-z0-9-]{1,40}$/i.test(record.id)) {
    throw new FicheError("Une ligne de l'emploi du temps est invalide.");
  }
  if (typeof record.start !== "string" || parseTime(record.start) === null) {
    throw new FicheError("Un horaire est invalide.");
  }
  if (typeof record.end !== "string" || parseTime(record.end) === null) {
    throw new FicheError("Un horaire est invalide.");
  }
  const cells = asRecord(record.cells);
  assertKeys(cells, SCHEDULE_DAYS);
  return {
    id: record.id,
    start: record.start,
    end: record.end,
    cells: {
      lundi: readCell(cells.lundi),
      mardi: readCell(cells.mardi),
      mercredi: readCell(cells.mercredi),
      jeudi: readCell(cells.jeudi),
      vendredi: readCell(cells.vendredi),
    },
  };
}

function readCell(raw: unknown): ScheduleCell {
  const record = asRecord(raw);
  assertKeys(record, ["text", "kind"]);
  const kind = record.kind;
  if (typeof kind !== "string" || !(ACTIVITY_KINDS as readonly string[]).includes(kind)) {
    throw new FicheError("Ce type d'activité est inconnu.");
  }
  return { text: readText(record.text, MAX_CELL_TEXT), kind: kind as ActivityKind };
}

function readText(value: unknown, max: number): string {
  if (typeof value !== "string") {
    throw new FicheError("Un texte de l'emploi du temps est invalide.");
  }
  const text = value.replace(/\r\n/g, "\n");
  if (text.length > max) {
    throw new FicheError("Un texte de l'emploi du temps est trop long.");
  }
  return text;
}

function asRecord(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new FicheError("La configuration est incomplète.");
  }
  return raw as Record<string, unknown>;
}

function assertKeys(record: Record<string, unknown>, allowed: readonly string[]) {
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
