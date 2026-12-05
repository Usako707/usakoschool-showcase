import assert from "node:assert/strict";
import { test } from "node:test";

import { PDFDocument } from "pdf-lib";

const A4_PORTRAIT: [number, number] = [595.28, 841.89];
const A4_LANDSCAPE: [number, number] = [841.89, 595.28];

import {
  addMonPdfItem,
  clearMonPdfItems,
  countPdfPages,
  createMonPdfItem,
  evaluateMonPdfAdd,
  MAX_MON_PDF_FICHES,
  MAX_MON_PDF_PAGES,
  mergeMonPdf,
  monPdfFichesLimitMessage,
  monPdfPagesLimitMessage,
  monPdfVariantLabel,
  MON_PDF_FILE_NAME,
  moveMonPdfItem,
  removeMonPdfItem,
  totalMonPdfPages,
  type MonPdfDraft,
  type MonPdfItem,
} from "../../lib/fiches/mon-pdf";

async function makePdf(size: [number, number] = A4_PORTRAIT, pages = 1): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let index = 0; index < pages; index += 1) {
    doc.addPage(size);
  }
  return doc.save();
}

async function draft(
  overrides: Partial<MonPdfDraft> & { pages?: number; size?: [number, number] } = {},
): Promise<MonPdfDraft> {
  const pages = overrides.pages ?? overrides.pageCount ?? 1;
  const bytes = overrides.bytes ?? (await makePdf(overrides.size ?? A4_PORTRAIT, pages));
  return {
    id: overrides.id,
    atelier: overrides.atelier ?? "lecture",
    title: overrides.title ?? "Syllabes simples",
    variant: overrides.variant ?? "eleve",
    pageCount: overrides.pageCount ?? pages,
    bytes,
  };
}

function ids(items: readonly MonPdfItem[]): string[] {
  return items.map((item) => item.id);
}

test("ajouter, réordonner, retirer et vider une liste de fiches", async () => {
  const first = addMonPdfItem([], await draft({ id: "a", title: "Lecture", variant: "eleve" }));
  assert.equal(first.ok, true);
  if (!first.ok) return;
  assert.equal(first.message, "La fiche a été ajoutée à Mon PDF.");
  assert.equal(first.added.atelierLabel, "Lecture CP");
  assert.equal(monPdfVariantLabel(first.added.variant), "Élève");

  const second = addMonPdfItem(
    first.items,
    await draft({ id: "b", title: "Corrigé lecture", variant: "corrige", atelier: "lecture" }),
  );
  assert.equal(second.ok, true);
  if (!second.ok) return;
  assert.equal(second.message, "Le corrigé a été ajouté à Mon PDF.");

  const third = addMonPdfItem(
    second.items,
    await draft({ id: "c", title: "Le chat", atelier: "coloriage" }),
  );
  assert.equal(third.ok, true);
  if (!third.ok) return;
  assert.deepEqual(ids(third.items), ["a", "b", "c"]);

  const movedUp = moveMonPdfItem(third.items, "c", "up");
  assert.deepEqual(ids(movedUp), ["a", "c", "b"]);
  const movedDown = moveMonPdfItem(movedUp, "a", "down");
  assert.deepEqual(ids(movedDown), ["c", "a", "b"]);
  assert.deepEqual(ids(moveMonPdfItem(movedDown, "c", "up")), ["c", "a", "b"]);
  assert.deepEqual(ids(moveMonPdfItem(movedDown, "b", "down")), ["c", "a", "b"]);

  const removed = removeMonPdfItem(movedDown, "a");
  assert.deepEqual(ids(removed), ["c", "b"]);
  assert.deepEqual(clearMonPdfItems(), []);
});

