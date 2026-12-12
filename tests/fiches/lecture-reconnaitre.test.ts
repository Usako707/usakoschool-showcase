import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  atelierFicheEntitlements,
  FicheError,
  isTemplateUnlocked,
  teacherFicheEntitlements,
} from "../../lib/fiches/access";
import { readDataImageSize } from "../../lib/fiches/image-fit";
import { renderFichePdf, type RenderDeps } from "../../lib/fiches/render";
import { generateLectureSheet } from "../../lib/lecture/generate";
import {
  cursiveLetterWords,
  generateLetterRecognition,
  getLectureLetter,
  isUpperText,
  LECTURE_LETTERS,
  LETTER_GRID_COLUMNS,
  LETTER_GRID_ROWS,
  LETTER_SCRIPTS,
  LETTER_TARGETS_PER_SCRIPT,
} from "../../lib/lecture/letters";
import { rasterizeLetterImages } from "../../lib/lecture/letters-cursive";
import { buildLecturePdf, lecturePdfFileName } from "../../lib/lecture/pdf";
import {
  assertLectureCatalog,
  getLectureTemplate,
  LECTURE_TEMPLATES,
  lectureSheetInstruction,
} from "../../lib/lecture/templates";
import type { LectureSheet } from "../../lib/lecture/types";
import { rasterizeCursiveWords } from "../../lib/vocabulaire/cursive-raster";

const TEMPLATE = "reconnaitre-lettre";
const PREMIUM = atelierFicheEntitlements(true);
const FONT = new Uint8Array(readFileSync("public/fonts/Marelle-Regular.ttf"));
const SEEDS = [1, 2, 3, 17, 404];
const EM_DASH = "\u2014";
const EN_DASH = "\u2013";
// Le rouge du corrigé, tel que jsPDF l'écrit (200, 48, 70).
const CIRCLE_OPERATOR = /0\.78 0\.19 0\.27 RG/g;

function sheetFor(letterId: string, seed = 1): LectureSheet {
  return generateLectureSheet({
    templateId: TEMPLATE,
    soundId: "d",
    letterId,
    seed,
    entitlements: PREMIUM,
  });
}

function pdfText(bytes: ArrayBuffer): string {
  return Buffer.from(bytes).toString("latin1");
}

function assertValidPdf(bytes: ArrayBuffer) {
  const raw = pdfText(bytes);
  assert.ok(bytes.byteLength > 800);
  assert.equal(raw.slice(0, 5), "%PDF-");
  assert.equal(raw.includes("Identity-H"), false);
  assert.equal(raw.includes("Usako School"), true);
  assert.equal(raw.includes(EM_DASH), false);
  assert.equal(raw.includes(EN_DASH), false);
  assert.equal((raw.match(/\/Type \/Page\b/g) ?? []).length, 1, "une seule page A4");
}

function deps(): RenderDeps {
  return {
    entitlements: teacherFicheEntitlements(true),
    imageAccess: async () => {
      throw new Error("pas d'images dans cette fiche");
    },
    loadImages: async () => ({}),
    cursiveFont: async () => FONT,
  };
}

test("« Reconnaître la lettre » est dans le catalogue, en Premium, sans toucher au modèle gratuit", () => {
  assertLectureCatalog();
  const template = getLectureTemplate(TEMPLATE);
  assert.equal(template.title, "Reconnaître la lettre");
  assert.equal(template.mode, "lettre");
  assert.equal(template.access, "premium");
  assert.equal(isTemplateUnlocked(template, teacherFicheEntitlements()), false);
  assert.equal(isTemplateUnlocked(template, PREMIUM), true);
  const free = LECTURE_TEMPLATES.filter((item) => item.access === "free");
  assert.deepEqual(
    free.map((item) => item.id),
    ["syllabes-simples"],
  );
  assert.throws(
    () =>
      generateLectureSheet({
        templateId: TEMPLATE,
        soundId: "d",
        letterId: "a",
        seed: 1,
        entitlements: teacherFicheEntitlements(),
      }),
    FicheError,
  );
});

