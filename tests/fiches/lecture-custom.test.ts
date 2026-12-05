import assert from "node:assert/strict";
import { test } from "node:test";

import {
  atelierFicheEntitlements,
  FicheError,
  teacherFicheEntitlements,
} from "../../lib/fiches/access";
import { generateLectureSheet } from "../../lib/lecture/generate";
import { buildLecturePdf } from "../../lib/lecture/pdf";
import { lectureInstruction, lectureSheetInstruction } from "../../lib/lecture/templates";

const GRID = [
  ["ba", "be", "bi", "bo"],
  ["bu", "ab", "eb", "ib"],
  ["ob", "ub", "bla", "bra"],
  ["bri", "bro", "bru", "blé"],
];

const PREMIUM = atelierFicheEntitlements(true);
const FREE = teacherFicheEntitlements(false);

function assertPdf(bytes: ArrayBuffer) {
  const raw = Buffer.from(bytes).toString("latin1");
  assert.ok(bytes.byteLength > 800);
  assert.equal(raw.slice(0, 5), "%PDF-");
  assert.equal(raw.includes("Identity-H"), false);
}

test("sans personnalisation, la fiche garde son contenu et sa consigne", () => {
  for (const templateId of ["syllabes-simples", "syllabes-complexes"]) {
    const sheet = generateLectureSheet({
      templateId,
      soundId: "d",
      seed: 2,
      entitlements: PREMIUM,
    });
    assert.equal(sheet.custom, undefined);
    assert.equal(sheet.instruction, lectureInstruction("eleve"));
    assert.equal(lectureSheetInstruction(sheet, "eleve"), lectureInstruction("eleve"));
    assert.equal(lectureSheetInstruction(sheet, "corrige"), lectureInstruction("corrige"));
  }
  const free = generateLectureSheet({
    templateId: "syllabes-simples",
    soundId: "d",
    seed: 1,
    entitlements: FREE,
  });
  assert.equal(free.access, "free");
});

test("la personnalisation est réservée à Premium, même sur le modèle gratuit", () => {
  for (const templateId of ["syllabes-simples", "syllabes-complexes"]) {
    assert.throws(
      () =>
        generateLectureSheet({
          templateId,
          soundId: "d",
          seed: 1,
          entitlements: FREE,
          custom: { sentence: "Bob a bu." },
        }),
      FicheError,
    );
  }
});

test("la grille, la phrase et la consigne écrites par la personne sont reprises", () => {
  for (const templateId of ["syllabes-simples", "syllabes-complexes"]) {
    const sheet = generateLectureSheet({
      templateId,
      soundId: "b",
      seed: 1,
      entitlements: PREMIUM,
      custom: {
        grid: GRID,
        sentence: "  Bob   a bu\nle  bol de Bibi. ",
        instruction: "Lis chaque syllabe, puis la phrase en entier.",
      },
    });
    assert.deepEqual(sheet.grid, GRID);
    assert.equal(sheet.sentence, "Bob a bu le bol de Bibi.");
    assert.equal(sheet.instruction, "Lis chaque syllabe, puis la phrase en entier.");
    assert.equal(sheet.custom, true);
    assert.equal(sheet.access, "premium");
    assert.equal(lectureSheetInstruction(sheet, "eleve"), sheet.instruction);
    assert.equal(lectureSheetInstruction(sheet, "corrige"), lectureInstruction("corrige"));
    assertPdf(buildLecturePdf(sheet, "eleve"));
    assertPdf(buildLecturePdf(sheet, "corrige"));
  }
});

test("un champ laissé de côté garde le contenu du modèle", () => {
  const base = generateLectureSheet({
    templateId: "syllabes-complexes",
    soundId: "d",
    seed: 3,
    entitlements: PREMIUM,
  });
  const onlySentence = generateLectureSheet({
    templateId: "syllabes-complexes",
    soundId: "d",
    seed: 3,
    entitlements: PREMIUM,
    custom: { sentence: "Dodo dans le lit de Dédé." },
  });
  assert.deepEqual(onlySentence.grid, base.grid);
  assert.equal(onlySentence.instruction, base.instruction);
  assert.equal(onlySentence.sentence, "Dodo dans le lit de Dédé.");
  const emptyInstruction = generateLectureSheet({
    templateId: "syllabes-simples",
    soundId: "d",
    seed: 3,
    entitlements: PREMIUM,
    custom: { instruction: "   " },
  });
  assert.equal(emptyInstruction.instruction, lectureInstruction("eleve"));
});

test("les saisies invalides sont refusées avec un message clair", () => {
  const bad = (custom: Parameters<typeof generateLectureSheet>[0]["custom"]) =>
    assert.throws(
      () =>
        generateLectureSheet({
          templateId: "syllabes-simples",
          soundId: "d",
          seed: 1,
          entitlements: PREMIUM,
          custom,
        }),
      FicheError,
    );
  bad({ sentence: "" });
  bad({ sentence: "a".repeat(161) });
  bad({ instruction: "a".repeat(141) });
  bad({ grid: GRID.slice(0, 3) });
  bad({ grid: GRID.map((row) => row.slice(0, 3)) });
  bad({ grid: GRID.map((row) => row.map(() => "")) });
  bad({ grid: GRID.map((row, index) => (index === 0 ? ["abcdefghi", "b", "c", "d"] : row)) });
  bad({ sentence: "Un smiley \u{1F600} ne s'imprime pas." });
});

test("les apostrophes et tirets des téléphones sont convertis pour l'impression", () => {
  const sheet = generateLectureSheet({
    templateId: "syllabes-simples",
    soundId: "l",
    seed: 1,
    entitlements: PREMIUM,
    custom: { sentence: "L\u2019ami de Léa dit \u201Cbonjour\u201D \u2014 il lit\u2026" },
  });
  assert.equal(sheet.sentence, 'L\'ami de Léa dit "bonjour" - il lit...');
  assert.equal(sheet.sentence.includes("\u2014"), false);
  assertPdf(buildLecturePdf(sheet, "eleve"));
});

test("une phrase longue se réduit pour tenir sur la page, sans pdf cassé", () => {
  const long =
    "Le petit loup lit le livre de Lola et il la lui lit tout bas pendant que la lune brille sur le lac, la la la lala la lilou.";
  const sheet = generateLectureSheet({
    templateId: "syllabes-simples",
    soundId: "l",
    seed: 1,
    entitlements: PREMIUM,
    custom: { sentence: long.slice(0, 160), instruction: "a".repeat(140) },
  });
  assertPdf(buildLecturePdf(sheet, "eleve"));
  assertPdf(buildLecturePdf(sheet, "corrige"));
});
