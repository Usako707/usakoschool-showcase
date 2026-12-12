import assert from "node:assert/strict";
import { test } from "node:test";

import { readFileSync } from "node:fs";

import {
  atelierFicheEntitlements,
  FicheError,
  teacherFicheEntitlements,
} from "../../lib/fiches/access";
import { renderFichePdf } from "../../lib/fiches/render";
import { generateLectureSheet } from "../../lib/lecture/generate";
import { buildLecturePdf } from "../../lib/lecture/pdf";
import { markSentence } from "../../lib/lecture/silent-letters";
import { lectureInstruction, lectureSheetInstruction } from "../../lib/lecture/templates";

const PREMIUM = atelierFicheEntitlements(true);
const FREE = teacherFicheEntitlements(false);
const NO_SENTENCE = "Lis les syllabes à voix haute.";
const WITH_SENTENCE = "Lis les syllabes à voix haute. Puis lis la phrase.";

/**
 * Texte du PDF, morceau par morceau. La phrase est dessinée en plusieurs morceaux
 * (lettres muettes grisées, son souligné), donc on recolle les textes entre parenthèses.
 */
function decode(bytes: ArrayBuffer): string {
  const raw = new TextDecoder("latin1" as "utf-8").decode(new Uint8Array(bytes));
  return [...raw.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)]
    .map((match) => (match[1] ?? "").replace(/\\([()\\])/g, "$1"))
    .join("");
}

function hasSentenceBlock(bytes: ArrayBuffer): boolean {
  const raw = new TextDecoder("latin1" as "utf-8").decode(new Uint8Array(bytes));
  return raw.includes("(La phrase) Tj");
}

// L'aperçu ne se rend pas dans ce lanceur de tests (JSX) : on vérifie qu'il
// affiche « La phrase » seulement quand la fiche demande la phrase.
const PREVIEW_SOURCE = readFileSync(
  new URL("../../components/teacher/lecture-preview.tsx", import.meta.url),
  "utf8",
);

test("par défaut, la fiche de lecture n'a pas de phrase d'entraînement", () => {
  for (const templateId of ["syllabes-simples", "syllabes-complexes"]) {
    const sheet = generateLectureSheet({
      templateId,
      soundId: "pl",
      seed: 1,
      entitlements: PREMIUM,
    });
    assert.equal(sheet.showSentence, false, templateId);
    assert.equal(sheet.instruction, NO_SENTENCE);
    assert.equal(lectureSheetInstruction(sheet, "eleve"), NO_SENTENCE);
    assert.equal(
      lectureSheetInstruction(sheet, "corrige"),
      "Les lettres du son travaillé sont soulignées.",
    );
    for (const variant of ["eleve", "corrige"] as const) {
      const pdf = decode(buildLecturePdf(sheet, variant));
      assert.equal(
        hasSentenceBlock(buildLecturePdf(sheet, variant)),
        false,
        templateId + " " + variant,
      );
      assert.equal(pdf.includes(sheet.sentence), false, templateId + " " + variant);
      assert.equal(pdf.includes("Puis lis la phrase"), false, templateId + " " + variant);
    }
    assert.ok(decode(buildLecturePdf(sheet, "eleve")).includes(NO_SENTENCE));
  }
  assert.equal(
    generateLectureSheet({
      templateId: "syllabes-simples",
      soundId: "d",
      seed: 1,
      showSentence: false,
    }).showSentence,
    false,
  );
});

test("l'aperçu suit le même réglage que le PDF", () => {
  assert.ok(PREVIEW_SOURCE.includes("{sheet.showSentence ? ("));
  assert.ok(PREVIEW_SOURCE.includes("La phrase"));
  assert.ok(PREVIEW_SOURCE.includes("lectureSheetInstruction(sheet, variant)"));
});

