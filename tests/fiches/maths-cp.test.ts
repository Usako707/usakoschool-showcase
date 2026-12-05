import assert from "node:assert/strict";
import { test } from "node:test";

import {
  atelierFicheEntitlements,
  FicheError,
  isTemplateUnlocked,
  teacherFicheEntitlements,
} from "../../lib/fiches/access";
import { appleSlots } from "../../lib/maths-cp/apples";
import { generateMathsCpSheet } from "../../lib/maths-cp/generate";
import { buildMathsCpPdf } from "../../lib/maths-cp/pdf";
import {
  connectingLines,
  connectionsMissOtherDots,
  dotsClearOfDecorations,
  relierLayout,
} from "../../lib/maths-cp/relier-layout";
import { assertMathsCpCatalog, MATHS_CP_TEMPLATES } from "../../lib/maths-cp/templates";

function assertPdf(bytes: ArrayBuffer) {
  const raw = Buffer.from(bytes).toString("latin1");
  assert.ok(bytes.byteLength > 800);
  assert.equal(raw.slice(0, 5), "%PDF-");
  assert.equal(raw.includes("Identity-H"), false);
  assert.equal(raw.includes("Usako School"), true);
}

test("un seul modèle gratuit, les autres sont premium", () => {
  assertMathsCpCatalog();
  const free = MATHS_CP_TEMPLATES.filter((template) => template.access === "free");
  assert.equal(free.length, 1);
  assert.equal(free[0]?.id, "decomposer-nombre");
  assert.equal(isTemplateUnlocked(free[0]), true);
  for (const template of MATHS_CP_TEMPLATES) {
    if (template.access === "premium") {
      assert.equal(isTemplateUnlocked(template, teacherFicheEntitlements()), false);
      assert.equal(isTemplateUnlocked(template, atelierFicheEntitlements(true)), true);
    }
  }
});

test("les décompositions retrouvent bien le nombre cible, jusqu'à 10", () => {
  for (const seed of [1, 4, 9]) {
    const autoSheet = generateMathsCpSheet({ templateId: "decomposer-nombre", seed });
    assert.equal(autoSheet.mode, "decomposer");
    if (autoSheet.mode !== "decomposer") continue;
    assert.equal(autoSheet.frames.length, 3);
    const seen = new Set<number>();
    for (const frame of autoSheet.frames) {
      assert.ok(frame.target >= 3 && frame.target <= 10);
      assert.equal(frame.prompts.length, 4);
      assert.equal(new Set(frame.prompts.map((prompt) => prompt.left)).size, 4);
      for (const prompt of frame.prompts) {
        assert.equal(prompt.left + prompt.missing, frame.target);
        assert.ok(prompt.left >= 0 && prompt.missing >= 0);
      }
      seen.add(frame.target);
    }
    assert.equal(seen.size, 3);
  }

  const fixed = generateMathsCpSheet({ templateId: "decomposer-nombre", seed: 2, target: 5 });
  assert.equal(fixed.mode, "decomposer");
  if (fixed.mode !== "decomposer") return;
  assert.equal(fixed.frames.length, 1);
  assert.equal(fixed.frames[0]?.target, 5);
  const lefts = new Set(fixed.frames[0]?.prompts.map((prompt) => prompt.left));
  assert.equal(lefts.has(0), true);
  assert.equal(lefts.has(5), true);
});

test("la fiche des pommes commence par un exemple de 3 pommes", () => {
  const sheet = generateMathsCpSheet({
    templateId: "dessine-les-pommes",
    seed: 6,
    entitlements: atelierFicheEntitlements(true),
  });
  assert.equal(sheet.mode, "pommes");
  if (sheet.mode !== "pommes") return;
  assert.equal(sheet.rows[0]?.example, true);
  assert.equal(sheet.rows[0]?.count, 3);
  assert.ok(sheet.rows.length >= 4);
  assert.ok(sheet.rows.slice(1).every((row) => !row.example));
  const counts = sheet.rows.map((row) => row.count);
  assert.equal(new Set(counts).size, counts.length);
  for (const count of counts) {
    assert.ok(count >= 1 && count <= 10);
  }
  const slots = appleSlots(10, 120, 40);
  assert.equal(slots.length, 10);
  assert.ok(slots.every((slot) => slot.size > 0 && slot.x >= 0 && slot.y >= 0));
});

test("relier associe chaque calcul au bon nombre, sans croiser les points", () => {
  for (const seed of [1, 5, 11]) {
    const sheet = generateMathsCpSheet({
      templateId: "relier-calculs",
      seed,
      entitlements: atelierFicheEntitlements(true),
    });
    assert.equal(sheet.mode, "relier");
    if (sheet.mode !== "relier") continue;
    assert.equal(sheet.left.length, 6);
    assert.equal(sheet.right.length, 6);
    const values = sheet.left.map((item) => item.value).sort((a, b) => a - b);
    assert.deepEqual(
      sheet.right.map((item) => item.value).sort((a, b) => a - b),
      values,
    );
    assert.equal(new Set(values).size, values.length);
    for (const item of [...sheet.left, ...sheet.right]) {
      if (item.side === "add") {
        assert.equal((item.addLeft ?? 0) + (item.addRight ?? 0), item.value);
      }
      assert.ok(item.value >= 1 && item.value <= 10);
    }
    const layout = relierLayout(sheet.left.length, { x: 14, y: 50, w: 182, h: 220 });
    assert.equal(dotsClearOfDecorations(layout), true);
    const map = new Map(sheet.right.map((item, index) => [item.pairId, index]));
    const links = connectingLines(
      layout,
      sheet.left.map((item) => map.get(item.pairId) ?? 0),
    );
    assert.equal(connectionsMissOtherDots(layout, links), true);
    const leftIds = sheet.left.map((item) => item.pairId);
    const rightIds = sheet.right.map((item) => item.pairId);
    assert.notDeepEqual(leftIds, rightIds);
  }
});

test("sans abonnement, les modèles premium restent verrouillés", () => {
  assert.throws(
    () =>
      generateMathsCpSheet({
        templateId: "dessine-les-pommes",
        seed: 1,
        entitlements: teacherFicheEntitlements(),
      }),
    FicheError,
  );
  assert.throws(
    () =>
      generateMathsCpSheet({
        templateId: "relier-calculs",
        seed: 1,
        entitlements: teacherFicheEntitlements(),
      }),
    FicheError,
  );
});

test("les PDF élève et corrigé s'impriment pour les trois modèles", () => {
  for (const template of MATHS_CP_TEMPLATES) {
    const sheet = generateMathsCpSheet({
      templateId: template.id,
      seed: 8,
      entitlements: atelierFicheEntitlements(true),
      ...(template.mode === "decomposer" ? { target: 5 } : {}),
    });
    assertPdf(buildMathsCpPdf(sheet, "eleve"));
    assertPdf(buildMathsCpPdf(sheet, "corrige"));
  }
});
