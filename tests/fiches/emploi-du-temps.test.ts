import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { FicheError } from "../../lib/fiches/access";
import {
  ACTIVITY_KINDS,
  ACTIVITY_STYLES,
  addRowAfter,
  blankScheduleConfig,
  buildScheduleLayout,
  cellFill,
  clearCells,
  dayViewLines,
  defaultScheduleConfig,
  formatTimeLabel,
  hasBreakBefore,
  MAX_ROWS,
  moveRow,
  OFF_FILL,
  parseScheduleConfig,
  pickActiveDay,
  PLAIN_FILL,
  removeRow,
  scheduleProblems,
  setRowKind,
  setRowText,
  toggleDay,
  updateCell,
  updateRowTime,
  visibleDays,
  type LayoutLine,
  type ScheduleConfig,
} from "../../lib/emploi-du-temps/model";
import { buildSchedulePdf, schedulePdfFileName } from "../../lib/emploi-du-temps/pdf";
import {
  isGommetteConfig,
  isProgressConfig,
  isScheduleConfig,
  isVocabConfig,
  parseCreationConfig,
} from "../../lib/fiches/creations";
import {
  createTeacherCreation,
  duplicateTeacherCreation,
  listTeacherCreations,
  updateTeacherCreation,
  type CreationRepository,
  type CreationRow,
} from "../../lib/fiches/creations-service";

function slots(lines: LayoutLine[]) {
  return lines.filter((line) => line.type === "slot");
}

test("la journée type est prête : 10 créneaux, 4 jours, textes courts", () => {
  const config = defaultScheduleConfig();
  assert.equal(config.rows.length, 10);
  assert.deepEqual(config.days, ["lundi", "mardi", "jeudi", "vendredi"]);
  assert.equal(config.wednesday, "aucun");
  assert.equal(config.colors, true);
  assert.deepEqual(
    config.rows.map((row) => `${row.start}-${row.end}`),
    [
      "08:30-09:00",
      "09:00-09:20",
      "09:20-10:15",
      "10:15-10:35",
      "10:35-11:15",
      "11:15-11:30",
      "13:30-15:00",
      "15:00-15:20",
      "15:20-16:15",
      "16:15-16:30",
    ],
  );
  const texts = config.rows.map((row) => row.cells.lundi.text);
  for (const word of ["Accueil", "Rituels", "Ateliers", "Récréation", "Motricité", "Goûter"]) {
    assert.ok(texts.includes(word), word);
  }
  assert.ok(texts.some((text) => text.startsWith("Sieste")));
  assert.ok(texts.some((text) => text.startsWith("Regroupement")));
  for (const row of config.rows) {
    for (const cell of Object.values(row.cells)) {
      assert.ok(cell.text.length <= 25, cell.text);
    }
  }
  assert.equal(formatTimeLabel("08:30"), "8h30");
  assert.equal(formatTimeLabel("13:05"), "13h05");
});

test("la grille : jours en colonnes, horaires en lignes, pause du midi", () => {
  const layout = buildScheduleLayout(defaultScheduleConfig());
  assert.deepEqual(
    layout.days.map((day) => day.label),
    ["Lundi", "Mardi", "Jeudi", "Vendredi"],
  );
  const lines = slots(layout.lines);
  assert.equal(lines.length, 10);
  assert.equal(lines[0].type === "slot" && lines[0].timeLabel, "8h30 - 9h00");
  assert.equal(lines[0].type === "slot" && lines[0].cells.length, 4);
  // Un seul séparateur, entre 11h30 et 13h30.
  const breaks = layout.lines.map((line, index) => (line.type === "break" ? index : -1));
  assert.deepEqual(
    breaks.filter((index) => index >= 0),
    [6],
  );
  const config = defaultScheduleConfig();
  assert.equal(hasBreakBefore(config.rows, 6), true);
  assert.equal(hasBreakBefore(config.rows, 5), false);
  assert.equal(layout.title, "Emploi du temps");
  assert.deepEqual(layout.details, []);
  const named = buildScheduleLayout({
    ...config,
    className: "PS des lutins",
    teacherName: " Mme Martin ",
    schoolYear: "2026-2027",
  });
  assert.deepEqual(named.details, ["PS des lutins", "Mme Martin", "2026-2027"]);
});

