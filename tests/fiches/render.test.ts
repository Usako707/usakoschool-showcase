import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  atelierFicheEntitlements,
  FicheError,
  teacherFicheEntitlements,
} from "../../lib/fiches/access";
import { generateMathSheet } from "../../lib/gommettes/generate";
import { generateLectureSheet } from "../../lib/lecture/generate";
import { generateMathsCpSheet } from "../../lib/maths-cp/generate";
import { generateProgressSheet } from "../../lib/progres/generate";
import { generateVocabSheet } from "../../lib/vocabulaire/generate";
import { renderFichePdf, type RenderDeps } from "../../lib/fiches/render";
import {
  FICHE_RENDER_PER_MINUTE,
  resetFicheRenderLimit,
  takeFicheRenderSlot,
} from "../../lib/http/render-limit";
import { accessFromRows } from "../../lib/teacher-images/format";
import { VOCAB_THEMES } from "../../lib/vocabulaire/themes";

const chat = VOCAB_THEMES[0].words[0];
const chien = VOCAB_THEMES[0].words[2];
const OWN_IMAGE = `perso-${"a".repeat(32)}`;
const FOREIGN_IMAGE = `perso-${"b".repeat(32)}`;

function deps(premium: boolean): RenderDeps {
  return {
    entitlements: teacherFicheEntitlements(premium),
    imageAccess: async () =>
      accessFromRows(7n, [
        { id: OWN_IMAGE, ownerUserId: 7n },
        { id: FOREIGN_IMAGE, ownerUserId: 8n },
      ]),
    loadImages: async () => ({}),
    cursiveFont: async () => new Uint8Array(readFileSync("public/fonts/Marelle-Regular.ttf")),
  };
}

function assertPdf(result: Awaited<ReturnType<typeof renderFichePdf>>) {
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(Buffer.from(result.bytes).subarray(0, 5).toString("latin1"), "%PDF-");
  assert.match(result.fileName, /\.pdf$/);
}

function assertRefused(result: Awaited<ReturnType<typeof renderFichePdf>>) {
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.status, 400);
}

const LECTURE_GRID = [
  ["ba", "be", "bi", "bo"],
  ["bu", "ab", "eb", "ib"],
  ["ob", "ub", "bla", "bra"],
  ["bri", "bro", "bru", "blé"],
];

const GOMMETTES_CUSTOM = {
  kind: "counts",
  items: [
    { count: 1, imageId: chat.id },
    { count: 4, imageId: null },
  ],
};

// Un cas gratuit accepté et un cas Premium refusé pour chaque outil.
const CASES: Array<{
  tool: string;
  free: Record<string, unknown>;
  premium: Record<string, unknown>;
  custom: Record<string, unknown>;
}> = [
  {
    tool: "lecture",
    free: { templateId: "syllabes-simples", soundId: "d", seed: 1 },
    premium: { templateId: "syllabes-complexes", soundId: "d", seed: 1 },
    custom: {
      templateId: "syllabes-simples",
      soundId: "d",
      seed: 1,
      custom: { grid: LECTURE_GRID, sentence: "Ma phrase.", instruction: "Lis." },
    },
  },
  {
    tool: "maths_cp",
    free: { templateId: "decomposer-nombre", seed: 1 },
    premium: { templateId: "relier-calculs", seed: 1 },
    custom: {
      templateId: "decomposer-nombre",
      seed: 1,
      custom: {
        content: { mode: "decomposer", frames: [{ target: 7, lefts: [1, 2] }] },
        instruction: "Complète.",
      },
    },
  },
  {
    tool: "progres",
    free: { templateId: "classe-cases", skills: ["Lire"], studentCount: 5, periodCount: 2 },
    premium: { templateId: "eleve-etoiles", skills: ["Lire"], studentCount: 5, periodCount: 2 },
    custom: { templateId: "classe-cases", skills: ["Lire"], studentCount: 5, periodCount: 2 },
  },
  {
    tool: "vocabulaire",
    free: { templateId: "relier-image-mot", themeId: "animaux", script: "script", seed: 1 },
    premium: { templateId: "ecrire-le-mot", themeId: "animaux", script: "script", seed: 1 },
    custom: {
      templateId: "relier-image-mot",
      themeId: "animaux",
      script: "script",
      seed: 1,
      words: [
        { id: chat.id, label: "minou" },
        { id: chien.id, label: "chien" },
      ],
    },
  },
  {
    tool: "gommettes",
    free: { templateId: "compter-gommettes", levelId: "MS", seed: 1 },
    premium: { templateId: "coller-gommettes", levelId: "MS", seed: 1 },
    custom: { templateId: "compter-gommettes", levelId: "MS", seed: 1, custom: GOMMETTES_CUSTOM },
  },
];