test("les 21 lettres du programme : 7 voyelles et 14 consonnes", () => {
  assert.equal(LECTURE_LETTERS.length, 21);
  const ids = LECTURE_LETTERS.map((item) => item.id);
  assert.equal(new Set(ids).size, 21);
  assert.deepEqual(
    LECTURE_LETTERS.filter((item) => item.group === "voyelles").map((item) => item.id),
    ["a", "e", "i", "o", "u", "é", "è"],
  );
  assert.deepEqual(
    LECTURE_LETTERS.filter((item) => item.group === "consonnes").map((item) => item.id),
    [..."lmrstpdnfvbcgj"],
  );
  assert.equal(new Set(LECTURE_LETTERS.map((item) => item.slug)).size, 21);
  for (const item of LECTURE_LETTERS) {
    assert.equal(item.upper, item.id.toUpperCase());
    assert.ok(item.confusables.length >= 3, item.id);
    assert.equal(item.confusables.includes(item.id), false, item.id);
  }
});

test("la grille est déterministe : même graine, même grille", () => {
  for (const item of LECTURE_LETTERS) {
    for (const seed of SEEDS) {
      assert.deepEqual(
        generateLetterRecognition(item.id, seed),
        generateLetterRecognition(item.id, seed),
        item.id + " " + seed,
      );
    }
  }
  assert.deepEqual(sheetFor("a", 7), sheetFor("a", 7));
});

test("« Autre grille » (une autre graine) mélange vraiment les lettres", () => {
  for (const item of LECTURE_LETTERS) {
    const grids = new Set(
      SEEDS.map((seed) =>
        generateLetterRecognition(item.id, seed)
          .cells.map((cell) => cell.script + cell.text + cell.target)
          .join("|"),
      ),
    );
    assert.equal(grids.size, SEEDS.length, item.id);
  }
});

test("chaque lettre : modèles dans les 4 écritures, 12 lettres cherchées, 3 par écriture", () => {
  for (const item of LECTURE_LETTERS) {
    for (const seed of SEEDS) {
      const grid = generateLetterRecognition(item.id, seed);
      const label = item.id + " " + seed;
      assert.equal(grid.columns, LETTER_GRID_COLUMNS);
      assert.equal(grid.rows, LETTER_GRID_ROWS);
      assert.equal(grid.cells.length, LETTER_GRID_COLUMNS * LETTER_GRID_ROWS, label);

      assert.deepEqual(
        grid.models.map((cell) => [cell.script, cell.text]),
        [
          ["minuscule", item.id],
          ["majuscule", item.upper],
          ["cursive-minuscule", item.id],
          ["cursive-majuscule", item.upper],
        ],
        label,
      );

      const targets = grid.cells.filter((cell) => cell.target);
      assert.equal(targets.length, grid.targetCount, label);
      assert.equal(targets.length, LETTER_SCRIPTS.length * LETTER_TARGETS_PER_SCRIPT, label);
      for (const script of LETTER_SCRIPTS) {
        const inScript = grid.cells.filter((cell) => cell.script === script);
        assert.equal(inScript.length, grid.cells.length / 4, label + " " + script);
        assert.equal(
          inScript.filter((cell) => cell.target).length,
          LETTER_TARGETS_PER_SCRIPT,
          label + " " + script,
        );
      }
      for (const cell of grid.cells) {
        const wanted = cell.script.endsWith("majuscule") ? item.upper : item.id;
        if (cell.target) {
          assert.equal(cell.text, wanted, label);
        } else {
          // Un piège n'est jamais la lettre cherchée, quelle que soit sa casse.
          assert.notEqual(cell.text.toLowerCase(), item.id, label);
          assert.ok(
            item.confusables.includes(cell.text.toLowerCase()),
            label + " piège inattendu " + cell.text,
          );
        }
        assert.equal(isUpperText(cell.text), cell.script.endsWith("majuscule"), label);
      }
    }
  }
});

test("les lettres cherchées ne se touchent pas et les pièges varient", () => {
  for (const item of LECTURE_LETTERS) {
    for (const seed of SEEDS) {
      const grid = generateLetterRecognition(item.id, seed);
      const label = item.id + " " + seed;
      grid.cells.forEach((cell, index) => {
        if (!cell.target) return;
        const column = index % grid.columns;
        const right = column < grid.columns - 1 ? grid.cells[index + 1] : undefined;
        const below = grid.cells[index + grid.columns];
        assert.equal(right?.target ?? false, false, label + " droite " + index);
        assert.equal(below?.target ?? false, false, label + " dessous " + index);
      });
      const distractors = new Set(
        grid.cells.filter((cell) => !cell.target).map((cell) => cell.text.toLowerCase()),
      );
      assert.ok(distractors.size >= 3, label);
    }
  }
});