test("avec la phrase d'entraînement, la fiche montre la phrase et la consigne complète", () => {
  const sheet = generateLectureSheet({
    templateId: "syllabes-complexes",
    soundId: "pl",
    seed: 1,
    entitlements: PREMIUM,
    showSentence: true,
  });
  assert.equal(sheet.showSentence, true);
  assert.equal(sheet.instruction, WITH_SENTENCE);
  assert.equal(lectureInstruction("eleve", true), WITH_SENTENCE);
  assert.equal(lectureInstruction("eleve"), NO_SENTENCE);
  assert.equal(
    lectureSheetInstruction(sheet, "corrige"),
    "Voici la phrase. Les lettres du son travaillé sont soulignées.",
  );
  for (const variant of ["eleve", "corrige"] as const) {
    const pdf = decode(buildLecturePdf(sheet, variant));
    assert.ok(hasSentenceBlock(buildLecturePdf(sheet, variant)), variant);
    assert.ok(pdf.includes(sheet.sentence), variant);
  }
  // Lettres muettes grisées et son souligné au corrigé, comme avant.
  const chunks = markSentence(sheet.sentence, "pl", { underline: true, silent: true });
  assert.ok(chunks.some((chunk) => chunk.hit));
  assert.ok(
    chunks.some((chunk) => chunk.silent),
    "lettres muettes attendues dans la phrase",
  );
});

test("la phrase écrite par la maîtresse reste facultative et réservée à Premium", () => {
  const own = generateLectureSheet({
    templateId: "syllabes-simples",
    soundId: "d",
    seed: 1,
    entitlements: PREMIUM,
    showSentence: true,
    custom: { sentence: "Léa donne des dés à Noé." },
  });
  assert.equal(own.sentence, "Léa donne des dés à Noé.");
  assert.ok(decode(buildLecturePdf(own, "eleve")).includes("Léa donne des dés à Noé."));
  assert.throws(
    () =>
      generateLectureSheet({
        templateId: "syllabes-simples",
        soundId: "d",
        seed: 1,
        entitlements: FREE,
        showSentence: true,
        custom: { sentence: "Léa donne des dés à Noé." },
      }),
    FicheError,
  );
  const hidden = generateLectureSheet({
    templateId: "syllabes-simples",
    soundId: "d",
    seed: 1,
    entitlements: PREMIUM,
    custom: { sentence: "Léa donne des dés à Noé." },
  });
  assert.equal(hidden.showSentence, false);
  assert.equal(decode(buildLecturePdf(hidden, "eleve")).includes("Léa donne"), false);
  // Consigne écrite par la personne : gardée telle quelle, même sans phrase.
  const customInstruction = generateLectureSheet({
    templateId: "syllabes-simples",
    soundId: "d",
    seed: 1,
    entitlements: PREMIUM,
    custom: { instruction: "Lis chaque case, puis colorie." },
  });
  assert.equal(customInstruction.instruction, "Lis chaque case, puis colorie.");
});

test("le PDF du serveur suit le réglage de la phrase comme l'aperçu", async () => {
  const deps = {
    entitlements: FREE,
    imageAccess: async () => undefined,
    loadImages: async () => ({}),
    cursiveFont: async () => new Uint8Array(),
  } as unknown as Parameters<typeof renderFichePdf>[1];
  for (const variant of ["eleve", "corrige"] as const) {
    const base = { templateId: "syllabes-simples", soundId: "pl", seed: 2 };
    const without = await renderFichePdf(
      { tool: "lecture", variant, input: { ...base, showSentence: false } },
      deps,
    );
    const missing = await renderFichePdf({ tool: "lecture", variant, input: base }, deps);
    const withSentence = await renderFichePdf(
      { tool: "lecture", variant, input: { ...base, showSentence: true } },
      deps,
    );
    assert.ok(without.ok && missing.ok && withSentence.ok);
    if (!without.ok || !missing.ok || !withSentence.ok) return;
    assert.equal(hasSentenceBlock(without.bytes), false, variant);
    assert.equal(hasSentenceBlock(missing.bytes), false, variant);
    assert.ok(hasSentenceBlock(withSentence.bytes), variant);
    const sheet = generateLectureSheet({ ...base, showSentence: true });
    assert.ok(decode(withSentence.bytes).includes(sheet.sentence), variant);
  }
});