test("les jours : cocher, décocher, mercredi matin seulement", () => {
  let config = defaultScheduleConfig();
  config = toggleDay(config, "mardi");
  assert.deepEqual(config.days, ["lundi", "jeudi", "vendredi"]);
  config = toggleDay(config, "mardi");
  assert.deepEqual(config.days, ["lundi", "mardi", "jeudi", "vendredi"]);

  const morning = { ...config, wednesday: "matin" as const };
  const days = visibleDays(morning);
  assert.deepEqual(
    days.map((day) => day.day),
    ["lundi", "mardi", "mercredi", "jeudi", "vendredi"],
  );
  assert.equal(days[2].label, "Mercredi matin");
  assert.equal(days[2].morningOnly, true);

  const layout = buildScheduleLayout(morning);
  for (const line of slots(layout.lines)) {
    if (line.type !== "slot") continue;
    const wednesday = line.cells[2];
    const morningSlot =
      line.timeLabel.startsWith("8h") ||
      line.timeLabel.startsWith("9h") ||
      line.timeLabel.startsWith("10h") ||
      line.timeLabel.startsWith("11h");
    assert.equal(wednesday.off, !morningSlot, line.timeLabel);
    if (wednesday.off) {
      assert.equal(wednesday.text, "");
      assert.equal(wednesday.fill, OFF_FILL);
    }
    // Les autres jours restent ouverts toute la journée.
    assert.equal(line.cells[0].off, false);
  }

  const full = visibleDays({ ...config, wednesday: "journee" });
  assert.equal(full[2].label, "Mercredi");
  assert.equal(full[2].morningOnly, false);
  assert.equal(
    visibleDays({ ...config, wednesday: "aucun" }).some((day) => day.day === "mercredi"),
    false,
  );
  assert.deepEqual(scheduleProblems({ ...config, days: [], wednesday: "aucun" }), [
    "Coche au moins un jour.",
  ]);
  assert.deepEqual(visibleDays({ ...config, days: [], wednesday: "matin" }).length, 1);
});

test("lignes : ajouter, supprimer, déplacer, changer les horaires", () => {
  let config = defaultScheduleConfig();
  config = addRowAfter(config, "defaut-6", "nouvelle");
  assert.equal(config.rows.length, 11);
  assert.equal(config.rows[6].id, "nouvelle");
  assert.equal(config.rows[6].start, "11:30");
  assert.equal(config.rows[6].end, "12:00");
  assert.equal(config.rows[6].cells.lundi.text, "");
  config = moveRow(config, "nouvelle", 1);
  assert.equal(config.rows[7].id, "nouvelle");
  assert.equal(moveRow(config, "defaut-1", -1), config);
  config = removeRow(config, "nouvelle");
  assert.equal(config.rows.length, 10);
  config = updateRowTime(config, "defaut-1", { start: "08:20" });
  assert.equal(config.rows[0].start, "08:20");
  assert.deepEqual(scheduleProblems(config), []);
  const broken = updateRowTime(config, "defaut-1", { end: "08:00" });
  assert.deepEqual(scheduleProblems(broken), ["Ligne 1 : la fin doit venir après le début."]);
  const empty = updateRowTime(config, "defaut-2", { start: "" });
  assert.deepEqual(scheduleProblems(empty), ["Ligne 2 : l'horaire est incomplet."]);

  let full = defaultScheduleConfig();
  while (full.rows.length < MAX_ROWS) {
    full = addRowAfter(full, null);
  }
  assert.equal(addRowAfter(full, null), full);
  let single = { ...defaultScheduleConfig(), rows: [defaultScheduleConfig().rows[0]] };
  single = removeRow(single, "defaut-1");
  assert.equal(single.rows.length, 1);
});

test("cases : texte différent par jour, couleur par case ou par ligne", () => {
  let config = defaultScheduleConfig();
  config = updateCell(config, "defaut-5", "mardi", { text: "Piscine", kind: "autre" });
  assert.equal(config.rows[4].cells.mardi.text, "Piscine");
  assert.equal(config.rows[4].cells.mardi.kind, "autre");
  assert.equal(config.rows[4].cells.lundi.text, "Motricité");
  assert.equal(config.rows[4].cells.lundi.kind, "motricite");
  config = setRowKind(config, "defaut-5", "ateliers");
  assert.ok(Object.values(config.rows[4].cells).every((cell) => cell.kind === "ateliers"));
  config = setRowText(config, "defaut-5", "Jeux");
  assert.ok(Object.values(config.rows[4].cells).every((cell) => cell.text === "Jeux"));
});

