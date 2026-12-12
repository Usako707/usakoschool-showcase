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
import { findDecodableProblems, splitWords } from "../../lib/lecture/decodable";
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
    ["id", "ad", "ud", "od"],
    ["ed", "éd", "èd", "êd"],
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
    ["id", "ad", "ud", "od"],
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
      // Les groupes de consonnes et les sons complexes ont des phrases plus courtes.
      const [min, max] =
        sound.group === "groupes" ? [8, 12] : sound.group === "complexes" ? [8, 14] : [12, 20];
      assert.ok(count >= min && count <= max, `${sound.id}: ${count} mots (${sentence})`);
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

const CLUSTER_IDS = ["bl", "cl", "fl", "gl", "pl", "br", "cr", "dr", "fr", "gr", "pr", "tr", "vr"];

function marked(sentence: string, soundId: string): string {
  return markSound(sentence, soundId)
    .map((chunk) => (chunk.hit ? `[${chunk.text}]` : chunk.text))
    .join("");
}

test("les 13 groupes de consonnes sont dans le programme, après les consonnes", () => {
  const groups = LECTURE_SOUNDS.filter((sound) => sound.group === "groupes").map(
    (sound) => sound.id,
  );
  assert.deepEqual(groups, CLUSTER_IDS);
  // L'ordre du programme : les consonnes, puis les groupes, puis les sons complexes.
  const order = ["consonnes", "groupes", "complexes"];
  const positions = LECTURE_SOUNDS.map((sound) => order.indexOf(sound.group));
  assert.ok(positions.every((position) => position >= 0));
  assert.deepEqual(
    positions,
    [...positions].sort((a, b) => a - b),
  );
});

test("chaque groupe de consonnes a deux grilles 4 x 4 sans case vide et 3 phrases", () => {
  for (const id of CLUSTER_IDS) {
    const sound = LECTURE_SOUNDS.find((item) => item.id === id);
    assert.ok(sound, id);
    for (const templateId of ["syllabes-simples", "syllabes-complexes"]) {
      const sheet = generateLectureSheet({
        templateId,
        soundId: id,
        seed: 1,
        entitlements: atelierFicheEntitlements(true),
      });
      assert.equal(sheet.grid.length, 4, id);
      for (const row of sheet.grid) {
        assert.equal(row.length, 4, id);
        for (const cell of row) assert.ok(cell.trim().length > 0, `${id}: case vide`);
      }
      assert.equal(sheet.soundLabel, id);
    }
    assert.equal(sound.sentences.length, 3, id);
  }
});

test("le corrigé souligne un groupe de consonnes en entier", () => {
  assert.equal(marked("Le chat dort sur la table.", "bl"), "Le chat dort sur la ta[bl]e.");
  assert.equal(
    marked("Le zèbre court près du grand arbre.", "br"),
    "Le zè[br]e court près du grand ar[br]e.",
  );
  assert.equal(marked("BLANC et Blanc", "bl"), "[BL]ANC et [Bl]anc");
  assert.equal(marked("Le train traverse la forêt.", "tr"), "Le [tr]ain [tr]averse la forêt.");
  assert.equal(marked("La chèvre lit un livre.", "vr"), "La chè[vr]e lit un li[vr]e.");
});

test("le corrigé garde le comportement des lettres seules et de ch", () => {
  assert.equal(marked("Le chien cherche.", "c"), "Le chien cherche.");
  assert.equal(marked("Le chien cherche.", "ch"), "Le [ch]ien [ch]er[ch]e.");
  assert.equal(marked("Lila lit le mot lolo.", "l"), "[L]i[l]a [l]it [l]e mot [l]o[l]o.");
  assert.equal(marked("bla clé flu", "b"), "[b]la clé flu");
});

test("le mécanisme de soulignement marche pour un graphème de 2 ou 3 lettres", () => {
  // Un son futur comme « ou » n'a pas de règle propre : il est souligné en entier.
  assert.equal(marked("Le loup court sous la lune.", "ou"), "Le l[ou]p c[ou]rt s[ou]s la lune.");
  assert.equal(marked("Il a du pain et du bain.", "ain"), "Il a du p[ain] et du b[ain].");
});

test("les groupes de consonnes se lisent avec les sons simples déjà vus", () => {
  for (const sound of LECTURE_SOUNDS.filter((item) => item.group === "groupes")) {
    const texts = [...sound.simpleGrid.flat(), ...sound.complexGrid.flat(), ...sound.sentences];
    for (const text of texts) {
      assert.deepEqual(
        findDecodableProblems(text),
        [],
        `${sound.id}: son complexe dans « ${text} »`,
      );
    }
  }
});

