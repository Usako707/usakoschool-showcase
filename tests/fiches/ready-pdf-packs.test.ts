import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  assertOutsidePublic,
  createReadyPdfDisk,
  detectPreviewExtension,
  isPdfBytes,
  ReadyPdfFileError,
  type ReadyPdfDisk,
} from "../../lib/packs/ready-pdf-pack-files";
import { parsePackForm } from "../../lib/packs/ready-pdf-pack-form";
import { storePackFiles } from "../../lib/packs/ready-pdf-pack-save";
import {
  formatPackPrice,
  isPackPurchasable,
  isValidPreviewKey,
  movePackOrder,
  packPreviewUrls,
  parsePreviewKeys,
  pdfDisplayName,
  parsePriceInput,
  previewUrl,
  priceInputValue,
  slugify,
  validatePackFields,
} from "../../lib/packs/ready-pdf-packs";

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "../..");

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const WEBP = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
const PDF = new TextEncoder().encode("%PDF-1.7\n%test\n");
const UPLOADED = `apercu-${"a".repeat(32)}.png`;

test("formatPackPrice affiche le prix en euros ou Prix à venir", () => {
  assert.equal(formatPackPrice(null), "Prix à venir");
  assert.match(formatPackPrice(390), /^3,90\s€$/);
});

test("parsePriceInput lit les prix français", () => {
  assert.equal(parsePriceInput("3,90"), 390);
  assert.equal(parsePriceInput("4.9"), 490);
  assert.equal(parsePriceInput(" 7,90 € "), 790);
  assert.equal(parsePriceInput("12"), 1200);
  assert.equal(parsePriceInput(""), null);
  assert.equal(parsePriceInput("abc"), "invalide");
  assert.equal(parsePriceInput("-2"), "invalide");
  assert.equal(parsePriceInput("3,999"), "invalide");
  assert.equal(priceInputValue(350), "3,50");
  assert.equal(priceInputValue(null), "");
});

test("les clés d'aperçu sont filtrées et converties en URL", () => {
  assert.equal(previewUrl("/pdf-prets/noel-ms-gs-2.svg"), "/pdf-prets/noel-ms-gs-2.svg");
  assert.equal(previewUrl(UPLOADED), `/api/pdf-prets/apercu/${UPLOADED}`);
  assert.equal(previewUrl("../.env"), null);
  assert.equal(previewUrl("/pdf-prets/../../.env"), null);
  assert.equal(previewUrl("pack-0123.pdf"), null);
  assert.equal(isValidPreviewKey(`pack-${"a".repeat(32)}.pdf`), false);
  assert.deepEqual(parsePreviewKeys(["/pdf-prets/a.svg", 3, "x", UPLOADED]), [
    "/pdf-prets/a.svg",
    UPLOADED,
  ]);
  assert.deepEqual(parsePreviewKeys(null), []);
  assert.equal(
    packPreviewUrls({
      previewKeys: [
        "/pdf-prets/a.svg",
        "/pdf-prets/b.svg",
        "/pdf-prets/c.svg",
        "/pdf-prets/d.svg",
        "/pdf-prets/e.svg",
      ],
    }).length,
    4,
  );
});

test("validatePackFields contrôle les champs et déduit l'identifiant", () => {
  const ok = validatePackFields({
    slug: "",
    title: "Les nombres jusqu'à 5",
    level: "MS",
    description: "Compter.",
    pagesLabel: "",
    price: "2,90",
  });
  assert.ok(ok.ok);
  if (ok.ok) {
    assert.equal(ok.fields.slug, "les-nombres-jusqu-a-5-ms");
    assert.equal(ok.fields.priceCents, 290);
    assert.equal(ok.fields.pagesLabel, null);
  }
  const bad = validatePackFields({
    slug: "Mauvais Slug",
    title: "T",
    level: "GS",
    description: "D",
    pagesLabel: "",
    price: "",
  });
  assert.equal(bad.ok, false);
  const noTitle = validatePackFields({
    slug: "",
    title: " ",
    level: "GS",
    description: "D",
    pagesLabel: "",
    price: "",
  });
  assert.equal(noTitle.ok, false);
  const badPrice = validatePackFields({
    slug: "",
    title: "T",
    level: "GS",
    description: "D",
    pagesLabel: "",
    price: "gratuit",
  });
  assert.equal(badPrice.ok, false);
  assert.equal(slugify("Noël à l'école"), "noel-a-l-ecole");
});