test("le l minuscule et le I majuscule ne se croisent jamais avec i et l", () => {
  for (const seed of [...SEEDS, 5, 6, 7, 8, 9, 10]) {
    const forI = generateLetterRecognition("i", seed);
    assert.equal(
      forI.cells.some((cell) => cell.script === "minuscule" && cell.text === "l"),
      false,
    );
    const forL = generateLetterRecognition("l", seed);
    assert.equal(
      forL.cells.some((cell) => cell.script === "majuscule" && cell.text === "I"),
      false,
    );
  }
});

test("la fiche : consigne élève, consigne corrigé, pas de phrase", () => {
  for (const item of LECTURE_LETTERS) {
    const sheet = sheetFor(item.id);
    assert.equal(sheet.mode, "lettre");
    assert.equal(sheet.title, "Reconnaître la lettre " + item.id);
    assert.equal(
      sheet.instruction,
      "Entoure la lettre « " +
        item.id +
        " » à chaque fois que tu la vois, même si elle est écrite différemment.",
    );
    assert.equal(lectureSheetInstruction(sheet, "eleve"), sheet.instruction);
    assert.equal(
      lectureSheetInstruction(sheet, "corrige"),
      "Les lettres « " + item.id + " » sont entourées, dans toutes les écritures.",
    );
    assert.equal(sheet.showSentence, false);
    assert.equal(sheet.sentence, "");
    assert.deepEqual(sheet.grid, []);
    assert.equal(sheet.letters?.letter, item.id);
  }
});

test("même si on demande une phrase, la fiche de lettres n'en a pas", () => {
  const sheet = generateLectureSheet({
    templateId: TEMPLATE,
    soundId: "d",
    letterId: "a",
    seed: 1,
    showSentence: true,
    entitlements: PREMIUM,
  });
  assert.equal(sheet.showSentence, false);
  for (const variant of ["eleve", "corrige"] as const) {
    const raw = pdfText(buildLecturePdf(sheet, variant));
    assert.equal(raw.includes("(La phrase)"), false);
  }
});

test("la lettre vient de letterId, sinon d'un son d'une seule lettre", () => {
  const fromSound = generateLectureSheet({
    templateId: TEMPLATE,
    soundId: "m",
    seed: 1,
    entitlements: PREMIUM,
  });
  assert.equal(fromSound.letters?.letter, "m");
  const both = generateLectureSheet({
    templateId: TEMPLATE,
    soundId: "m",
    letterId: "é",
    seed: 1,
    entitlements: PREMIUM,
  });
  assert.equal(both.letters?.letter, "é");
});

test("une lettre qui n'est pas au programme est refusée avec un message clair", () => {
  for (const unknown of ["ch", "bl", "x", "ou", "", "A", "ê"]) {
    assert.throws(
      () =>
        generateLectureSheet({
          templateId: TEMPLATE,
          soundId: "d",
          letterId: unknown,
          seed: 1,
          entitlements: PREMIUM,
        }),
      /pas encore dans « Reconnaître la lettre »/,
      unknown,
    );
  }
  assert.throws(() => getLectureLetter("z"), FicheError);
  assert.throws(
    () =>
      generateLectureSheet({
        templateId: TEMPLATE,
        soundId: "ch",
        seed: 1,
        entitlements: PREMIUM,
      }),
    FicheError,
  );
});

test("ce modèle ne se personnalise pas", () => {
  assert.throws(
    () =>
      generateLectureSheet({
        templateId: TEMPLATE,
        soundId: "d",
        letterId: "a",
        seed: 1,
        entitlements: PREMIUM,
        custom: { grid: [], sentence: "Ma phrase.", instruction: "Lis." },
      }),
    FicheError,
  );
});

