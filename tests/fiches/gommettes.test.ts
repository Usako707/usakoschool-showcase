import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  atelierFicheEntitlements,
  FicheError,
  isTemplateUnlocked,
  teacherFicheEntitlements,
} from "../../lib/fiches/access";
import { dotPositions } from "../../lib/gommettes/dots";
import { exerciseCount, generateMathSheet, sheetNumbers } from "../../lib/gommettes/generate";
import {
  getMathLevel,
  isMaternelleMathLevel,
  MATH_LEVELS,
  MATERNELLE_MATH_LEVELS,
} from "../../lib/gommettes/levels";
import { buildMathPdf } from "../../lib/gommettes/pdf";
import {
  assertMathCatalog,
  MATH_TEMPLATES,
  pointsInstruction,
  templatesForLevel,
} from "../../lib/gommettes/templates";
import type { LevelId, MathMode, MathSheet } from "../../lib/gommettes/types";

const LEVELS: LevelId[] = ["PS", "MS", "GS", "CP", "CE1", "CE2"];

function assertPdf(bytes: ArrayBuffer) {
  const raw = Buffer.from(bytes).toString("latin1");
  assert.ok(bytes.byteLength > 800);
  assert.equal(raw.slice(0, 5), "%PDF-");
  assert.equal(raw.includes("Identity-H"), false);
  assert.equal(raw.includes("Usako School"), true);
}

test("un seul modèle gratuit, les autres sont premium", () => {
  assertMathCatalog();
  const free = MATH_TEMPLATES.filter((template) => template.access === "free");
  assert.equal(free.length, 1);
  assert.equal(free[0]?.id, "compter-gommettes");
  assert.equal(isTemplateUnlocked(free[0]), true);
  for (const template of MATH_TEMPLATES) {
    if (template.access === "premium") {
      assert.equal(isTemplateUnlocked(template, teacherFicheEntitlements()), false);
      assert.equal(isTemplateUnlocked(template, atelierFicheEntitlements(true)), true);
    }
  }
});

test("les nombres restent positifs et varient selon le niveau", () => {
  for (const level of MATH_LEVELS) {
    for (const template of templatesForLevel(level.id)) {
      const first = generateMathSheet({
        templateId: template.id,
        levelId: level.id,
        seed: 3,
        entitlements: atelierFicheEntitlements(true),
      });
      const second = generateMathSheet({
        templateId: template.id,
        levelId: level.id,
        seed: 9,
        entitlements: atelierFicheEntitlements(true),
      });
      for (const value of [...sheetNumbers(first), ...sheetNumbers(second)]) {
        assert.ok(value >= 0, `${template.id} ${level.id} a un nombre négatif`);
        assert.equal(Number.isInteger(value), true);
      }
      assert.notDeepEqual(sheetNumbers(first), sheetNumbers(second));
      if (first.mode === "compter" || first.mode === "coller") {
        const distinct = new Set(first.items.map((item) => item.count));
        const span = level.countMax - level.countMin + 1;
        assert.ok(distinct.size >= Math.min(3, span));
        for (const item of first.items) {
          assert.ok(item.count >= level.countMin && item.count <= level.countMax);
        }
      }
    }
  }
});

test("les dominos additionnent les deux moitiés", () => {
  for (const levelId of LEVELS) {
    const sheet = generateMathSheet({
      templateId: "dominos-somme",
      levelId,
      seed: 4,
      entitlements: atelierFicheEntitlements(true),
    });
    assert.equal(sheet.mode, "dominos");
    if (sheet.mode !== "dominos") continue;
    assert.ok(sheet.items.length >= 4);
    for (const item of sheet.items) {
      assert.equal(item.sum, item.left + item.right);
      assert.ok(item.left >= 0 && item.right >= 0);
    }
  }
});

