import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import {
  atelierFicheEntitlements,
  isTemplateUnlocked,
  teacherFicheEntitlements,
} from "../../lib/fiches/access";
import { containRect, readDataImageSize } from "../../lib/fiches/image-fit";
import { createPdf } from "../../lib/fiches/pdf-kit";
import { generateVocabSheet } from "../../lib/vocabulaire/generate";
import { rasterizeCursiveWords } from "../../lib/vocabulaire/cursive-raster";
import { buildVocabPdf, fitVocabWords, labelsForPage } from "../../lib/vocabulaire/pdf";
import { formatWord } from "../../lib/vocabulaire/script";
import { assertVocabCatalog, VOCAB_TEMPLATES } from "../../lib/vocabulaire/templates";
import {
  assertVocabThemes,
  FAMILY_LOOKALIKES,
  MATCHING_EXCLUSIONS,
  MATCHING_EXCLUDED_IDS,
  VOCAB_THEMES,
  getVocabTheme,
} from "../../lib/vocabulaire/themes";
import {
  CURSIVE_EM_PX,
  PDF_TEXT_MAX_PT,
  sharedCursiveScale,
  sharedFontSize,
} from "../../lib/vocabulaire/word-size";

const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

test("un modèle gratuit et des images de packs réelles", () => {
  assertVocabCatalog();
  assertVocabThemes();
  const free = VOCAB_TEMPLATES.filter((template) => template.access === "free");
  assert.equal(free.length, 1);
  assert.equal(free[0]?.id, "relier-image-mot");
  assert.equal(free[0]?.mode, "relier");
  assert.equal(
    VOCAB_TEMPLATES.some((template) => template.id === "mot-sous-image"),
    false,
  );
  assert.equal(isTemplateUnlocked(free[0]), true);
  for (const template of VOCAB_TEMPLATES) {
    if (template.access === "premium") {
      assert.equal(isTemplateUnlocked(template, teacherFicheEntitlements()), false);
      assert.equal(isTemplateUnlocked(template, atelierFicheEntitlements(true)), true);
    }
  }
  for (const theme of VOCAB_THEMES) {
    for (const word of theme.words) {
      const filePath = path.join(process.cwd(), "public", word.imageUrl.replace(/^\//, ""));
      assert.equal(existsSync(filePath), true, word.imageUrl);
    }
  }
});

test("la famille n'assemble pas deux personnages indiscernables", () => {
  assert.equal(FAMILY_LOOKALIKES.length, 6);
  assert.deepEqual(
    FAMILY_LOOKALIKES.filter(([left]) => left === "famille-enfant"),
    [
      ["famille-enfant", "famille-frere"],
      ["famille-enfant", "famille-cousin"],
    ],
  );
  for (let seed = 1; seed <= 40; seed += 1) {
    for (const template of VOCAB_TEMPLATES) {
      const sheet = generateVocabSheet({
        templateId: template.id,
        themeId: "famille",
        script: "script",
        seed,
        entitlements: atelierFicheEntitlements(true),
      });
      const ids = new Set(sheet.cards.map((card) => card.id));
      assert.equal(sheet.cards.length, 6);
      for (const [left, right] of FAMILY_LOOKALIKES) {
        assert.equal(
          ids.has(left) && ids.has(right),
          false,
          `${left} avec ${right}, germe ${seed}`,
        );
      }
    }
  }
});

test("un mot ne reste pas en face de son image", () => {
  const theme = getVocabTheme("animaux");
  const ids = [
    "animaux-vache",
    "animaux-poule",
    "animaux-coq",
    "animaux-poussin",
    "animaux-chat",
    "animaux-chien",
  ];
  const words = ids.map((id) => {
    const word = theme.words.find((item) => item.id === id);
    if (!word) throw new Error(id);
    return word;
  });
  const windowAt = (start: number) => {
    const picked: typeof words = [];
    for (let step = 0; step < words.length && picked.length < 4; step += 1) {
      const word = words[(start + step) % words.length];
      if (word && !picked.some((item) => item.id === word.id)) picked.push(word);
    }
    return picked;
  };
  const sheets = [
    { start: 0, script: "script" as const, seed: 4 },
    { start: 4, script: "capitales" as const, seed: 5 },
    { start: 3, script: "script" as const, seed: 88 },
  ];
  for (const spec of sheets) {
    const picked = windowAt(spec.start);
    const sheet = generateVocabSheet({
      templateId: "relier-image-mot",
      themeId: "animaux",
      script: spec.script,
      seed: spec.seed,
      words: picked.map((word) => ({ id: word.id, label: word.label })),
      entitlements: atelierFicheEntitlements(true),
    });
    const labels = labelsForPage(sheet.cards, sheet.labels);
    labels.forEach((label, index) => {
      assert.notEqual(label.cardId, sheet.cards[index]?.id);
    });
    assert.deepEqual(
      [...labels.map((label) => label.cardId)].sort(),
      [...sheet.cards.map((card) => card.id)].sort(),
    );
  }
  const autre = generateVocabSheet({
    templateId: "relier-image-mot",
    themeId: "animaux",
    script: "script",
    seed: 88,
    words: windowAt(3).map((word) => ({ id: word.id, label: word.label })),
    entitlements: atelierFicheEntitlements(true),
  });
  const autreLabels = labelsForPage(autre.cards, autre.labels);
  assert.equal(autre.cards[2]?.label, "chien");
  assert.equal(autre.cards[3]?.label, "vache");
  assert.equal(autreLabels[2]?.formatted, "vache");
  assert.equal(autreLabels[3]?.formatted, "chien");
});

test("les écritures et les modes restent cohérents", () => {
  assert.equal(formatWord("sœur", "capitales"), "SŒUR");
  assert.equal(formatWord("tête", "script"), "tête");
  assert.equal(formatWord("Énervement", "cursive"), "énervement");
  assert.equal(formatWord("t-shirt", "capitales"), "T-SHIRT");

  const theme = VOCAB_THEMES[0];
  for (const template of VOCAB_TEMPLATES) {
    const sheet = generateVocabSheet({
      templateId: template.id,
      themeId: theme.id,
      script: "script",
      seed: 2,
      entitlements: atelierFicheEntitlements(true),
    });
    assert.equal(sheet.mode, template.mode);
    assert.ok(sheet.cards.length >= 6);
    assert.equal(sheet.labels.length, sheet.cards.length);
    const cardIds = new Set(sheet.cards.map((card) => card.id));
    for (const label of sheet.labels) {
      assert.equal(cardIds.has(label.cardId), true);
    }
    if (template.mode === "relier" || template.mode === "etiquettes") {
      assert.notDeepEqual(
        sheet.labels.map((label) => label.cardId),
        sheet.cards.map((card) => card.id),
      );
    } else {
      assert.deepEqual(
        sheet.labels.map((label) => label.cardId),
        sheet.cards.map((card) => card.id),
      );
    }
  }

  const capitals = generateVocabSheet({
    templateId: "relier-image-mot",
    themeId: "famille",
    script: "capitales",
    seed: 1,
  });
  for (const card of capitals.cards) {
    assert.equal(card.formatted, formatWord(card.label, "capitales"));
    assert.equal(card.formatted, card.formatted.toLocaleUpperCase("fr-FR"));
  }
  assert.equal(formatWord("sœur", "capitales"), "SŒUR");

  const first = generateVocabSheet({
    templateId: "ecrire-le-mot",
    themeId: "animaux",
    script: "cursive",
    seed: 1,
    entitlements: atelierFicheEntitlements(true),
  });
  const other = generateVocabSheet({
    templateId: "ecrire-le-mot",
    themeId: "animaux",
    script: "cursive",
    seed: 8,
    entitlements: atelierFicheEntitlements(true),
  });
  assert.notDeepEqual(
    first.cards.map((card) => card.id),
    other.cards.map((card) => card.id),
  );
});

test("le PDF de vocabulaire accepte les images et la cursive", () => {
  const sheet = generateVocabSheet({
    templateId: "etiquettes-a-decouper",
    themeId: "famille",
    script: "cursive",
    seed: 4,
    entitlements: atelierFicheEntitlements(true),
  });
  const images = { [sheet.cards[0].imageUrl]: TINY_PNG };
  const eleve = buildVocabPdf(sheet, "eleve", images);
  const corrige = buildVocabPdf(sheet, "corrige", {});
  for (const bytes of [eleve, corrige]) {
    const raw = Buffer.from(bytes).toString("latin1");
    assert.equal(raw.slice(0, 5), "%PDF-");
    assert.equal(raw.includes("Identity-H"), false);
    assert.equal(raw.includes("Usako School"), true);
  }
  const relier = generateVocabSheet({
    templateId: "relier-image-mot",
    themeId: "animaux",
    script: "script",
    seed: 3,
  });
  const student = Buffer.from(buildVocabPdf(relier, "eleve")).toString("latin1");
  const answer = Buffer.from(buildVocabPdf(relier, "corrige")).toString("latin1");
  assert.equal(student.includes("Relier"), true);
  assert.equal(answer.includes("Relier"), true);
  assert.equal(student.includes("l'image au mot"), true);
  assert.throws(
    () =>
      generateVocabSheet({
        templateId: "ecrire-le-mot",
        themeId: "animaux",
        script: "script",
        seed: 1,
        entitlements: teacherFicheEntitlements(),
      }),
    /pas encore disponible/,
  );
});

function pdfPageCount(raw: string): number {
  return raw.match(/\/Type \/Page(?!s)/g)?.length ?? 0;
}

test("les images gardent leur ratio et les fiches s'aèrent sur plusieurs pages", () => {
  const fitted = containRect({ x: 10, y: 20, w: 40, h: 40 }, { width: 1280, height: 720 });
  assert.ok(Math.abs(fitted.w / fitted.h - 1280 / 720) < 0.02);
  assert.ok(fitted.w <= 40 && fitted.h < 40);
  assert.ok(fitted.y > 20);

  const relier = generateVocabSheet({
    templateId: "relier-image-mot",
    themeId: "legumes",
    script: "script",
    seed: 2,
  });
  const relierPdf = Buffer.from(buildVocabPdf(relier, "eleve")).toString("latin1");
  assert.ok(pdfPageCount(relierPdf) >= 2);

  const etiquettes = generateVocabSheet({
    templateId: "etiquettes-a-decouper",
    themeId: "legumes",
    script: "script",
    seed: 2,
    entitlements: atelierFicheEntitlements(true),
  });
  const etiquettePdf = Buffer.from(buildVocabPdf(etiquettes, "eleve")).toString("latin1");
  assert.ok(pdfPageCount(etiquettePdf) >= 2);
  assert.equal(etiquettePdf.includes("Étiquettes à découper"), true);
});

test("les fiches à relier écartent les animaux trop proches", () => {
  assert.deepEqual(
    MATCHING_EXCLUSIONS.map((item) => [item.label, item.resembles]),
    [
      ["chaton", "chat"],
      ["chatte", "chat"],
      ["matou", "chat"],
      ["chiot", "chien"],
      ["chienne", "chien"],
      ["toutou", "chien"],
      ["veau", "vache"],
      ["taureau", "vache"],
      ["génisse", "vache"],
    ],
  );
  const animaux = VOCAB_THEMES.find((theme) => theme.id === "animaux");
  assert.ok(animaux);
  for (const item of MATCHING_EXCLUSIONS) {
    const filePath = path.join(
      process.cwd(),
      "public",
      "assets",
      "packs",
      "animaux",
      `${item.id.slice("animaux-".length)}.png`,
    );
    assert.equal(existsSync(filePath), true, item.label);
  }
  const galleryOnly = ["chatte", "matou", "toutou", "chienne", "genisse"];
  for (const label of galleryOnly) {
    assert.equal(
      animaux.words.some((word) => word.id === `animaux-${label}`),
      false,
      label,
    );
  }

  for (let seed = 1; seed <= 40; seed += 1) {
    for (const templateId of ["relier-image-mot", "etiquettes-a-decouper"]) {
      const sheet = generateVocabSheet({
        templateId,
        themeId: "animaux",
        script: "script",
        seed,
        entitlements: atelierFicheEntitlements(true),
      });
      assert.equal(sheet.cards.length, 6);
      for (const card of sheet.cards) {
        assert.equal(MATCHING_EXCLUDED_IDS.has(card.id), false, `${card.id} germe ${seed}`);
      }
    }
  }

  const seen = new Set<string>();
  for (let seed = 1; seed <= 40; seed += 1) {
    const sheet = generateVocabSheet({
      templateId: "ecrire-le-mot",
      themeId: "animaux",
      script: "script",
      seed,
      entitlements: atelierFicheEntitlements(true),
    });
    for (const card of sheet.cards) seen.add(card.id);
  }
  assert.equal(seen.has("animaux-chaton"), true);
  assert.equal(seen.has("animaux-chiot"), true);
  assert.equal(seen.has("animaux-veau"), true);
  assert.equal(seen.has("animaux-chat"), true);
  assert.equal(seen.has("animaux-chien"), true);
  assert.equal(seen.has("animaux-vache"), true);
});

test("un mot court ne grandit pas au-delà du mot le plus long", () => {
  assert.equal(sharedFontSize({ maxSize: 30, minSize: 12, boxWidth: 240, textWidthAtMax: 48 }), 30);
  assert.equal(sharedFontSize({ maxSize: 18, minSize: 8, boxWidth: 90, textWidthAtMax: 180 }), 9);
  assert.equal(sharedFontSize({ maxSize: 18, minSize: 12, boxWidth: 40, textWidthAtMax: 180 }), 12);
  const { text } = createPdf();
  const alone = fitVocabWords(text, "capitales", ["COQ"], { w: 80, h: 12 });
  assert.equal(alone.fontSize, PDF_TEXT_MAX_PT);
  const mixed = fitVocabWords(text, "capitales", ["COQ", "MONTGOLFIERE"], { w: 28, h: 12 });
  assert.ok(mixed.fontSize < PDF_TEXT_MAX_PT);
  assert.ok(mixed.fontSize >= 8);

  const font = new Uint8Array(
    readFileSync(path.join(process.cwd(), "public/fonts/Marelle-Regular.ttf")),
  );
  const words = ["veau", "poule", "chien", "vache"];
  const cursive = rasterizeCursiveWords(words, font);
  const aloneVeau = rasterizeCursiveWords(["veau"], font);
  const veau = readDataImageSize(cursive.veau ?? "");
  const poule = readDataImageSize(cursive.poule ?? "");
  const sameVeau = readDataImageSize(aloneVeau.veau ?? "");
  assert.ok(veau && poule && sameVeau);
  assert.deepEqual(veau, sameVeau);
  assert.ok(veau.height < poule.height * 0.7, `${veau.height} contre ${poule.height}`);
  const box = { x: 0, y: 0, w: 260, h: 68 };
  const scale = sharedCursiveScale(box, [veau, poule]);
  const veauHeight = veau.height * scale;
  const pouleHeight = poule.height * scale;
  assert.ok(pouleHeight <= box.h + 0.2);
  assert.ok(veauHeight < pouleHeight - 4);
  assert.ok(veauHeight <= box.h * (veau.height / CURSIVE_EM_PX) + 0.2);
  const filled = containRect(box, veau);
  assert.ok(veauHeight < filled.h - 4, `${veauHeight} contre ${filled.h}`);

  const fit = fitVocabWords(text, "cursive", words, { w: 74, h: 27 }, cursive);
  const placedVeau = veau.height * fit.cursiveScale;
  const placedPoule = poule.height * fit.cursiveScale;
  assert.ok(Math.abs(placedVeau / veau.height - placedPoule / poule.height) < 0.0001);
  assert.ok(placedVeau < containRect({ x: 0, y: 0, w: 74, h: 27 }, veau).h - 1);
});

test("la cursive Marelle est dessinée sans police Identity-H", () => {
  const font = new Uint8Array(
    readFileSync(path.join(process.cwd(), "public/fonts/Marelle-Regular.ttf")),
  );
  const sheet = generateVocabSheet({
    templateId: "ecrire-le-mot",
    themeId: "famille",
    script: "cursive",
    seed: 3,
    entitlements: atelierFicheEntitlements(true),
  });
  const words = sheet.cards.map((card) => card.formatted);
  const cursive = rasterizeCursiveWords(words, font);
  assert.equal(cursive[words[0] ?? ""]?.startsWith("data:image/png;base64,"), true);
  const raw = Buffer.from(buildVocabPdf(sheet, "corrige", {}, cursive)).toString("latin1");
  assert.equal(raw.slice(0, 5), "%PDF-");
  assert.equal(raw.includes("Identity-H"), false);
  assert.equal(raw.includes("Usako School"), true);
});