test("la limite de 12 fiches bloque un ajout de trop", async () => {
  let items: MonPdfItem[] = [];
  for (let index = 0; index < MAX_MON_PDF_FICHES; index += 1) {
    const result = addMonPdfItem(
      items,
      await draft({ id: `fiche-${index}`, title: `Fiche ${index + 1}` }),
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    items = result.items;
  }
  assert.equal(items.length, MAX_MON_PDF_FICHES);
  const blocked = addMonPdfItem(items, await draft({ id: "trop", title: "De trop" }));
  assert.equal(blocked.ok, false);
  if (blocked.ok) return;
  assert.equal(blocked.reason, "fiches");
  assert.equal(blocked.message, monPdfFichesLimitMessage());
  assert.equal(blocked.items.length, MAX_MON_PDF_FICHES);
  const check = evaluateMonPdfAdd(items, 1);
  assert.equal(check.ok, false);
  if (check.ok) return;
  assert.equal(check.reason, "fiches");
});

test("la limite de 30 pages bloque avant le nombre de fiches", async () => {
  const start = addMonPdfItem(
    [],
    await draft({ id: "gros", title: "Grand lot", pages: 29, pageCount: 29 }),
  );
  assert.equal(start.ok, true);
  if (!start.ok) return;
  const oneMore = addMonPdfItem(
    start.items,
    await draft({ id: "page", title: "Une page", pages: 1, pageCount: 1 }),
  );
  assert.equal(oneMore.ok, true);
  if (!oneMore.ok) return;
  assert.equal(totalMonPdfPages(oneMore.items), 30);

  const blocked = addMonPdfItem(
    oneMore.items,
    await draft({ id: "encore", title: "Encore une", pages: 1, pageCount: 1 }),
  );
  assert.equal(blocked.ok, false);
  if (blocked.ok) return;
  assert.equal(blocked.reason, "pages");
  assert.equal(blocked.message, monPdfPagesLimitMessage());

  const tooBig = addMonPdfItem(
    [],
    await draft({ id: "énorme", title: "Trop de pages", pages: 31, pageCount: 31 }),
  );
  assert.equal(tooBig.ok, false);
  if (tooBig.ok) return;
  assert.equal(tooBig.reason, "pages");
  assert.equal(evaluateMonPdfAdd([], 0).ok, false);
});

test("la fusion conserve l'ordre et l'orientation de chaque page", async () => {
  const portraitBytes = await makePdf(A4_PORTRAIT, 1);
  const landscapeBytes = await makePdf(A4_LANDSCAPE, 2);
  const portrait = createMonPdfItem({
    id: "portrait",
    atelier: "maths-cp",
    title: "Décomposition",
    variant: "eleve",
    pageCount: 1,
    bytes: portraitBytes,
  });
  const landscape = createMonPdfItem({
    id: "paysage",
    atelier: "vocabulaire",
    title: "Étiquettes",
    variant: "corrige",
    pageCount: 2,
    bytes: landscapeBytes,
  });

  assert.equal(await countPdfPages(portraitBytes), 1);
  assert.equal(await countPdfPages(landscapeBytes), 2);
  assert.equal(MON_PDF_FILE_NAME, "mon-pdf-usako-school.pdf");

  const merged = await mergeMonPdf([portrait, landscape]);
  const raw = Buffer.from(merged).toString("latin1");
  assert.equal(raw.slice(0, 5), "%PDF-");
  assert.equal(raw.includes("\u2014"), false);
  assert.equal(raw.includes("\u2013"), false);

  const doc = await PDFDocument.load(merged);
  assert.equal(doc.getPageCount(), 3);
  const first = doc.getPage(0).getSize();
  const second = doc.getPage(1).getSize();
  const third = doc.getPage(2).getSize();
  assert.ok(Math.abs(first.width - A4_PORTRAIT[0]) < 1);
  assert.ok(Math.abs(first.height - A4_PORTRAIT[1]) < 1);
  assert.ok(Math.abs(second.width - A4_LANDSCAPE[0]) < 1);
  assert.ok(Math.abs(second.height - A4_LANDSCAPE[1]) < 1);
  assert.ok(Math.abs(third.width - A4_LANDSCAPE[0]) < 1);
  assert.ok(Math.abs(third.height - A4_LANDSCAPE[1]) < 1);
  assert.equal(first.width < first.height, true);
  assert.equal(second.width > second.height, true);
});

test("fusionner une liste vide échoue clairement", async () => {
  await assert.rejects(() => mergeMonPdf([]), /Ajoute au moins une fiche/);
});

test("les messages n'utilisent pas le tiret long", () => {
  const texts = [
    monPdfFichesLimitMessage(),
    monPdfPagesLimitMessage(),
    monPdfVariantLabel("eleve"),
    monPdfVariantLabel("corrige"),
    MON_PDF_FILE_NAME,
  ];
  for (const text of texts) {
    assert.equal(text.includes("\u2014"), false);
    assert.equal(text.includes("\u2013"), false);
  }
});