test("movePackOrder déplace d'un cran et refuse les bords", () => {
  assert.deepEqual(movePackOrder(["1", "2", "3"], "2", "haut"), ["2", "1", "3"]);
  assert.deepEqual(movePackOrder(["1", "2", "3"], "2", "bas"), ["1", "3", "2"]);
  assert.equal(movePackOrder(["1", "2", "3"], "1", "haut"), null);
  assert.equal(movePackOrder(["1", "2", "3"], "3", "bas"), null);
  assert.equal(movePackOrder(["1", "2"], "9", "bas"), null);
});

test("isPackPurchasable demande un pack visible avec un prix et au moins un PDF", () => {
  const one = [{ id: "1", name: "Lettres", fileKey: `pack-${"d".repeat(32)}.pdf` }];
  const three = [...one, { ...one[0], id: "2" }, { ...one[0], id: "3" }];
  assert.equal(isPackPurchasable({ visible: true, priceCents: 390, files: one }), true);
  assert.equal(isPackPurchasable({ visible: true, priceCents: 790, files: three }), true);
  assert.equal(isPackPurchasable({ visible: true, priceCents: 390, files: [] }), false);
  assert.equal(isPackPurchasable({ visible: true, priceCents: null, files: one }), false);
  assert.equal(isPackPurchasable({ visible: false, priceCents: 390, files: one }), false);
});

test("pdfDisplayName prend le nom saisi ou celui du fichier", () => {
  assert.equal(pdfDisplayName("  Les nombres jusqu'à 5 "), "Les nombres jusqu'à 5");
  assert.equal(pdfDisplayName("", "lettres-alphabet-gs.pdf"), "lettres alphabet gs");
  assert.equal(pdfDisplayName("", ""), null);
});

test("détection des formats par les premiers octets", () => {
  assert.equal(detectPreviewExtension(PNG), "png");
  assert.equal(detectPreviewExtension(JPG), "jpg");
  assert.equal(detectPreviewExtension(WEBP), "webp");
  assert.equal(detectPreviewExtension(PDF), null);
  assert.equal(isPdfBytes(PDF), true);
  assert.equal(isPdfBytes(PNG), false);
});

test("le dossier des PDF est refusé dans public", () => {
  assert.throws(
    () => assertOutsidePublic(path.join(process.cwd(), "public", "pdf")),
    ReadyPdfFileError,
  );
  assert.throws(() => assertOutsidePublic(path.join(process.cwd(), "public")), ReadyPdfFileError);
  assert.doesNotThrow(() => assertOutsidePublic(path.join(process.cwd(), "storage", "ready-pdfs")));
});