test("les modèles de syllabes ne changent pas", () => {
  const sheet = generateLectureSheet({ templateId: "syllabes-simples", soundId: "d", seed: 1 });
  assert.equal(sheet.letters, undefined);
  assert.equal(sheet.grid.length, 4);
  assert.equal(lecturePdfFileName(sheet, "eleve"), "lecture-son-d-les-syllabes-du-son-d.pdf");
});

test("les lettres cursives sont dessinées avec la police Marelle, sur la même ligne de base", () => {
  const grid = generateLetterRecognition("p", 3);
  const words = cursiveLetterWords(grid);
  assert.ok(words.includes("p") && words.includes("P"));
  assert.equal(
    words.every((word) => grid.cells.concat(grid.models).some((cell) => cell.text === word)),
    true,
  );
  const images = rasterizeLetterImages(grid, FONT);
  for (const set of [images.models, images.cells]) {
    const lower = Object.entries(set).filter(([word]) => !isUpperText(word));
    const upper = Object.entries(set).filter(([word]) => isUpperText(word));
    assert.ok(lower.length > 0 && upper.length > 0);
    for (const group of [lower, upper]) {
      const heights = new Set(group.map(([, png]) => readDataImageSize(png)?.height));
      assert.equal(heights.size, 1, "même hauteur pour tout un groupe");
    }
  }
  assert.ok(Object.keys(images.cells).length >= 4);
  // Sans l'option, chaque lettre est rognée à sa propre taille : a et p n'ont pas la même hauteur.
  const alone = rasterizeCursiveWords(["a", "p"], FONT);
  const aloneHeights = new Set(Object.values(alone).map((png) => readDataImageSize(png)?.height));
  assert.equal(aloneHeights.size, 2);
  const shared = rasterizeCursiveWords(["a", "p"], FONT, { sharedBaseline: true });
  const sharedHeights = new Set(Object.values(shared).map((png) => readDataImageSize(png)?.height));
  assert.equal(sharedHeights.size, 1);
});

test("PDF élève et corrigé valides pour chaque lettre, lettres cursives en images", () => {
  for (const item of LECTURE_LETTERS) {
    const sheet = sheetFor(item.id, 5);
    const images = rasterizeLetterImages(sheet.letters!, FONT);
    const eleve = buildLecturePdf(sheet, "eleve", images);
    const corrige = buildLecturePdf(sheet, "corrige", images);
    assertValidPdf(eleve);
    assertValidPdf(corrige);
    const rawEleve = pdfText(eleve);
    const rawCorrige = pdfText(corrige);
    assert.ok(rawEleve.includes("/Subtype /Image"), item.id + " images cursives");
    assert.equal(rawEleve.match(CIRCLE_OPERATOR)?.length ?? 0, 0, item.id + " élève sans cercle");
    assert.equal(
      rawCorrige.match(CIRCLE_OPERATOR)?.length ?? 0,
      sheet.letters?.targetCount,
      item.id + " corrigé : un cercle par lettre cherchée",
    );
    assert.ok(rawEleve.includes("Fiche \xe9l\xe8ve") || rawEleve.includes("Fiche"), item.id);
    assert.ok(rawCorrige.includes("Corrig"), item.id);
    assert.notEqual(rawEleve, rawCorrige);
  }
});

test("sans images cursives, le PDF reste lisible (italique)", () => {
  const sheet = sheetFor("a");
  for (const variant of ["eleve", "corrige"] as const) {
    const bytes = buildLecturePdf(sheet, variant);
    assertValidPdf(bytes);
    assert.equal(pdfText(bytes).includes("/Subtype /Image"), false);
    assert.ok(pdfText(bytes).includes("Helvetica-Oblique"));
  }
});

test("le PDF du serveur passe par render.ts avec la police cursive", async () => {
  for (const variant of ["eleve", "corrige"] as const) {
    const result = await renderFichePdf(
      {
        tool: "lecture",
        variant,
        input: { templateId: TEMPLATE, soundId: "d", letterId: "é", seed: 9 },
      },
      deps(),
    );
    assert.equal(result.ok, true);
    if (!result.ok) continue;
    assertValidPdf(result.bytes);
    assert.ok(pdfText(result.bytes).includes("/Subtype /Image"));
    assert.equal(
      result.fileName,
      variant === "corrige" ? "lecture-lettre-e-aigu-corrige.pdf" : "lecture-lettre-e-aigu.pdf",
    );
  }
});