for (const item of CASES) {
  test(`${item.tool} : le modèle gratuit est servi sans Premium`, async () => {
    assertPdf(
      await renderFichePdf({ tool: item.tool, variant: "eleve", input: item.free }, deps(false)),
    );
    assertPdf(
      await renderFichePdf({ tool: item.tool, variant: "corrige", input: item.free }, deps(false)),
    );
  });

  test(`${item.tool} : un modèle Premium est refusé sans Premium et servi avec`, async () => {
    assertRefused(
      await renderFichePdf({ tool: item.tool, variant: "eleve", input: item.premium }, deps(false)),
    );
    assertPdf(
      await renderFichePdf({ tool: item.tool, variant: "eleve", input: item.premium }, deps(true)),
    );
  });

  test(`${item.tool} : le mode personnalisé est refusé sans Premium et servi avec`, async () => {
    if (item.tool === "progres") {
      // Pas de mode personnalisé séparé : le texte est libre dans le modèle gratuit.
      assertPdf(
        await renderFichePdf(
          { tool: item.tool, variant: "eleve", input: item.custom },
          deps(false),
        ),
      );
      return;
    }
    assertRefused(
      await renderFichePdf({ tool: item.tool, variant: "eleve", input: item.custom }, deps(false)),
    );
    assertPdf(
      await renderFichePdf({ tool: item.tool, variant: "eleve", input: item.custom }, deps(true)),
    );
  });

  test(`${item.tool} : un droit Premium annoncé par le navigateur est ignoré`, async () => {
    const forged = {
      ...item.premium,
      entitlements: { premium: true },
      premium: true,
    };
    assertRefused(
      await renderFichePdf({ tool: item.tool, variant: "eleve", input: forged }, deps(false)),
    );
    assertRefused(
      await renderFichePdf(
        {
          tool: item.tool,
          variant: "eleve",
          entitlements: { premium: true },
          premium: true,
          input: item.premium,
        },
        deps(false),
      ),
    );
  });
}

test("l'écriture cursive du vocabulaire est dessinée par le serveur", async () => {
  const result = await renderFichePdf(
    {
      tool: "vocabulaire",
      variant: "eleve",
      input: { templateId: "relier-image-mot", themeId: "animaux", script: "cursive", seed: 1 },
    },
    deps(false),
  );
  assertPdf(result);
});

test("vocabulaire : l'image d'une autre personne est refusée, la sienne acceptée", async () => {
  const words = (id: string) => [
    { id, label: "nuage" },
    { id: chat.id, label: "minou" },
  ];
  const input = (id: string) => ({
    templateId: "relier-image-mot",
    themeId: "animaux",
    script: "script",
    seed: 1,
    words: words(id),
  });
  assertRefused(
    await renderFichePdf(
      { tool: "vocabulaire", variant: "eleve", input: input(FOREIGN_IMAGE) },
      deps(true),
    ),
  );
  assertPdf(
    await renderFichePdf(
      { tool: "vocabulaire", variant: "eleve", input: input(OWN_IMAGE) },
      deps(true),
    ),
  );
});

test("une demande mal formée est refusée proprement, jamais en erreur serveur", async () => {
  const bad: unknown[] = [
    null,
    "texte",
    [],
    {},
    { tool: "inconnu", variant: "eleve", input: {} },
    { tool: "lecture", variant: "autre", input: {} },
    { tool: "lecture", variant: "eleve", input: null },
    { tool: "lecture", variant: "eleve", input: { templateId: 3, soundId: "d", seed: 1 } },
    {
      tool: "lecture",
      variant: "eleve",
      input: { templateId: "syllabes-simples", soundId: "d", seed: -1 },
    },
    {
      tool: "lecture",
      variant: "eleve",
      input: { templateId: "syllabes-simples", soundId: "d", seed: 1.5 },
    },
    {
      tool: "lecture",
      variant: "eleve",
      input: { templateId: "syllabes-simples", soundId: "d", seed: 1, custom: [] },
    },
    { tool: "progres", variant: "eleve", input: { templateId: "classe-cases", skills: "Lire" } },
    { tool: "progres", variant: "eleve", input: { templateId: "classe-cases", skills: [1, 2] } },
    {
      tool: "progres",
      variant: "eleve",
      input: { templateId: "classe-cases", skills: ["x".repeat(500)] },
    },
    {
      tool: "gommettes",
      variant: "eleve",
      input: { templateId: "compter-gommettes", levelId: "ZZ", seed: 1 },
    },
    {
      tool: "gommettes",
      variant: "eleve",
      input: { templateId: "compter-gommettes", levelId: "MS", seed: 1, custom: "x" },
    },
    {
      tool: "vocabulaire",
      variant: "eleve",
      input: { templateId: "relier-image-mot", themeId: "animaux", script: "gothique", seed: 1 },
    },
    {
      tool: "vocabulaire",
      variant: "eleve",
      input: {
        templateId: "relier-image-mot",
        themeId: "animaux",
        script: "script",
        seed: 1,
        words: [null, 3],
      },
    },
    {
      tool: "maths_cp",
      variant: "eleve",
      input: { templateId: "decomposer-nombre", seed: 1, target: "abc" },
    },
  ];
  for (const raw of bad) {
    const result = await renderFichePdf(raw, deps(true));
    assert.equal(result.ok, false, JSON.stringify(raw));
    if (!result.ok) assert.equal(result.status, 400);
  }
});

