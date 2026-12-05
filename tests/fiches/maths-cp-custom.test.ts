import assert from "node:assert/strict";
import { test } from "node:test";

import {
  atelierFicheEntitlements,
  FicheError,
  teacherFicheEntitlements,
} from "../../lib/fiches/access";
import { customContentFromSheet, type MathsCpCustom } from "../../lib/maths-cp/custom";
import { generateMathsCpSheet } from "../../lib/maths-cp/generate";
import { buildMathsCpPdf } from "../../lib/maths-cp/pdf";
import { mathsCpInstruction, mathsCpSheetInstruction } from "../../lib/maths-cp/templates";

const PREMIUM = atelierFicheEntitlements(true);
const FREE = teacherFicheEntitlements(false);

const DECOMPOSER: MathsCpCustom = {
  content: {
    mode: "decomposer",
    frames: [
      { target: 7, lefts: [1, 2, 3, 4] },
      { target: 7, lefts: [0, 7] },
    ],
  },
  instruction: "Complète chaque calcul pour arriver au nombre du haut.",
};
const POMMES: MathsCpCustom = {
  content: { mode: "pommes", counts: [2, 6, 6, 9] },
  instruction: "Dessine les pommes demandées.",
};
const RELIER: MathsCpCustom = {
  content: {
    mode: "relier",
    pairs: [
      { addLeft: 1, addRight: 1 },
      { addLeft: 2, addRight: 2 },
      { addLeft: 0, addRight: 6 },
      { addLeft: 5, addRight: 5 },
    ],
  },
  instruction: "Relie chaque calcul à son résultat.",
};

const BY_TEMPLATE: Record<string, MathsCpCustom> = {
  "decomposer-nombre": DECOMPOSER,
  "dessine-les-pommes": POMMES,
  "relier-calculs": RELIER,
};

function assertPdf(bytes: ArrayBuffer) {
  const raw = Buffer.from(bytes).toString("latin1");
  assert.ok(bytes.byteLength > 800);
  assert.equal(raw.slice(0, 5), "%PDF-");
  assert.equal(raw.includes("Identity-H"), false);
}

test("sans personnalisation, les trois exercices gardent leur comportement", () => {
  for (const templateId of Object.keys(BY_TEMPLATE)) {
    const sheet = generateMathsCpSheet({ templateId, seed: 4, entitlements: PREMIUM });
    assert.equal(sheet.custom, undefined);
    assert.equal(sheet.instruction, mathsCpInstruction(sheet.mode, "eleve"));
    assert.equal(
      mathsCpSheetInstruction(sheet, "corrige"),
      mathsCpInstruction(sheet.mode, "corrige"),
    );
  }
  const free = generateMathsCpSheet({
    templateId: "decomposer-nombre",
    seed: 1,
    entitlements: FREE,
  });
  assert.equal(free.access, "free");
});

test("la personnalisation est réservée à Premium pour les trois exercices", () => {
  for (const [templateId, custom] of Object.entries(BY_TEMPLATE)) {
    assert.throws(
      () => generateMathsCpSheet({ templateId, seed: 1, entitlements: FREE, custom }),
      FicheError,
    );
  }
});

test("la décomposition reprend les nombres et les additions choisis", () => {
  const sheet = generateMathsCpSheet({
    templateId: "decomposer-nombre",
    seed: 1,
    entitlements: PREMIUM,
    custom: DECOMPOSER,
  });
  assert.equal(sheet.mode, "decomposer");
  if (sheet.mode !== "decomposer") return;
  assert.equal(sheet.access, "premium");
  assert.equal(sheet.custom, true);
  assert.equal(sheet.instruction, DECOMPOSER.instruction);
  assert.deepEqual(
    sheet.frames.map((frame) => [frame.target, frame.prompts.map((prompt) => prompt.left)]),
    [
      [7, [1, 2, 3, 4]],
      [7, [0, 7]],
    ],
  );
  for (const frame of sheet.frames) {
    for (const prompt of frame.prompts) {
      assert.equal(prompt.left + prompt.missing, frame.target);
    }
  }
  assertPdf(buildMathsCpPdf(sheet, "eleve"));
  assertPdf(buildMathsCpPdf(sheet, "corrige"));
});

test("les pommes reprennent les nombres, la première ligne est l'exemple", () => {
  const sheet = generateMathsCpSheet({
    templateId: "dessine-les-pommes",
    seed: 1,
    entitlements: PREMIUM,
    custom: POMMES,
  });
  assert.equal(sheet.mode, "pommes");
  if (sheet.mode !== "pommes") return;
  assert.deepEqual(
    sheet.rows,
    [2, 6, 6, 9].map((count, index) => ({ count, example: index === 0 })),
  );
  assert.equal(sheet.instruction, POMMES.instruction);
  assertPdf(buildMathsCpPdf(sheet, "eleve"));
  assertPdf(buildMathsCpPdf(sheet, "corrige"));
});

