import assert from "node:assert/strict";
import { test } from "node:test";

import {
  atelierFicheEntitlements,
  FicheError,
  isTemplateUnlocked,
  teacherFicheEntitlements,
} from "../../lib/fiches/access";
import { generateProgressSheet } from "../../lib/progres/generate";
import { buildProgressPdf } from "../../lib/progres/pdf";
import {
  assertProgressCatalog,
  cleanLines,
  DEFAULT_SKILLS,
  PROGRESS_TEMPLATES,
} from "../../lib/progres/templates";

test("un modèle gratuit pour le tableau de la classe", () => {
  assertProgressCatalog();
  const free = PROGRESS_TEMPLATES.filter((template) => template.access === "free");
  assert.equal(free.length, 1);
  assert.equal(free[0]?.id, "classe-cases");
  assert.equal(isTemplateUnlocked(free[0]), true);
  for (const template of PROGRESS_TEMPLATES) {
    if (template.access === "premium") {
      assert.equal(isTemplateUnlocked(template, teacherFicheEntitlements()), false);
      assert.equal(isTemplateUnlocked(template, atelierFicheEntitlements(true)), true);
    }
  }
});

test("la liste de compétences et les prénoms pilotent la grille", () => {
  assert.deepEqual(cleanLines("  Lire \n\n Compter  jusqu'à 10 \r\n"), [
    "Lire",
    "Compter jusqu'à 10",
  ]);
  const numbered = generateProgressSheet({
    templateId: "classe-cases",
    skills: [...DEFAULT_SKILLS],
    studentCount: 4,
  });
  assert.deepEqual(numbered.students, ["Élève 1", "Élève 2", "Élève 3", "Élève 4"]);
  assert.deepEqual(numbered.skills, [...DEFAULT_SKILLS]);
  assert.equal(numbered.mark, "cases");
  assert.equal(numbered.scope, "classe");

  const named = generateProgressSheet({
    templateId: "classe-etoiles",
    skills: ["Lecture", "Calcul"],
    studentNames: ["Lina", "  ", "Noah"],
    studentCount: 12,
    className: "CP des papillons",
    entitlements: atelierFicheEntitlements(true),
  });
  assert.deepEqual(named.students, ["Lina", "Noah"]);
  assert.equal(named.className, "CP des papillons");
  assert.equal(named.mark, "etoiles");
  assert.equal(named.legend.length, 3);

  const single = generateProgressSheet({
    templateId: "eleve-etoiles",
    skills: ["Écriture", "Numération"],
    studentName: "Inès",
    periodCount: 3,
    entitlements: atelierFicheEntitlements(true),
  });
  assert.deepEqual(single.students, ["Inès"]);
  assert.deepEqual(single.periods, ["Période 1", "Période 2", "Période 3"]);
  assert.equal(single.scope, "eleve");
});

test("les bornes de la fiche sont refusées clairement", () => {
  assert.throws(
    () => generateProgressSheet({ templateId: "classe-cases", skills: [" "] }),
    FicheError,
  );
  assert.throws(
    () =>
      generateProgressSheet({
        templateId: "classe-cases",
        skills: Array.from({ length: 13 }, (_, index) => `Compétence ${index + 1}`),
      }),
    /Douze compétences/,
  );
  assert.throws(
    () =>
      generateProgressSheet({ templateId: "classe-cases", skills: ["Lecture"], studentCount: 0 }),
    /1 et 30/,
  );
  assert.throws(
    () =>
      generateProgressSheet({
        templateId: "eleve-cases",
        skills: ["Lecture"],
        periodCount: 6,
        entitlements: atelierFicheEntitlements(true),
      }),
    /1 et 5/,
  );
  assert.throws(
    () =>
      generateProgressSheet({
        templateId: "classe-etoiles",
        skills: ["Lecture"],
        entitlements: teacherFicheEntitlements(),
      }),
    /pas encore disponible/,
  );
});

test("douze compétences et trente élèves restent affichables", () => {
  const skills = [
    "Compter jusqu'à 10",
    "Reconnaître les chiffres",
    "Écrire son prénom",
    "Découper sur le trait",
    "Nommer les couleurs",
    "Lire un mot",
    "Ajouter jusqu'à 20",
    "Écrire les chiffres",
    "Comparer deux nombres",
    "Ranger du plus petit",
    "Dénombrer une collection",
    "Lire une phrase",
  ];
  const sheet = generateProgressSheet({
    templateId: "classe-cases",
    skills,
    studentCount: 30,
    studentNames: [],
  });
  assert.equal(sheet.students.length, 30);
  assert.equal(sheet.students[0], "Élève 1");
  assert.equal(sheet.students[29], "Élève 30");
  assert.equal(sheet.skills.length, 12);
  const raw = Buffer.from(buildProgressPdf(sheet, "eleve")).toString("latin1");
  assert.equal(raw.includes("Élève 30"), true);
  assert.equal(raw.includes("(Reconnaître)"), true);
  assert.equal(raw.includes("(Reconnaîtr)"), false);
  assert.equal(raw.includes("(Dénombrer)"), true);
  assert.equal(raw.includes(", suite"), true);
  const media = raw.match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/);
  assert.ok(media);
  assert.ok(Number(media[1]) > Number(media[2]));
});

test("trente élèves passent sur une seconde page, sans rappel", () => {
  const sheet = generateProgressSheet({
    templateId: "classe-cases",
    title: "Tableau de progrès",
    skills: [...DEFAULT_SKILLS],
    studentCount: 30,
  });
  assert.equal(sheet.students.length, 30);
  const student = Buffer.from(buildProgressPdf(sheet, "eleve")).toString("latin1");
  const legend = Buffer.from(buildProgressPdf(sheet, "corrige")).toString("latin1");
  assert.equal(student.includes(", suite"), true);
  assert.equal(student.includes("Rappel"), false);
  assert.equal(legend.includes("Légende des marques"), true);
  assert.throws(
    () =>
      generateProgressSheet({
        templateId: "classe-cases",
        skills: ["Lecture"],
        studentCount: 31,
      }),
    /1 et 30/,
  );
  assert.throws(
    () =>
      generateProgressSheet({
        templateId: "classe-cases",
        skills: ["Lecture"],
        studentNames: Array.from({ length: 31 }, (_, index) => `Élève ${index + 1}`),
      }),
    /Trente élèves/,
  );
});

test("les PDF de progrès couvrent la classe et l'élève", () => {
  for (const template of PROGRESS_TEMPLATES) {
    const sheet = generateProgressSheet({
      templateId: template.id,
      skills: ["Compter jusqu'à 10", "Écrire son prénom", "Lire un mot"],
      studentCount: 8,
      studentName: "Lina",
      periodCount: 3,
      studentNames: template.scope === "classe" ? ["Lina", "Noah", "Inès"] : [],
      entitlements: atelierFicheEntitlements(true),
    });
    for (const bytes of [buildProgressPdf(sheet, "eleve"), buildProgressPdf(sheet, "corrige")]) {
      const raw = Buffer.from(bytes).toString("latin1");
      assert.equal(raw.slice(0, 5), "%PDF-");
      assert.equal(raw.includes("Identity-H"), false);
      assert.equal(raw.includes("Usako School"), true);
    }
  }
});