test("le controle des sons complexes repere les graphies interdites", () => {
  for (const bad of [
    "loup",
    "fleur",
    "roi",
    "lui",
    "blanc",
    "lampe",
    "dent",
    "temps",
    "pont",
    "pompe",
    "lapin",
    "simple",
    "lundi",
    "parfum",
    "chaud",
    "gâteau",
    "lait",
    "neige",
    "nez",
    "montagne",
    "fille",
    "loin",
    "photo",
    "quatre",
    "taxi",
    "zèbre",
    "kiwi",
    "la mer",
    "pommier",
  ]) {
    assert.ok(findDecodableProblems(bad).length > 0, `devrait etre refuse : ${bad}`);
  }
  for (const good of [
    "une",
    "plume",
    "crème",
    "frère",
    "table",
    "Pablo",
    "stylo",
    "école",
    "chèvre",
    "pomme",
    "année",
  ]) {
    assert.deepEqual(findDecodableProblems(good), [], `devrait etre accepte : ${good}`);
  }
});

const CLUSTER_SOUNDS = LECTURE_SOUNDS.filter((item) => item.group === "groupes");

test("chaque groupe de consonnes a de vrais mots en ligne 4 (grille Premium)", () => {
  assert.equal(CLUSTER_SOUNDS.length, 13);
  for (const sound of CLUSTER_SOUNDS) {
    const words = sound.complexGrid[3] ?? [];
    assert.equal(new Set(words).size, 4, `${sound.id}: mots en double en ligne 4`);
    for (const word of words) {
      assert.ok(
        word.toLocaleLowerCase("fr-FR").includes(sound.id),
        `${sound.id}: « ${word} » ne contient pas le groupe`,
      );
      // Un vrai mot, pas seulement le groupe suivi d'une voyelle (comme « fla » ou « pré »).
      assert.ok(
        word.length >= sound.id.length + 2,
        `${sound.id}: « ${word} » est trop court pour etre un mot`,
      );
    }
  }
});

test("chaque phrase d'un groupe de consonnes contient un mot avec le groupe", () => {
  for (const sound of CLUSTER_SOUNDS) {
    assert.equal(new Set(sound.sentences).size, sound.sentences.length);
    for (const sentence of sound.sentences) {
      const hit = splitWords(sentence).some((word) =>
        word.toLocaleLowerCase("fr-FR").includes(sound.id),
      );
      assert.ok(hit, `${sound.id}: aucun mot avec le groupe dans « ${sentence} »`);
    }
  }
});

test("les grilles des groupes de consonnes n'ont ni « y » en ligne 2 ni tiret long", () => {
  for (const sound of CLUSTER_SOUNDS) {
    for (const grid of [sound.simpleGrid, sound.complexGrid]) {
      assert.ok(
        grid[1]?.includes(`${sound.id}ê`) && !grid[1]?.some((cell) => cell.endsWith("y")),
        `${sound.id}: la ligne 2 doit finir par ${sound.id}ê, sans ${sound.id}y`,
      );
    }
    const all = [...sound.simpleGrid.flat(), ...sound.complexGrid.flat(), ...sound.sentences];
    assert.ok(
      all.every((text) => !/[\u2013\u2014]/.test(text)),
      `${sound.id}: tiret long`,
    );
  }
});

const CONSONANT_SOUNDS = LECTURE_SOUNDS.filter((item) => item.group === "consonnes");

test("les 15 grilles de consonnes simples n'ont plus de syllabe en « y » ni de doublon", () => {
  assert.equal(CONSONANT_SOUNDS.length, 15);
  for (const sound of CONSONANT_SOUNDS) {
    for (const grid of [sound.simpleGrid, sound.complexGrid]) {
      const cells = grid.flat();
      assert.ok(
        cells.every((cell) => !cell.endsWith("y")),
        sound.id + ": une syllabe en y reste dans la grille",
      );
      assert.ok(
        cells.every((cell) => cell !== "sta"),
        sound.id + ": « sta » reste dans la grille",
      );
    }
    // Les 16 syllabes de la grille simple sont toutes différentes.
    assert.equal(new Set(sound.simpleGrid.flat()).size, 16, sound.id + ": syllabe en double");
    // La ligne « ê » reste la première : lê, mê, rê...
    assert.ok(
      sound.simpleGrid[0]?.includes(sound.id + "ê"),
      sound.id + ": " + sound.id + "ê manque",
    );
  }
});

test("la grille du son s n'a plus de « sta » : sur, sar, sor, sir", () => {
  const s = LECTURE_SOUNDS.find((item) => item.id === "s");
  assert.deepEqual(s?.complexGrid[3], ["sur", "sar", "sor", "sir"]);
  assert.deepEqual(s?.complexGrid[2], ["is", "as", "us", "os"]);
});