test("relier reprend les calculs choisis et chaque calcul garde son résultat", () => {
  for (const seed of [1, 2, 3]) {
    const sheet = generateMathsCpSheet({
      templateId: "relier-calculs",
      seed,
      entitlements: PREMIUM,
      custom: RELIER,
    });
    assert.equal(sheet.mode, "relier");
    if (sheet.mode !== "relier") continue;
    assert.equal(sheet.left.length, 4);
    assert.equal(sheet.right.length, 4);
    const adds = [...sheet.left, ...sheet.right]
      .filter((item) => item.side === "add")
      .map((item) => item.label)
      .sort();
    assert.deepEqual(adds, ["0+6", "1+1", "2+2", "5+5"]);
    const numbers = [...sheet.left, ...sheet.right]
      .filter((item) => item.side === "number")
      .map((item) => item.label)
      .sort((a, b) => Number(a) - Number(b));
    assert.deepEqual(
      numbers,
      ["10", "2", "4", "6"].sort((a, b) => Number(a) - Number(b)),
    );
    assert.equal(sheet.instruction, RELIER.instruction);
    assertPdf(buildMathsCpPdf(sheet, "eleve"));
    assertPdf(buildMathsCpPdf(sheet, "corrige"));
  }
});

test("une consigne seule, sans contenu, garde le contenu automatique", () => {
  const auto = generateMathsCpSheet({
    templateId: "dessine-les-pommes",
    seed: 5,
    entitlements: PREMIUM,
  });
  const sheet = generateMathsCpSheet({
    templateId: "dessine-les-pommes",
    seed: 5,
    entitlements: PREMIUM,
    custom: { instruction: "Compte et dessine." },
  });
  assert.equal(sheet.mode, "pommes");
  assert.equal(auto.mode, "pommes");
  if (sheet.mode !== "pommes" || auto.mode !== "pommes") return;
  assert.deepEqual(sheet.rows, auto.rows);
  assert.equal(sheet.instruction, "Compte et dessine.");
  assert.equal(mathsCpSheetInstruction(sheet, "corrige"), mathsCpInstruction("pommes", "corrige"));
});

test("un point de départ pris sur une fiche automatique se règle à l'identique", () => {
  for (const templateId of Object.keys(BY_TEMPLATE)) {
    const auto = generateMathsCpSheet({ templateId, seed: 7, entitlements: PREMIUM });
    const again = generateMathsCpSheet({
      templateId,
      seed: 7,
      entitlements: PREMIUM,
      custom: { content: customContentFromSheet(auto) },
    });
    if (auto.mode === "decomposer" && again.mode === "decomposer") {
      assert.deepEqual(again.frames, auto.frames);
    }
    if (auto.mode === "pommes" && again.mode === "pommes") {
      assert.deepEqual(again.rows, auto.rows);
    }
    if (auto.mode === "relier" && again.mode === "relier") {
      const sums = (items: typeof auto.left) =>
        items
          .filter((item) => item.side === "add")
          .map((item) => item.label)
          .sort();
      assert.deepEqual(sums([...again.left, ...again.right]), sums([...auto.left, ...auto.right]));
    }
  }
});

test("les saisies invalides sont refusées avec un message clair", () => {
  const bad = (templateId: string, custom: MathsCpCustom) =>
    assert.throws(
      () => generateMathsCpSheet({ templateId, seed: 1, entitlements: PREMIUM, custom }),
      FicheError,
    );
  // Contenu d'un autre exercice
  bad("relier-calculs", POMMES);
  bad("decomposer-nombre", RELIER);
  // Décomposition
  bad("decomposer-nombre", { content: { mode: "decomposer", frames: [] } });
  bad("decomposer-nombre", {
    content: { mode: "decomposer", frames: [1, 2, 3, 4].map(() => ({ target: 5, lefts: [1] })) },
  });
  bad("decomposer-nombre", {
    content: { mode: "decomposer", frames: [{ target: 11, lefts: [1] }] },
  });
  bad("decomposer-nombre", {
    content: { mode: "decomposer", frames: [{ target: 5, lefts: [6] }] },
  });
  bad("decomposer-nombre", {
    content: { mode: "decomposer", frames: [{ target: 5, lefts: [2, 2] }] },
  });
  bad("decomposer-nombre", { content: { mode: "decomposer", frames: [{ target: 5, lefts: [] }] } });
  bad("decomposer-nombre", {
    content: { mode: "decomposer", frames: [{ target: 5, lefts: [1.5] }] },
  });
  // Pommes
  bad("dessine-les-pommes", { content: { mode: "pommes", counts: [3] } });
  bad("dessine-les-pommes", { content: { mode: "pommes", counts: [1, 1, 1, 1, 1, 1, 1] } });
  bad("dessine-les-pommes", { content: { mode: "pommes", counts: [3, 0] } });
  bad("dessine-les-pommes", { content: { mode: "pommes", counts: [3, 11] } });
  // Relier
  bad("relier-calculs", { content: { mode: "relier", pairs: [{ addLeft: 1, addRight: 1 }] } });
  bad("relier-calculs", {
    content: {
      mode: "relier",
      pairs: [
        { addLeft: 1, addRight: 3 },
        { addLeft: 2, addRight: 2 },
      ],
    },
  });
  bad("relier-calculs", {
    content: {
      mode: "relier",
      pairs: [
        { addLeft: 0, addRight: 0 },
        { addLeft: 2, addRight: 2 },
      ],
    },
  });
  bad("relier-calculs", {
    content: {
      mode: "relier",
      pairs: [
        { addLeft: 6, addRight: 6 },
        { addLeft: 2, addRight: 2 },
      ],
    },
  });
  // Consigne
  bad("relier-calculs", { instruction: "a".repeat(141) });
});

test("le choix du nombre reste réservé à la décomposition", () => {
  assert.throws(
    () =>
      generateMathsCpSheet({
        templateId: "dessine-les-pommes",
        seed: 1,
        entitlements: PREMIUM,
        target: 5,
        custom: POMMES,
      }),
    FicheError,
  );
});
