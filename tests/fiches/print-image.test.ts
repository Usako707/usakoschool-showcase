import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import sharp from "sharp";

import { generateVocabSheet } from "@/lib/vocabulaire/generate";
import { buildVocabPdf } from "@/lib/vocabulaire/pdf";
import {
  LEXICON_IMAGE_MAX_EDGE,
  PRINT_IMAGE_MAX_EDGE,
  limitLexiconImage,
  preparePrintImage,
} from "@/lib/images/print-image";

test("preparePrintImage reduit une image catalogue opaque", async () => {
  const filePath = path.join(process.cwd(), "public/assets/packs/animaux/vache.png");
  const original = statSync(filePath).size;
  const prepared = await preparePrintImage(filePath);

  assert.equal(prepared.mimeType, "image/jpeg");
  assert.ok(prepared.width <= PRINT_IMAGE_MAX_EDGE);
  assert.ok(prepared.height <= PRINT_IMAGE_MAX_EDGE);
  assert.ok(Math.max(prepared.width, prepared.height) === PRINT_IMAGE_MAX_EDGE);
  assert.equal(prepared.pdfFilter, "DCTDecode");
  assert.equal(prepared.smask, undefined);
  assert.ok(prepared.file.length < original / 5);
});

test("preparePrintImage garde la transparence", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "usako-print-"));
  const filePath = path.join(dir, "transparent.png");
  try {
    const png = await sharp({
      create: {
        width: 1200,
        height: 400,
        channels: 4,
        background: { r: 20, g: 80, b: 160, alpha: 0 },
      },
    })
      .png()
      .toBuffer();
    writeFileSync(filePath, png);
    const prepared = await preparePrintImage(filePath);
    assert.equal(prepared.mimeType, "image/png");
    assert.equal(prepared.pdfFilter, "FlateDecode");
    assert.ok(prepared.smask && prepared.smask.length > 0);
    assert.ok(Math.max(prepared.width, prepared.height) <= PRINT_IMAGE_MAX_EDGE);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("limitLexiconImage borne le grand cote avant enregistrement", async () => {
  const source = await sharp({
    create: {
      width: 2400,
      height: 1600,
      channels: 3,
      background: { r: 200, g: 40, b: 40 },
    },
  })
    .jpeg()
    .toBuffer();
  const limited = await limitLexiconImage(source);
  assert.ok(limited);
  assert.equal(limited.mimeType, "image/jpeg");
  const meta = await sharp(limited.buffer).metadata();
  assert.ok((meta.width ?? 0) <= LEXICON_IMAGE_MAX_EDGE);
  assert.ok((meta.height ?? 0) <= LEXICON_IMAGE_MAX_EDGE);
  assert.equal(Math.max(meta.width ?? 0, meta.height ?? 0), LEXICON_IMAGE_MAX_EDGE);
});

test("le pdf vocabulaire embarque des images allegees", async () => {
  const sheet = generateVocabSheet({
    templateId: "relier-image-mot",
    themeId: "animaux",
    script: "script",
    seed: 1,
  });
  const images: Record<string, string> = {};
  for (const card of sheet.cards) {
    const filePath = path.join(process.cwd(), "public", card.imageUrl.replace(/^\//, ""));
    const prepared = await preparePrintImage(filePath);
    const bytes = readFileSync(filePath);
    assert.ok(prepared.file.length < bytes.length / 5, card.imageUrl);
    images[card.imageUrl] = `data:${prepared.mimeType};base64,${prepared.file.toString("base64")}`;
  }
  const pdf = Buffer.from(buildVocabPdf(sheet, "eleve", images));
  assert.ok(pdf.length < 1_500_000, `pdf ${pdf.length}`);
  assert.equal(pdf.subarray(0, 5).toString("latin1"), "%PDF-");
});
