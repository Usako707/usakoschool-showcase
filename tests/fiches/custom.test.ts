import assert from "node:assert/strict";
import { test } from "node:test";

import {
  atelierFicheEntitlements,
  FicheError,
  teacherFicheEntitlements,
} from "../../lib/fiches/access";
import { choicesFromSheet, mathImageUrls } from "../../lib/gommettes/custom";
import { generateMathSheet, sheetNumbers } from "../../lib/gommettes/generate";
import { buildMathPdf } from "../../lib/gommettes/pdf";
import { CUSTOM_THEME_ID } from "../../lib/vocabulaire/custom";
import { generateVocabSheet } from "../../lib/vocabulaire/generate";
import { VOCAB_THEMES } from "../../lib/vocabulaire/themes";

const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const chat = VOCAB_THEMES[0].words[0];
const chien = VOCAB_THEMES[0].words[2];

test("le mode personnalisé du vocabulaire garde les mots choisis", () => {
  const sheet = generateVocabSheet({
    templateId: "relier-image-mot",
    themeId: "animaux",
    script: "capitales",
    seed: 4,
    words: [
      { id: chat.id, label: "minou" },
      { id: chien.id, label: "toutou" },
    ],
    entitlements: atelierFicheEntitlements(true),
  });
  assert.equal(sheet.access, "premium");
  assert.equal(sheet.themeId, CUSTOM_THEME_ID);
  assert.equal(sheet.themeTitle, "Mes mots");
  assert.deepEqual(
    sheet.cards.map((card) => [card.id, card.label, card.formatted, card.imageUrl]),
    [
      [chat.id, "minou", "MINOU", chat.imageUrl],
      [chien.id, "toutou", "TOUTOU", chien.imageUrl],
    ],
  );
  assert.equal(sheet.labels.length, 2);
  assert.notDeepEqual(
    sheet.labels.map((label) => label.cardId),
    sheet.cards.map((card) => card.id),
  );
});

test("le vocabulaire personnalisé reste fermé sans droit Premium", () => {
  assert.throws(
    () =>
      generateVocabSheet({
        templateId: "relier-image-mot",
        themeId: "animaux",
        script: "script",
        seed: 1,
        words: [
          { id: chat.id, label: "chat" },
          { id: chien.id, label: "chien" },
        ],
        entitlements: teacherFicheEntitlements(),
      }),
    /personnalisé/,
  );
});

test("une image inconnue ou un mot vide est refusé", () => {
  assert.throws(
    () =>
      generateVocabSheet({
        templateId: "ecrire-le-mot",
        themeId: "animaux",
        script: "script",
        seed: 1,
        words: [
          { id: "inconnu", label: "chat" },
          { id: chien.id, label: "chien" },
        ],
      }),
    FicheError,
  );
  assert.throws(
    () =>
      generateVocabSheet({
        templateId: "ecrire-le-mot",
        themeId: "animaux",
        script: "script",
        seed: 1,
        words: [
          { id: chat.id, label: "   " },
          { id: chien.id, label: "chien" },
        ],
        entitlements: atelierFicheEntitlements(true),
      }),
    /mot/,
  );
});

test("un thème automatique ne change pas quand on ne passe pas de mots", () => {
  const sheet = generateVocabSheet({
    templateId: "relier-image-mot",
    themeId: "animaux",
    script: "script",
    seed: 2,
    entitlements: teacherFicheEntitlements(),
  });
  assert.equal(sheet.access, "free");
  assert.equal(sheet.themeId, "animaux");
  assert.ok(sheet.cards.length >= 6);
});

