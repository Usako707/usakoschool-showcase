import assert from "node:assert/strict";
import { test } from "node:test";

import {
  atelierFicheEntitlements,
  FicheError,
  isTemplateUnlocked,
  teacherFicheEntitlements,
} from "../../lib/fiches/access";
import { generateLectureSheet } from "../../lib/lecture/generate";
import { markSound, wordCount } from "../../lib/lecture/mark-sound";
import { buildLecturePdf } from "../../lib/lecture/pdf";
import { assertLectureSounds, LECTURE_SOUNDS } from "../../lib/lecture/sounds";
import { assertLectureCatalog, LECTURE_TEMPLATES } from "../../lib/lecture/templates";

function assertPdf(bytes: ArrayBuffer) {
  const raw = Buffer.from(bytes).toString("latin1");
  assert.ok(bytes.byteLength > 800);
  assert.equal(raw.slice(0, 5), "%PDF-");
  assert.equal(raw.includes("Identity-H"), false);
  assert.equal(raw.includes("Usako School"), true);
  assert.equal(raw.includes("\u2014"), false);
  assert.equal(raw.includes("\u2013"), false);
}

test("un seul modèle gratuit, les autres sont premium", () => {
  assertLectureCatalog();
  const free = LECTURE_TEMPLATES.filter((template) => template.access === "free");
  assert.equal(free.length, 1);
  assert.equal(free[0]?.id, "syllabes-simples");
  assert.equal(isTemplateUnlocked(free[0]), true);
  for (const template of LECTURE_TEMPLATES) {
    if (template.access === "premium") {
      assert.equal(isTemplateUnlocked(template, teacherFicheEntitlements()), false);
      assert.equal(isTemplateUnlocked(template, atelierFicheEntitlements(true)), true);
    }
  }
});

test("la grille du son d reprend l'exemple de classe", () => {
  assertLectureSounds();
  const simple = generateLectureSheet({ templateId: "syllabes-simples", soundId: "d", seed: 1 });
  assert.deepEqual(simple.grid, [
    ["de", "dè", "dê", "dé"],
    ["do", "du", "da", "di"],
    ["dy", "ad", "ud", "od"],
    ["id", "ed", "éd", "èd"],
  ]);
  const complex = generateLectureSheet({
    templateId: "syllabes-complexes",
    soundId: "d",
    seed: 1,
    entitlements: atelierFicheEntitlements(true),
  });
  assert.deepEqual(complex.grid, [
    ["de", "dè", "dê", "dé"],
    ["do", "du", "da", "di"],
    ["dy", "ad", "ud", "od"],
    ["dru", "dar", "dor", "dir"],
  ]);
});

test("chaque son a une grille 4 x 4 et des phrases d'environ 15 mots", () => {
  for (const sound of LECTURE_SOUNDS) {
    const sheet = generateLectureSheet({
      templateId: "syllabes-simples",
      soundId: sound.id,
      seed: 2,
    });
    assert.equal(sheet.grid.length, 4);
    for (const row of sheet.grid) {
      assert.equal(row.length, 4);
      for (const cell of row) {
        assert.ok(cell.trim().length > 0);
      }
    }
    for (const sentence of sound.sentences) {
      const count = wordCount(sentence);
      assert.ok(count >= 12 && count <= 20, `${sound.id}: ${count} mots (${sentence})`);
      assert.match(sentence, /[.!?]$/);
      assert.equal(sentence.includes("  "), false);
      const hits = markSound(sentence, sound.id).filter((chunk) => chunk.hit);
      assert.ok(hits.length > 0, `${sound.id}: la phrase n'a pas le son`);
    }
  }
});

test("la phrase change avec la graine, la grille reste stable", () => {
  const first = generateLectureSheet({ templateId: "syllabes-simples", soundId: "m", seed: 1 });
  const second = generateLectureSheet({ templateId: "syllabes-simples", soundId: "m", seed: 2 });
  const third = generateLectureSheet({ templateId: "syllabes-simples", soundId: "m", seed: 3 });
  assert.deepEqual(first.grid, second.grid);
  const sentences = new Set([first.sentence, second.sentence, third.sentence]);
  assert.ok(sentences.size >= 2);
});

test("sans abonnement, les syllabes complexes restent verrouillées", () => {
  assert.throws(
    () =>
      generateLectureSheet({
        templateId: "syllabes-complexes",
        soundId: "d",
        seed: 1,
        entitlements: teacherFicheEntitlements(),
      }),
    FicheError,
  );
});

test("les PDF élève et corrigé s'impriment", () => {
  for (const template of LECTURE_TEMPLATES) {
    const sheet = generateLectureSheet({
      templateId: template.id,
      soundId: "d",
      seed: 4,
      entitlements: atelierFicheEntitlements(true),
    });
    assertPdf(buildLecturePdf(sheet, "eleve"));
    assertPdf(buildLecturePdf(sheet, "corrige"));
  }
});