test("tout vider garde la grille et les horaires", () => {
  const filled = updateCell(defaultScheduleConfig(), "defaut-1", "lundi", { text: "Bonjour" });
  const cleared = clearCells({ ...filled, className: "MS", wednesday: "matin" });
  assert.equal(cleared.rows.length, filled.rows.length);
  assert.deepEqual(
    cleared.rows.map((row) => [row.id, row.start, row.end]),
    filled.rows.map((row) => [row.id, row.start, row.end]),
  );
  for (const row of cleared.rows) {
    for (const cell of Object.values(row.cells)) {
      assert.equal(cell.text, "");
    }
  }
  assert.equal(cleared.rows[0].cells.lundi.kind, "accueil");
  assert.equal(cleared.className, "MS");
  assert.equal(cleared.wednesday, "matin");
  // L'original n'est pas modifié.
  assert.equal(filled.rows[0].cells.lundi.text, "Bonjour");

  const blank = blankScheduleConfig();
  assert.equal(blank.colors, false);
  assert.equal(blank.rows.length, 10);
  assert.equal(blank.rows[0].start, "08:30");
  assert.ok(blank.rows.every((row) => Object.values(row.cells).every((cell) => !cell.text)));
});

test("couleurs : pastels distincts, fond blanc quand on les coupe", () => {
  const fills = ACTIVITY_KINDS.map((kind) => ACTIVITY_STYLES[kind].fill);
  assert.equal(new Set(fills).size, ACTIVITY_KINDS.length);
  for (const kind of [
    "accueil",
    "rituels",
    "ateliers",
    "motricite",
    "recreation",
    "repos",
    "repas",
    "autre",
  ]) {
    assert.ok(ACTIVITY_KINDS.includes(kind as (typeof ACTIVITY_KINDS)[number]), kind);
  }
  for (const fill of fills) {
    // Pastel : chaque composante reste claire, le texte bleu nuit reste lisible.
    const value = Number.parseInt(fill.slice(1), 16);
    const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
    assert.ok(Math.min(...channels) >= 0xb8, fill);
  }
  assert.equal(cellFill("ateliers", true), ACTIVITY_STYLES.ateliers.fill);
  assert.equal(cellFill("ateliers", false), PLAIN_FILL);
  assert.equal(cellFill("ateliers", false, true), PLAIN_FILL);

  const colored = buildScheduleLayout(defaultScheduleConfig());
  const plain = buildScheduleLayout({ ...defaultScheduleConfig(), colors: false });
  const coloredFills = slots(colored.lines).flatMap((line) =>
    line.type === "slot" ? line.cells.map((cell) => cell.fill) : [],
  );
  const plainFills = slots(plain.lines).flatMap((line) =>
    line.type === "slot" ? line.cells.map((cell) => cell.fill) : [],
  );
  assert.ok(coloredFills.every((fill) => fill !== PLAIN_FILL));
  assert.ok(plainFills.every((fill) => fill === PLAIN_FILL));
});

test("le PDF A4 paysage se construit, avec ou sans couleur", () => {
  const text = (bytes: ArrayBuffer) => Buffer.from(bytes).toString("latin1");
  const colored = text(buildSchedulePdf(defaultScheduleConfig()));
  assert.ok(colored.startsWith("%PDF-"));
  assert.match(colored, /\/MediaBox \[0 0 841\.8\d* 595\.2\d*\]/);
  assert.match(colored, /Accueil/);
  assert.match(colored, /Lundi/);
  const plain = text(buildSchedulePdf({ ...defaultScheduleConfig(), colors: false }));
  // Avec couleurs, des cases sont peintes (rect + fill) ; sans, il n'y en a pas.
  assert.ok(colored.split(" re\nB").length > plain.split(" re\nB").length);
  const blank = text(buildSchedulePdf(blankScheduleConfig()));
  assert.equal(blank.includes("(Accueil)"), false);
  assert.match(blank, /8h30 - 9h00/);
  const morning = text(buildSchedulePdf({ ...defaultScheduleConfig(), wednesday: "matin" }));
  assert.ok(morning.startsWith("%PDF-"));
  assert.equal(schedulePdfFileName(defaultScheduleConfig()), "emploi-du-temps.pdf");
  assert.equal(
    schedulePdfFileName({ ...defaultScheduleConfig(), className: "Petite Section" }),
    "emploi-du-temps-petite-section.pdf",
  );
  assert.equal(schedulePdfFileName(defaultScheduleConfig(), true), "emploi-du-temps-vierge.pdf");
});