test("associer et découper proposent des résultats uniques et mélangés", () => {
  for (const levelId of LEVELS) {
    const match = generateMathSheet({
      templateId: "dominos-associer",
      levelId,
      seed: 6,
      entitlements: atelierFicheEntitlements(true),
    });
    assert.equal(match.mode, "associer");
    if (match.mode !== "associer") continue;
    const sums = match.items.map((item) => item.sum);
    assert.equal(new Set(sums).size, sums.length);
    for (const item of match.items) {
      assert.equal(item.sum, item.left + item.right);
    }
    assert.deepEqual(
      match.results.map((item) => item.sum).sort((a, b) => a - b),
      sums.slice().sort((a, b) => a - b),
    );
    assert.notDeepEqual(
      match.results.map((item) => item.code),
      match.items.map((item) => item.code),
    );

    const cut = generateMathSheet({
      templateId: "jeu-decoupage",
      levelId,
      seed: 6,
      entitlements: atelierFicheEntitlements(true),
    });
    assert.equal(cut.mode, "decoupage");
    if (cut.mode !== "decoupage") continue;
    const pictureSums = cut.pictures.map((item) => item.sum);
    assert.equal(new Set(pictureSums).size, pictureSums.length);
    assert.deepEqual(
      cut.labels.map((item) => item.sum).sort((a, b) => a - b),
      pictureSums.slice().sort((a, b) => a - b),
    );
    if (levelId === "PS" || levelId === "MS") {
      assert.ok(cut.pictures.every((item) => item.kind === "gommettes" && item.right === 0));
    } else {
      assert.ok(
        cut.pictures.every((item) => item.kind === "domino" && item.sum === item.left + item.right),
      );
    }
  }
});

test("les tableaux de multiplication sont réservés au CE1 et au CE2", () => {
  for (const levelId of ["PS", "MS", "GS", "CP"] as const) {
    assert.equal(
      templatesForLevel(levelId).some((item) => item.mode === "tableaux"),
      false,
    );
    assert.throws(
      () => generateMathSheet({ templateId: "tableaux-multiplication", levelId, seed: 1 }),
      FicheError,
    );
  }
  for (const levelId of ["CE1", "CE2"] as const) {
    const sheet = generateMathSheet({
      templateId: "tableaux-multiplication",
      levelId,
      seed: 2,
      entitlements: atelierFicheEntitlements(true),
    });
    assert.equal(sheet.mode, "tableaux");
    if (sheet.mode !== "tableaux") continue;
    const keys = new Set<string>();
    for (const item of sheet.items) {
      assert.ok(item.rows >= 2 && item.cols >= 2);
      assert.equal(item.product, item.rows * item.cols);
      keys.add(`${item.rows}x${item.cols}`);
    }
    assert.equal(keys.size, sheet.items.length);
  }
});

test("un modèle premium refusé sans droit, accepté dans l'atelier", () => {
  assert.throws(
    () =>
      generateMathSheet({
        templateId: "dominos-somme",
        levelId: "GS",
        seed: 1,
        entitlements: teacherFicheEntitlements(),
      }),
    /pas encore disponible/,
  );
  const sheet = generateMathSheet({
    templateId: "dominos-somme",
    levelId: "GS",
    seed: 1,
    entitlements: atelierFicheEntitlements(true),
  });
  assert.equal(sheet.access, "premium");
});

test("les consignes en points n'écrivent aucun chiffre", () => {
  const modes = ["compter", "coller", "dominos", "associer", "decoupage"] as const;
  for (const mode of modes) {
    for (const variant of ["eleve", "corrige"] as const) {
      const instruction = pointsInstruction(mode, variant);
      assert.equal(/[0-9]/.test(instruction), false, instruction);
      assert.equal(/chiffre/i.test(instruction), false, instruction);
    }
  }
});