test("les gommettes personnalisées utilisent les nombres et les images choisis", () => {
  const sheet = generateMathSheet({
    templateId: "compter-gommettes",
    levelId: "GS",
    seed: 1,
    custom: {
      kind: "counts",
      items: [
        { count: 2, imageId: chat.id },
        { count: 5, imageId: null },
      ],
    },
    entitlements: atelierFicheEntitlements(true),
  });
  assert.equal(sheet.mode, "compter");
  assert.equal(sheet.access, "premium");
  if (sheet.mode !== "compter") return;
  assert.deepEqual(
    sheet.items.map((item) => item.count),
    [2, 5],
  );
  assert.equal(sheet.items[0]?.imageUrl, chat.imageUrl);
  assert.equal(sheet.items[1]?.imageUrl, undefined);
  assert.deepEqual(mathImageUrls(sheet), [chat.imageUrl]);
  const pdf = buildMathPdf(sheet, "eleve", { [chat.imageUrl]: TINY_PNG });
  assert.equal(Buffer.from(pdf).toString("latin1").slice(0, 5), "%PDF-");
});

test("les dominos personnalisés additionnent les valeurs choisies", () => {
  const sheet = generateMathSheet({
    templateId: "dominos-somme",
    levelId: "CP",
    seed: 3,
    custom: {
      kind: "pairs",
      items: [
        { left: 4, right: 0, leftImageId: chat.id, rightImageId: chien.id },
        { left: 10, right: 2, leftImageId: null, rightImageId: null },
      ],
    },
    entitlements: atelierFicheEntitlements(true),
  });
  assert.equal(sheet.mode, "dominos");
  if (sheet.mode !== "dominos") return;
  assert.deepEqual(
    sheet.items.map((item) => [item.left, item.right, item.sum]),
    [
      [4, 0, 4],
      [10, 2, 12],
    ],
  );
  assert.equal(sheet.items[0]?.leftImageUrl, chat.imageUrl);
  assert.equal(sheet.items[0]?.rightImageUrl, chien.imageUrl);
  for (const value of sheetNumbers(sheet)) {
    assert.ok(value >= 0);
  }
});

test("associer refuse deux dominos avec le même résultat", () => {
  assert.throws(
    () =>
      generateMathSheet({
        templateId: "dominos-associer",
        levelId: "GS",
        seed: 1,
        custom: {
          kind: "pairs",
          items: [
            { left: 1, right: 2, leftImageId: null, rightImageId: null },
            { left: 2, right: 1, leftImageId: null, rightImageId: null },
          ],
        },
        entitlements: atelierFicheEntitlements(true),
      }),
    /différent/,
  );
});

test("un nombre hors niveau est refusé, et le mode personnalisé est fermé sans droit", () => {
  assert.throws(
    () =>
      generateMathSheet({
        templateId: "compter-gommettes",
        levelId: "PS",
        seed: 1,
        custom: { kind: "counts", items: [{ count: 9, imageId: null }] },
        entitlements: atelierFicheEntitlements(true),
      }),
    /entre 1 et 3/,
  );
  assert.throws(
    () =>
      generateMathSheet({
        templateId: "compter-gommettes",
        levelId: "PS",
        seed: 1,
        custom: { kind: "counts", items: [{ count: 2, imageId: null }] },
        entitlements: teacherFicheEntitlements(),
      }),
    /personnalisé/,
  );
});

test("les choix repartent de la fiche automatique", () => {
  const sheet = generateMathSheet({
    templateId: "coller-gommettes",
    levelId: "MS",
    seed: 8,
    entitlements: atelierFicheEntitlements(true),
  });
  const choices = choicesFromSheet(sheet);
  assert.equal(choices.kind, "counts");
  const custom = generateMathSheet({
    templateId: "coller-gommettes",
    levelId: "MS",
    seed: 8,
    custom: choices,
    entitlements: atelierFicheEntitlements(true),
  });
  assert.deepEqual(sheetNumbers(custom), sheetNumbers(sheet));
});

test("un tableau personnalisé calcule le produit", () => {
  const sheet = generateMathSheet({
    templateId: "tableaux-multiplication",
    levelId: "CE1",
    seed: 2,
    custom: { kind: "arrays", items: [{ rows: 3, cols: 4, imageId: chat.id }] },
    entitlements: atelierFicheEntitlements(true),
  });
  assert.equal(sheet.mode, "tableaux");
  if (sheet.mode !== "tableaux") return;
  assert.equal(sheet.items[0]?.product, 12);
  assert.equal(sheet.items[0]?.imageUrl, chat.imageUrl);
});