test("la configuration enregistrée est lue strictement", () => {
  const config = defaultScheduleConfig();
  const roundTrip = parseScheduleConfig(JSON.parse(JSON.stringify(config)));
  assert.deepEqual(roundTrip, config);
  const bad = (patch: Record<string, unknown>) => () =>
    parseScheduleConfig({ ...JSON.parse(JSON.stringify(config)), ...patch });
  assert.throws(bad({ version: 2 }), FicheError);
  assert.throws(bad({ days: ["samedi"] }), FicheError);
  assert.throws(bad({ wednesday: "soir" }), FicheError);
  assert.throws(bad({ colors: "oui" }), FicheError);
  assert.throws(bad({ rows: [] }), FicheError);
  assert.throws(bad({ share: true }), FicheError);
  assert.throws(bad({ className: "x".repeat(81) }), FicheError);
  const longCell = updateCell(config, "defaut-1", "lundi", { text: "x".repeat(61) });
  assert.throws(() => parseScheduleConfig(longCell), FicheError);
  const badKind = updateCell(config, "defaut-1", "lundi", { kind: "piscine" as never });
  assert.throws(() => parseScheduleConfig(badKind), FicheError);
  const badTime = updateRowTime(config, "defaut-1", { start: "25:00" });
  assert.throws(() => parseScheduleConfig(badTime), FicheError);
  const twin = { ...config, rows: [config.rows[0], config.rows[0]] };
  assert.throws(() => parseScheduleConfig(twin), FicheError);
  // Les jours sont remis dans l'ordre de la semaine.
  assert.deepEqual(parseScheduleConfig({ ...config, days: ["vendredi", "lundi"] }).days, [
    "lundi",
    "vendredi",
  ]);
});

function memoryRepo(): CreationRepository & { rows: CreationRow[] } {
  const rows: CreationRow[] = [];
  let next = 1n;
  let clock = 0;
  const now = () => new Date((clock += 1000));
  return {
    rows,
    async countByOwner(owner) {
      return rows.filter((row) => row.ownerUserId === owner).length;
    },
    async listByOwnerAndTool(owner, tool) {
      return rows.filter((row) => row.ownerUserId === owner && row.tool === tool);
    },
    async findById(id) {
      return rows.find((row) => row.id === id) ?? null;
    },
    async insert(input) {
      const at = now();
      const row: CreationRow = {
        ...input,
        id: next,
        config: structuredClone(input.config),
        createdAt: at,
        updatedAt: at,
      };
      next += 1n;
      rows.push(row);
      return row;
    },
    async update(id, input) {
      const row = rows.find((item) => item.id === id);
      if (!row) throw new Error("missing");
      row.name = input.name;
      row.config = structuredClone(input.config);
      row.updatedAt = now();
      return row;
    },
    async delete(id) {
      const index = rows.findIndex((row) => row.id === id);
      if (index >= 0) rows.splice(index, 1);
    },
  };
}

test("sauvegarde dans Mes créations : enregistrer, retrouver, modifier, dupliquer", async () => {
  const repo = memoryRepo();
  const teacher = 7n;
  const other = 8n;
  const config: ScheduleConfig = {
    ...updateCell(defaultScheduleConfig(), "defaut-5", "mardi", { text: "Piscine" }),
    className: "MS des renards",
    wednesday: "matin",
  };
  const created = await createTeacherCreation(repo, teacher, {
    tool: "emploi_du_temps",
    name: "Mon emploi du temps",
    config,
  });
  assert.ok("creation" in created);
  assert.equal(created.creation.tool, "emploi_du_temps");
  assert.ok(isScheduleConfig(created.creation.config));

  const listed = await listTeacherCreations(repo, teacher, "emploi_du_temps");
  assert.ok("creations" in listed);
  assert.equal(listed.creations.length, 1);
  assert.equal(listed.creations[0].invalid, false);
  const saved = listed.creations[0].config;
  assert.ok(saved && isScheduleConfig(saved));
  assert.equal(saved.rows[4].cells.mardi.text, "Piscine");
  assert.equal(saved.wednesday, "matin");

  const othersList = await listTeacherCreations(repo, other, "emploi_du_temps");
  assert.ok("creations" in othersList);
  assert.equal(othersList.creations.length, 0);

  const id = BigInt(created.creation.id);
  const updated = await updateTeacherCreation(repo, teacher, id, {
    name: "Période 2",
    config: clearCells(config),
  });
  assert.ok("creation" in updated);
  assert.equal(updated.creation.name, "Période 2");
  const updatedConfig = updated.creation.config;
  assert.ok(isScheduleConfig(updatedConfig));
  assert.equal(updatedConfig.rows[4].cells.mardi.text, "");

  const stolen = await updateTeacherCreation(repo, other, id, { name: "Volé", config });
  assert.ok("error" in stolen);
  assert.equal(stolen.status, 404);

  const copy = await duplicateTeacherCreation(repo, teacher, id);
  assert.ok("creation" in copy);
  assert.equal(copy.creation.name, "Copie de Période 2");

  const invalid = await createTeacherCreation(repo, teacher, {
    tool: "emploi_du_temps",
    name: "Cassé",
    config: { ...config, wednesday: "soir" },
  });
  assert.ok("error" in invalid);
  assert.equal(invalid.status, 400);
});