test("la notation en points remplace la consigne qui demande d'écrire un nombre", () => {
  const ids = ["compter-gommettes", "coller-gommettes", "jeu-decoupage"] as const;
  for (const templateId of ids) {
    const sheet = generateMathSheet({
      templateId,
      levelId: "PS",
      seed: 4,
      entitlements: atelierFicheEntitlements(true),
    });
    for (const variant of ["eleve", "corrige"] as const) {
      const raw = Buffer.from(buildMathPdf(sheet, variant, {}, { notation: "points" })).toString(
        "latin1",
      );
      assert.equal(raw.includes("Usako School"), true);
      assert.equal(raw.includes("écris le nombre"), false, templateId);
      assert.equal(raw.includes("nombre écrit"), false, templateId);
      assert.equal(raw.includes("chiffre"), false, templateId);
      assert.equal(raw.includes("bon nombre"), false, templateId);
      if (templateId === "coller-gommettes") {
        assert.equal(raw.includes("doigts"), false, templateId);
        assert.equal(raw.includes("points"), true, templateId);
        if (variant === "eleve") assert.equal(raw.includes("colle ici"), true);
      }
    }
  }
  const digits = generateMathSheet({ templateId: "compter-gommettes", levelId: "PS", seed: 4 });
  const withDigits = Buffer.from(buildMathPdf(digits, "eleve")).toString("latin1");
  assert.equal(withDigits.includes("écris le nombre"), true);
});

test("les PDF élève et corrigé se construisent pour chaque mode", () => {
  const cases: Array<{ id: string; levelId: LevelId; mode: MathMode }> = [
    { id: "compter-gommettes", levelId: "PS", mode: "compter" },
    { id: "coller-gommettes", levelId: "MS", mode: "coller" },
    { id: "dominos-somme", levelId: "GS", mode: "dominos" },
    { id: "dominos-associer", levelId: "CP", mode: "associer" },
    { id: "jeu-decoupage", levelId: "CE1", mode: "decoupage" },
    { id: "tableaux-multiplication", levelId: "CE2", mode: "tableaux" },
  ];
  for (const item of cases) {
    const sheet: MathSheet = generateMathSheet({
      templateId: item.id,
      levelId: item.levelId,
      seed: 5,
      entitlements: atelierFicheEntitlements(true),
    });
    assert.equal(sheet.mode, item.mode);
    assertPdf(buildMathPdf(sheet, "eleve"));
    assertPdf(buildMathPdf(sheet, "corrige"));
  }
  assert.equal(exerciseCount(MATH_LEVELS[0], "decoupage"), 3);
  assert.equal(dotPositions(0).length, 0);
  assert.equal(dotPositions(5).length, 5);
  assert.equal(dotPositions(12).length, 12);
});

test("Gommettes et dominos ne propose que la maternelle : PS, MS et GS", () => {
  assert.deepEqual(
    MATERNELLE_MATH_LEVELS.map((level) => level.label),
    ["Petite section", "Moyenne section", "Grande section"],
  );
  for (const levelId of ["PS", "MS", "GS"] as const) {
    assert.equal(isMaternelleMathLevel(levelId), true, levelId);
    assert.ok(templatesForLevel(levelId).length > 0, levelId);
  }
  for (const levelId of ["CP", "CE1", "CE2"] as const) {
    assert.equal(isMaternelleMathLevel(levelId), false, levelId);
  }
  const atelier = readFileSync("components/teacher/gommettes-atelier.tsx", "utf8");
  assert.ok(atelier.includes("{MATERNELLE_MATH_LEVELS.map((item) => ("));
  assert.equal(atelier.includes("{MATH_LEVELS.map((item) => ("), false);
  assert.equal(atelier.includes("\u2014"), false);

  // Anciennes créations en CP, CE1 ou CE2 : toujours lisibles et générables, sans plantage.
  for (const levelId of ["CP", "CE1", "CE2"] as const) {
    assert.equal(getMathLevel(levelId).id, levelId);
    const template = templatesForLevel(levelId)[0];
    const sheet = generateMathSheet({
      templateId: template.id,
      levelId,
      seed: 1,
      entitlements: teacherFicheEntitlements(),
    });
    assert.equal(sheet.levelId ?? levelId, levelId);
  }
});