test("le disque privé écrit, relit et supprime les fichiers", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ready-pdf-"));
  try {
    const disk = createReadyPdfDisk(dir);
    const pdfKey = await disk.savePdf(PDF);
    assert.match(pdfKey, /^pack-[0-9a-f]{32}\.pdf$/);
    const previewKey = await disk.savePreview(PNG);
    assert.match(previewKey, /^apercu-[0-9a-f]{32}\.png$/);
    assert.deepEqual(await disk.read(pdfKey), PDF);
    await assert.rejects(disk.savePdf(PNG), ReadyPdfFileError);
    await assert.rejects(disk.savePreview(PDF), ReadyPdfFileError);
    assert.equal(await disk.read("../../etc/passwd"), null);
    await disk.remove(pdfKey);
    assert.equal(await disk.read(pdfKey), null);
    assert.deepEqual(readdirSync(dir), [previewKey]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

function formData(entries: Record<string, string | string[]>, files: Record<string, File[]> = {}) {
  const form = new FormData();
  for (const [name, value] of Object.entries(entries)) {
    for (const item of Array.isArray(value) ? value : [value]) form.append(name, item);
  }
  for (const [name, list] of Object.entries(files))
    for (const file of list) form.append(name, file);
  return form;
}

const BASE_FIELDS = {
  title: "Pack Noël",
  level: "MS-GS",
  description: "20 fiches.",
  price: "3,50",
  visible: "1",
};

test("parsePackForm lit le formulaire et limite les aperçus à 4", () => {
  const parsed = parsePackForm(
    formData(
      {
        ...BASE_FIELDS,
        keepPreview: ["/pdf-prets/noel-ms-gs.svg", "../evil"],
        pdfNames: ["Les lettres", ""],
      },
      {
        previews: [new File([PNG], "a.png"), new File([], "vide.png")],
        pdfs: [new File([PDF], "lettres.pdf"), new File([PDF], "nombres-5.pdf")],
      },
    ),
  );
  assert.ok(parsed.ok);
  if (parsed.ok) {
    assert.equal(parsed.data.visible, true);
    assert.deepEqual(parsed.data.keptPreviewKeys, ["/pdf-prets/noel-ms-gs.svg"]);
    assert.equal(parsed.data.newPreviews.length, 1);
    assert.deepEqual(
      parsed.data.newPdfs.map((pdf) => pdf.name),
      ["Les lettres", "nombres 5"],
    );
    assert.equal(parsed.data.fields.priceCents, 350);
  }

  const tooMany = parsePackForm(
    formData(
      { ...BASE_FIELDS, keepPreview: ["/pdf-prets/a.svg", "/pdf-prets/b.svg", "/pdf-prets/c.svg"] },
      {
        previews: [new File([PNG], "a.png"), new File([PNG], "b.png")],
      },
    ),
  );
  assert.equal(tooMany.ok, false);

  const keep = parsePackForm(
    formData({
      ...BASE_FIELDS,
      keepFile: ["7", "3", "7", "abc"],
      fileName_7: "Nombres jusqu'à 10",
      fileName_3: "Lettres",
    }),
  );
  assert.ok(keep.ok);
  if (keep.ok) {
    assert.deepEqual(keep.data.keptFiles, [
      { id: "7", name: "Nombres jusqu'à 10" },
      { id: "3", name: "Lettres" },
    ]);
  }

  const unnamed = parsePackForm(formData({ ...BASE_FIELDS, keepFile: ["3"], fileName_3: " " }));
  assert.equal(unnamed.ok, false);

  const elevenPdfs = parsePackForm(
    formData(BASE_FIELDS, {
      pdfs: Array.from({ length: 11 }, (_, i) => new File([PDF], `f${i}.pdf`)),
    }),
  );
  assert.equal(elevenPdfs.ok, false);
});

function memoryDisk(): ReadyPdfDisk & { files: Map<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>();
  let n = 0;
  return {
    files,
    async savePdf(bytes) {
      if (!isPdfBytes(bytes)) throw new ReadyPdfFileError("Le fichier envoyé n'est pas un PDF.");
      const key = `pack-${String(++n).padStart(32, "0")}.pdf`;
      files.set(key, bytes);
      return key;
    },
    async savePreview(bytes) {
      if (!detectPreviewExtension(bytes)) throw new ReadyPdfFileError("Format refusé.");
      const key = `apercu-${String(++n).padStart(32, "0")}.png`;
      files.set(key, bytes);
      return key;
    },
    async read(name) {
      return files.get(name) ?? null;
    },
    async remove(name) {
      files.delete(name);
    },
  };
}

test("storePackFiles ajoute des PDF, garde l'ordre et signale les fichiers retirés", async () => {
  const disk = memoryDisk();
  const oldPreview = `apercu-${"b".repeat(32)}.png`;
  const parsed = parsePackForm(
    formData(
      {
        ...BASE_FIELDS,
        keepPreview: ["/pdf-prets/noel-ms-gs.svg"],
        keepFile: ["2", "1"],
        fileName_1: "Lettres",
        fileName_2: "Nombres jusqu'à 5",
        pdfNames: ["Nombres jusqu'à 10"],
      },
      {
        previews: [new File([PNG], "a.png")],
        pdfs: [new File([PDF], "nombres-10.pdf")],
      },
    ),
  );
  assert.ok(parsed.ok);
  if (!parsed.ok) return;
  const result = await storePackFiles(
    parsed.data,
    {
      files: [
        { id: "1", name: "Lettres", fileKey: `pack-${"1".repeat(32)}.pdf` },
        { id: "2", name: "Nombres 5", fileKey: `pack-${"2".repeat(32)}.pdf` },
        { id: "3", name: "Ancien", fileKey: `pack-${"c".repeat(32)}.pdf` },
      ],
      previewKeys: ["/pdf-prets/noel-ms-gs.svg", oldPreview],
    },
    disk,
  );
  assert.equal(result.previewKeys.length, 2);
  assert.equal(result.previewKeys[0], "/pdf-prets/noel-ms-gs.svg");
  assert.deepEqual(result.keptFiles, [
    { id: "2", name: "Nombres jusqu'à 5" },
    { id: "1", name: "Lettres" },
  ]);
  assert.equal(result.newFiles.length, 1);
  assert.equal(result.newFiles[0].name, "Nombres jusqu'à 10");
  assert.ok(disk.files.has(result.newFiles[0].fileKey));
  assert.deepEqual(result.obsolete, [`pack-${"c".repeat(32)}.pdf`, oldPreview]);
});

test("storePackFiles annule les fichiers écrits si un aperçu est refusé", async () => {
  const disk = memoryDisk();
  const parsed = parsePackForm(
    formData(BASE_FIELDS, {
      previews: [new File([PNG], "a.png"), new File([PDF], "faux.png")],
      pdfs: [new File([PDF], "a.pdf"), new File([PDF], "b.pdf")],
    }),
  );
  assert.ok(parsed.ok);
  if (!parsed.ok) return;
  await assert.rejects(
    storePackFiles(parsed.data, { files: [], previewKeys: [] }, disk),
    ReadyPdfFileError,
  );
  assert.equal(disk.files.size, 0);
});

test("l'import reprend les packs historiques avec leurs aperçus", () => {
  const { PACKS } = require("../../scripts/seed-ready-pdf-packs.cjs") as {
    PACKS: { slug: string; priceCents: number | null; previewKeys: string[]; sortOrder: number }[];
  };
  const prices = Object.fromEntries(PACKS.map((pack) => [pack.slug, pack.priceCents]));
  assert.deepEqual(prices, {
    "calendrier-avent-ms-gs": 490,
    "noel-ms-gs": 350,
    "flocons-bonhomme-ps": 350,
    "flocons-bonhomme-ms": 350,
    "flocons-bonhomme-gs": 350,
    "nouvel-an-chinois-ms": 350,
    "nouvel-an-chinois-gs": 350,
    "lettres-alphabet-gs": 390,
    "nombres-5-ms": 290,
    "nombres-10-ms-gs": 350,
    "lot-lettres-nombres-ms-gs": 790,
    "animaux-ferme-ps": null,
    "animaux-ferme-gs": null,
    "calendrier-2027": 390,
  });
  for (const pack of PACKS) {
    assert.equal(pack.previewKeys.length, 4);
    for (const key of pack.previewKeys) {
      assert.ok(isValidPreviewKey(key), key);
      assert.ok(existsSync(path.join(root, "public", key)), key);
    }
  }
  assert.deepEqual(
    PACKS.map((pack) => pack.sortOrder),
    [...PACKS.map((pack) => pack.sortOrder)].sort((a, b) => a - b),
  );
});

test("catalogue : les cartes de groupes affichent Bientôt disponible si les paiements sont fermés", () => {
  const source = readFileSync(path.join(root, "components/packs/ready-pdf-packs-section.tsx"), "utf8");
  assert.ok(source.includes("checkoutEnabled={checkoutEnabled}"));
  assert.match(
    source,
    /function GroupCard\(\{[\s\S]*checkoutEnabled,[\s\S]*checkoutEnabled: boolean/,
  );
  assert.match(
    source,
    /checkoutEnabled \? \([\s\S]*Choisir le niveau[\s\S]*\) : \([\s\S]*<ReadyPdfBuyButton enabled=\{false\} \/>/,
  );
  assert.equal((source.match(/Choisir le niveau/g) || []).length, 1);
});
