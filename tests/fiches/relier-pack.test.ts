import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildRelierPages,
  planRelierOrder,
  RELIER_PER_PAGE,
  relierPageCount,
  type RelierHeading,
  type RelierItem,
} from "../../lib/packs/relier-page";

const heading: RelierHeading = {
  title: "Les animaux",
  level: "Maternelle",
  subject: "Vocabulaire",
  themeLabel: "Général",
  statusLabel: "Publié",
};

function items(labels: string[]): RelierItem[] {
  return labels.map((label) => ({ id: label, label, image: null }));
}

test("les mots de la colonne sont mélangés", () => {
  const order = planRelierOrder(6, 4);
  assert.equal(order.length, 6);
  assert.notDeepEqual(order, [0, 1, 2, 3, 4, 5]);
  assert.equal(
    order.some((item, index) => item === index),
    false,
  );
  assert.deepEqual(
    [...order].sort((a, b) => a - b),
    [0, 1, 2, 3, 4, 5],
  );
  assert.deepEqual(planRelierOrder(6, 4), order);
});

test("la fiche à relier et son corrigé tiennent dans le PDF du pack", () => {
  const labels = ["chat", "chien", "vache", "coq", "poule", "canard", "cheval", "âne", "mouton"];
  assert.equal(relierPageCount(labels.length), 6);
  assert.equal(relierPageCount(0), 2);
  assert.equal(RELIER_PER_PAGE, 4);

  const pages = buildRelierPages({
    heading,
    items: items(labels),
    seed: 12,
    pageStart: 3,
    totalPages: 8,
  });
  assert.equal(pages.length, 6);
  assert.deepEqual(
    pages.map((page) => page.kind),
    ["eleve", "corrige", "eleve", "corrige", "eleve", "corrige"],
  );

  const student = pages[0].stream;
  const answer = pages[1].stream;
  assert.equal(student.includes("Relier l'image au mot"), true);
  assert.equal(student.includes("Relie chaque image au bon mot."), true);
  assert.equal(student.includes("Les traits relient"), false);
  assert.equal(answer.includes("Corrigé. Relier l'image au mot"), true);
  assert.equal(answer.includes("Les traits relient chaque image"), true);
  assert.equal(/\d+\.\d+ \d+\.\d+ m \d+\.\d+ \d+\.\d+ l/.test(student), false);
  const answerLine = answer.match(/(\d+\.\d+) \d+\.\d+ m (\d+\.\d+) \d+\.\d+ l/);
  assert.ok(answerLine);
  assert.ok(Number(answerLine[2]) > Number(answerLine[1]) + 20);
  assert.equal(student.includes("chat"), true);
  assert.equal(student.includes("Page 3/8"), true);
  assert.equal(answer.includes("Page 4/8"), true);
  assert.equal(pages[2].stream.includes("Page 5/8"), true);
});