test("le serveur refuse une lettre inconnue, un mauvais type et le modèle Premium sans abonnement", async () => {
  const base = { tool: "lecture", variant: "eleve" } as const;
  const bad = await renderFichePdf(
    { ...base, input: { templateId: TEMPLATE, soundId: "d", letterId: "ch", seed: 1 } },
    deps(),
  );
  assert.equal(bad.ok, false);
  const wrongType = await renderFichePdf(
    { ...base, input: { templateId: TEMPLATE, soundId: "d", letterId: 3, seed: 1 } },
    deps(),
  );
  assert.equal(wrongType.ok, false);
  const free = await renderFichePdf(
    { ...base, input: { templateId: TEMPLATE, soundId: "d", letterId: "a", seed: 1 } },
    { ...deps(), entitlements: teacherFicheEntitlements(false) },
  );
  assert.equal(free.ok, false);
  const custom = await renderFichePdf(
    {
      ...base,
      input: {
        templateId: TEMPLATE,
        soundId: "d",
        letterId: "a",
        seed: 1,
        custom: { grid: [], sentence: "x", instruction: "y" },
      },
    },
    deps(),
  );
  assert.equal(custom.ok, false);
});

test("les noms de fichiers des 21 lettres sont tous différents (e, é et è)", () => {
  const names = new Set<string>();
  for (const item of LECTURE_LETTERS) {
    for (const variant of ["eleve", "corrige"] as const) {
      names.add(lecturePdfFileName(sheetFor(item.id), variant));
    }
  }
  assert.equal(names.size, 42);
  assert.ok(names.has("lecture-lettre-e-grave-corrige.pdf"));
  assert.ok(names.has("lecture-lettre-e.pdf"));
});

test("aucun tiret long dans les textes du modèle", () => {
  const texts: string[] = [getLectureTemplate(TEMPLATE).title, getLectureTemplate(TEMPLATE).hint];
  for (const item of LECTURE_LETTERS) {
    const sheet = sheetFor(item.id);
    texts.push(sheet.title, sheet.instruction, lectureSheetInstruction(sheet, "corrige"));
  }
  for (const value of texts) {
    assert.equal(value.includes(EM_DASH), false, value);
    assert.equal(value.includes(EN_DASH), false, value);
  }
});

// L'aperçu et l'atelier ne se rendent pas dans ce lanceur (JSX) : on vérifie leur source.
const PREVIEW = readFileSync("components/teacher/lecture-letters-preview.tsx", "utf8");
const DISPATCH = readFileSync("components/teacher/lecture-preview.tsx", "utf8");
const ATELIER = readFileSync("components/teacher/lecture-atelier.tsx", "utf8");

test("l'aperçu écrit la cursive avec la police Marelle et entoure les lettres au corrigé seulement", () => {
  assert.ok(PREVIEW.includes("CURSIVE_FONT"));
  assert.ok(PREVIEW.includes("isCursiveScript(cell.script)"));
  assert.ok(PREVIEW.includes('variant === "corrige" && cell.target'));
  assert.ok(PREVIEW.includes("data-circled"));
  assert.ok(PREVIEW.includes("LETTER_SCRIPT_LABELS"));
  assert.ok(DISPATCH.includes("if (sheet.letters) return <LectureLettersPreview"));
  assert.equal(PREVIEW.includes("sentence"), false);
  assert.equal(PREVIEW.includes(EM_DASH), false);
  assert.equal(PREVIEW.includes(EN_DASH), false);
});

test("l'atelier montre les lettres et cache la phrase pour ce modèle", () => {
  assert.ok(ATELIER.includes('template.mode === "lettre"'));
  assert.ok(ATELIER.includes("1. La lettre"));
  assert.ok(ATELIER.includes("LECTURE_LETTERS.filter"));
  assert.ok(ATELIER.includes("Autre grille"));
  assert.ok(ATELIER.includes("...(isLetterTemplate ? { letterId } : {})"));
  assert.ok(ATELIER.includes("isLetterTemplate\n        ? null"));
  assert.ok(ATELIER.includes("choisis"));
  assert.equal(ATELIER.includes(EM_DASH), false);
  assert.equal(ATELIER.includes(EN_DASH), false);
});