test("la route exige une connexion, plafonne le corps et ne fait jamais confiance au navigateur", () => {
  const route = readFileSync("app/api/teacher/fiches/pdf/route.ts", "utf8");
  assert.ok(route.indexOf("await requireAtelierUser") < route.indexOf("await readJsonWithLimit"));
  assert.ok(route.includes("RENDER_MAX_BODY_BYTES"));
  assert.ok(route.includes("renderFichePdfForUser(auth.userId"));
  const server = readFileSync("lib/fiches/render-server.ts", "utf8");
  assert.ok(server.includes("userHasEffectivePremium(userId)"));
  assert.equal(server.includes("atelierFicheEntitlements"), false);
});

test("le nombre de PDF par minute est plafonné par personne", () => {
  resetFicheRenderLimit();
  const now = 1_000_000;
  for (let index = 0; index < FICHE_RENDER_PER_MINUTE; index += 1) {
    assert.equal(takeFicheRenderSlot("7", now), true);
  }
  assert.equal(takeFicheRenderSlot("7", now), false);
  assert.equal(takeFicheRenderSlot("8", now), true);
  assert.equal(takeFicheRenderSlot("7", now + 61_000), true);
  resetFicheRenderLimit();
});

test("sans droits explicites, chaque générateur refuse un contenu Premium et garde le gratuit", () => {
  const cases: { name: string; free: () => unknown; premium: () => unknown }[] = [
    {
      name: "lecture",
      free: () => generateLectureSheet({ templateId: "syllabes-simples", soundId: "d", seed: 1 }),
      premium: () =>
        generateLectureSheet({ templateId: "syllabes-complexes", soundId: "d", seed: 1 }),
    },
    {
      name: "maths_cp",
      free: () => generateMathsCpSheet({ templateId: "decomposer-nombre", seed: 1 }),
      premium: () => generateMathsCpSheet({ templateId: "relier-calculs", seed: 1 }),
    },
    {
      name: "progres",
      free: () =>
        generateProgressSheet({
          templateId: "classe-cases",
          skills: ["Lire"],
          studentCount: 5,
          periodCount: 2,
        }),
      premium: () =>
        generateProgressSheet({
          templateId: "eleve-etoiles",
          skills: ["Lire"],
          studentCount: 5,
          periodCount: 2,
        }),
    },
    {
      name: "vocabulaire",
      free: () =>
        generateVocabSheet({
          templateId: "relier-image-mot",
          themeId: "animaux",
          script: "script",
          seed: 1,
        }),
      premium: () =>
        generateVocabSheet({
          templateId: "ecrire-le-mot",
          themeId: "animaux",
          script: "script",
          seed: 1,
        }),
    },
    {
      name: "gommettes",
      free: () => generateMathSheet({ templateId: "compter-gommettes", levelId: "MS", seed: 1 }),
      premium: () => generateMathSheet({ templateId: "coller-gommettes", levelId: "MS", seed: 1 }),
    },
  ];
  for (const item of cases) {
    assert.doesNotThrow(item.free, `${item.name} gratuit`);
    assert.throws(item.premium, FicheError, `${item.name} Premium sans droits`);
  }
  // Le paramètre est obligatoire : aucun appel ne peut ouvrir Premium par oubli.
  assert.equal(atelierFicheEntitlements.length, 1);
  assert.equal(atelierFicheEntitlements(false).premium, false);
  assert.equal(atelierFicheEntitlements(true).premium, true);
});

test("les générateurs de PDF ne sont plus chargés par le navigateur", () => {
  const ateliers = [
    "lecture-atelier",
    "maths-cp-atelier",
    "vocabulaire-atelier",
    "gommettes-atelier",
    "progres-atelier",
  ];
  for (const name of ateliers) {
    const source = readFileSync(`components/teacher/${name}.tsx`, "utf8");
    assert.equal(
      /lib\/(lecture|maths-cp|vocabulaire|gommettes|progres)\/pdf/.test(source),
      false,
      name,
    );
    assert.ok(source.includes("fetchServerPdf"), name);
  }
});