test("un emploi du temps n'est confondu avec aucune autre fiche", () => {
  const config = parseCreationConfig("emploi_du_temps", defaultScheduleConfig());
  assert.equal(isScheduleConfig(config), true);
  assert.equal(isVocabConfig(config), false);
  assert.equal(isGommetteConfig(config), false);
  assert.equal(isProgressConfig(config), false);
  assert.throws(
    () => parseCreationConfig("emploi_du_temps", { ...defaultScheduleConfig(), shared: true }),
    FicheError,
  );
});

test("migration, menu et quota : un ajout simple, sans image", () => {
  const sql = readFileSync(
    "prisma/migrations/20261112_teacher_creations_emploi_du_temps/migration.sql",
    "utf8",
  );
  assert.match(sql, /ALTER TABLE `teacher_creations`/);
  assert.match(sql, /'emploi_du_temps'/);
  assert.match(sql, /'vocabulaire', 'gommettes', 'progres'/);
  assert.equal(sql.includes("DROP"), false);
  const schema = readFileSync("prisma/schema.prisma", "utf8");
  assert.match(schema, /enum FicheTool \{[^}]*emploi_du_temps[^}]*\}/);
  const header = readFileSync("components/navigation/site-header.tsx", "utf8");
  assert.match(header, /href: "\/emploi-du-temps"/);
  const atelier = readFileSync("components/teacher/emploi-du-temps-atelier.tsx", "utf8");
  assert.equal(atelier.includes("upload-quota"), false);
  assert.equal(atelier.includes("/api/teacher/images"), false);
  const middleware = readFileSync("proxy.ts", "utf8");
  // La page est hors de /teacher/, donc ouverte sans compte.
  assert.equal(middleware.includes("emploi-du-temps"), false);
});

test("téléphone : un jour à la fois, choisi parmi les jours cochés", () => {
  const config = { ...defaultScheduleConfig(), wednesday: "matin" as const };
  const days = visibleDays(config);
  assert.equal(pickActiveDay(days, null)?.day, "lundi");
  assert.equal(pickActiveDay(days, "vendredi")?.day, "vendredi");
  // Mercredi décoché : on retombe sur le premier jour visible.
  const without = visibleDays({ ...config, wednesday: "aucun" });
  assert.equal(pickActiveDay(without, "mercredi")?.day, "lundi");
  assert.equal(
    pickActiveDay(visibleDays({ ...config, days: [], wednesday: "aucun" }), "lundi"),
    null,
  );

  const tuesday = pickActiveDay(days, "mardi");
  assert.ok(tuesday);
  const edited = updateCell(config, "defaut-5", "mardi", { text: "Piscine" });
  const tuesdayLines = dayViewLines(edited, tuesday);
  const slotsOnly = tuesdayLines.filter((line) => line.type === "slot");
  assert.equal(slotsOnly.length, edited.rows.length);
  assert.equal(tuesdayLines.filter((line) => line.type === "break").length, 1);
  assert.equal(tuesdayLines[6].type, "break");
  const piscine = slotsOnly[4];
  assert.ok(piscine.type === "slot" && piscine.cell.text === "Piscine" && piscine.index === 4);
  assert.ok(slotsOnly.every((line) => line.type === "slot" && !line.off));

  const wednesday = pickActiveDay(days, "mercredi");
  assert.ok(wednesday?.morningOnly);
  const wednesdayLines = dayViewLines(edited, wednesday).filter((line) => line.type === "slot");
  assert.deepEqual(
    wednesdayLines.map((line) => line.type === "slot" && line.off),
    [false, false, false, false, false, false, true, true, true, true],
  );
});

test("la page a une vue semaine et une vue jour, le PDF reste en semaine", () => {
  const atelier = readFileSync("components/teacher/emploi-du-temps-atelier.tsx", "utf8");
  assert.match(atelier, /className="edt-week"/);
  assert.match(atelier, /className="edt-day"/);
  assert.match(atelier, /role="tablist"/);
  const css = readFileSync("app/globals.css", "utf8");
  assert.match(css, /@media \(max-width: 720px\)[^@]*\.edt-week[^}]*display: none/);
  const pdf = readFileSync("lib/emploi-du-temps/pdf.ts", "utf8");
  assert.match(pdf, /createPdf\("landscape"\)/);
});
