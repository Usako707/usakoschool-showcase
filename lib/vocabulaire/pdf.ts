import type { jsPDF } from "jspdf";

import { containRect, readDataImageSize, type Box } from "@/lib/fiches/image-fit";
import {
  PDF_CURSIVE_MAX_PT,
  PDF_FONT_MIN_PT,
  PDF_TEXT_MAX_PT,
  placeAtScale,
  sharedCursiveScale,
  sharedFontSize,
  type WordFit,
} from "@/lib/vocabulaire/word-size";
import {
  createPdf,
  drawFrame,
  drawHeading,
  finishPdf,
  INK,
  MUTED,
  PAGE_W,
  type PdfText,
  slugify,
  strokeDashedRect,
  strokeSolidRect,
} from "@/lib/fiches/pdf-kit";
import { isTeacherImageUrl, REMOVED_IMAGE_LABEL } from "@/lib/teacher-images/format";
import { vocabInstruction } from "@/lib/vocabulaire/script";
import type { FicheVariant, VocabCard, VocabLabel, VocabSheet } from "@/lib/vocabulaire/types";

const MARGIN = 14;
const CONTENT_BOTTOM = 280;
const RELIER_PER_PAGE = 4;
const RELIER_ROW = 56;
const RELIER_IMAGE_W = 72;
const RELIER_IMAGE_H = 46;

export function vocabPdfFileName(sheet: VocabSheet, variant: FicheVariant): string {
  const suffix = variant === "corrige" ? "-corrige" : "";
  return `vocabulaire-${slugify(sheet.themeTitle)}-${slugify(sheet.title)}${suffix}.pdf`;
}

function rasterKind(data: string): "PNG" | "JPEG" {
  if (data.startsWith("data:image/jpeg") || data.startsWith("data:image/jpg")) return "JPEG";
  return "PNG";
}

function drawContainedImage(
  pdf: jsPDF,
  text: PdfText,
  card: VocabCard,
  images: Record<string, string>,
  x: number,
  y: number,
  boxW: number,
  boxH: number,
) {
  if (card.imageRemoved || !card.imageUrl) {
    drawRemovedImage(text, x, y, boxW, boxH);
    return;
  }
  const data = images[card.imageUrl];
  if (!data && isTeacherImageUrl(card.imageUrl)) {
    drawRemovedImage(text, x, y, boxW, boxH);
    return;
  }
  if (data) {
    const size = readDataImageSize(data) ?? { width: 16, height: 9 };
    const rect = containRect(
      { x: x + 1.6, y: y + 1.6, w: Math.max(1, boxW - 3.2), h: Math.max(1, boxH - 3.2) },
      size,
    );
    try {
      pdf.addImage(data, rasterKind(data), rect.x, rect.y, rect.w, rect.h);
      return;
    } catch {
      if (isTeacherImageUrl(card.imageUrl)) {
        drawRemovedImage(text, x, y, boxW, boxH);
        return;
      }
    }
  }
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.4);
  const radius = Math.min(boxW, boxH) / 2 - 1;
  pdf.circle(x + boxW / 2, y + boxH / 2, Math.max(2, radius), "S");
  text.set("bold");
  text.size(14);
  text.color(INK);
  text.draw(
    (card.formatted.slice(0, 1) || "?").toLocaleUpperCase("fr-FR"),
    x + boxW / 2,
    y + boxH / 2,
    {
      align: "center",
      baseline: "middle",
    },
  );
}

function drawRemovedImage(text: PdfText, x: number, y: number, boxW: number, boxH: number) {
  text.set("bold");
  text.size(11);
  text.color(MUTED);
  const lines = text.wrap(REMOVED_IMAGE_LABEL, Math.max(8, boxW - 4));
  const lineHeight = 4.6;
  let cursor = y + boxH / 2 - ((lines.length - 1) * lineHeight) / 2;
  for (const line of lines) {
    text.draw(line, x + boxW / 2, cursor, { align: "center", baseline: "middle" });
    cursor += lineHeight;
  }
}

export function fitVocabWords(
  text: PdfText,
  script: VocabSheet["script"],
  values: readonly string[],
  box: { w: number; h: number },
  cursiveImages: Record<string, string> = {},
): WordFit {
  const maxSize = script === "cursive" ? PDF_CURSIVE_MAX_PT : PDF_TEXT_MAX_PT;
  text.set(script === "cursive" ? "cursive" : "bold");
  text.size(maxSize);
  let widest = 0;
  for (const value of values) {
    widest = Math.max(widest, text.width(value));
  }
  const images: { width: number; height: number }[] = [];
  if (script === "cursive") {
    for (const value of values) {
      const png = cursiveImages[value];
      if (!png) continue;
      const size = readDataImageSize(png);
      if (size) images.push(size);
    }
  }
  return {
    fontSize: sharedFontSize({
      maxSize,
      minSize: PDF_FONT_MIN_PT,
      boxWidth: box.w,
      textWidthAtMax: widest,
    }),
    cursiveScale: sharedCursiveScale(box, images),
  };
}

function sheetWordValues(sheet: VocabSheet): string[] {
  return [
    ...new Set([
      ...sheet.cards.map((card) => card.formatted),
      ...sheet.labels.map((label) => label.formatted),
    ]),
  ];
}

function drawWord(
  pdf: jsPDF,
  text: PdfText,
  sheet: VocabSheet,
  value: string,
  box: Box,
  cursiveImages: Record<string, string>,
  fit: WordFit,
) {
  const png = sheet.script === "cursive" ? cursiveImages[value] : undefined;
  if (png && fit.cursiveScale > 0) {
    const size = readDataImageSize(png);
    if (size) {
      try {
        const rect = placeAtScale(box, size, fit.cursiveScale);
        if (rect.w > 0 && rect.h > 0) {
          pdf.addImage(png, "PNG", rect.x, rect.y, rect.w, rect.h);
          return;
        }
      } catch {
        // Le mot reste en italique si l'image cursive est illisible.
      }
    }
  }
  text.set(sheet.script === "cursive" ? "cursive" : "bold");
  text.size(fit.fontSize);
  text.color(INK);
  text.draw(value, box.x + box.w / 2, box.y + box.h / 2, {
    align: "center",
    baseline: "middle",
  });
}

function continuation(pdf: jsPDF, text: PdfText, title: string): number {
  pdf.addPage();
  drawFrame(pdf);
  text.set("bold");
  text.size(13);
  text.color(INK);
  text.draw(`${title}, suite`, MARGIN, 18);
  return 28;
}

export function buildVocabPdf(
  sheet: VocabSheet,
  variant: FicheVariant,
  images: Record<string, string> = {},
  cursiveImages: Record<string, string> = {},
  studentInstruction?: string,
  /** Écart horizontal entre les deux colonnes de points des fiches « relier ». */
  relierDotGap?: number,
): ArrayBuffer {
  const { pdf, text } = createPdf();
  const title = variant === "corrige" ? `Corrigé. ${sheet.title}` : sheet.title;
  const top = drawHeading(pdf, text, {
    title,
    subtitle: `${sheet.themeTitle}. ${scriptLabel(sheet.script)}.`,
    instruction:
      variant === "eleve" && studentInstruction
        ? studentInstruction
        : vocabInstruction(sheet.mode, variant),
    nameLabel: variant === "corrige" ? null : "Prénom : ....................................",
  });

  if (sheet.mode === "relier") {
    drawRelier(pdf, text, sheet, images, cursiveImages, top, variant, title, relierDotGap);
  } else if (sheet.mode === "etiquettes") {
    drawEtiquettes(pdf, text, sheet, images, cursiveImages, top, variant, title);
  } else {
    drawGallery(pdf, text, sheet, variant, images, cursiveImages, top, title);
  }
  return finishPdf(pdf, text);
}

function scriptLabel(script: VocabSheet["script"]): string {
  if (script === "capitales") return "Capitales";
  if (script === "cursive") return "Cursive";
  return "Script";
}

function drawDot(pdf: jsPDF, x: number, y: number) {
  pdf.setFillColor(...INK);
  pdf.circle(x, y, 1.6, "F");
}

/** Les mots d'une page ne restent pas en face de leur image. */
export function labelsForPage(
  cards: readonly VocabCard[],
  labels: readonly VocabLabel[],
): VocabLabel[] {
  const ids = new Set(cards.map((card) => card.id));
  const subset = labels.filter((label) => ids.has(label.cardId));
  if (subset.length < 2) return subset;
  const next = subset.slice();
  for (let guard = 0; guard < next.length; guard += 1) {
    const index = next.findIndex((label, row) => label.cardId === cards[row]?.id);
    if (index < 0) break;
    const partner = next.findIndex(
      (label, row) => row !== index && label.cardId === cards[row]?.id,
    );
    const other = partner >= 0 ? partner : (index + 1) % next.length;
    const current = next[index];
    const swapped = next[other];
    if (!current || !swapped) break;
    next[index] = swapped;
    next[other] = current;
  }
  return next;
}

function drawRelier(
  pdf: jsPDF,
  text: PdfText,
  sheet: VocabSheet,
  images: Record<string, string>,
  cursiveImages: Record<string, string>,
  top: number,
  variant: FicheVariant,
  title: string,
  dotGap?: number,
) {
  // Avec un écart plus grand, les cases des images et des mots rétrécissent pour
  // laisser la place aux traits entre les points.
  const wide = dotGap !== undefined && dotGap > 16;
  const imageW = wide ? RELIER_IMAGE_W - 8 : RELIER_IMAGE_W;
  const leftDotX = MARGIN + imageW + 8;
  const rightDotX = leftDotX + (wide ? dotGap : 16);
  const wordX = rightDotX + 8;
  const wordW = wide ? PAGE_W - MARGIN - wordX : PAGE_W - MARGIN - wordX;
  const wordH = 30;
  const fit = fitVocabWords(
    text,
    sheet.script,
    sheetWordValues(sheet),
    { w: wordW - 4, h: wordH - 3 },
    cursiveImages,
  );

  for (let start = 0; start < sheet.cards.length; start += RELIER_PER_PAGE) {
    const cards = sheet.cards.slice(start, start + RELIER_PER_PAGE);
    const labels = labelsForPage(cards, sheet.labels);
    const origin = start === 0 ? top : continuation(pdf, text, title);
    text.set("bold");
    text.size(12);
    text.color(INK);
    text.draw("Images", MARGIN, origin);
    const rowTop = origin + 4;
    text.draw("Mots", wordX, origin);

    cards.forEach((card, index) => {
      const rowY = rowTop + index * RELIER_ROW;
      strokeSolidRect(pdf, MARGIN, rowY, imageW, RELIER_IMAGE_H);
      drawContainedImage(pdf, text, card, images, MARGIN, rowY, imageW, RELIER_IMAGE_H);
    });

    labels.forEach((label, index) => {
      const rowY = rowTop + index * RELIER_ROW;
      const wordY = rowY + (RELIER_IMAGE_H - wordH) / 2;
      strokeSolidRect(pdf, wordX, wordY, wordW, wordH);
      drawWord(
        pdf,
        text,
        sheet,
        label.formatted,
        { x: wordX + 2, y: wordY + 1.5, w: wordW - 4, h: wordH - 3 },
        cursiveImages,
        fit,
      );
    });

    if (variant === "corrige") {
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.5);
      cards.forEach((card, index) => {
        const labelIndex = labels.findIndex((label) => label.cardId === card.id);
        if (labelIndex < 0) return;
        const y1 = rowTop + index * RELIER_ROW + RELIER_IMAGE_H / 2;
        const y2 = rowTop + labelIndex * RELIER_ROW + RELIER_IMAGE_H / 2;
        pdf.line(leftDotX, y1, rightDotX, y2);
      });
    }

    cards.forEach((_, index) => {
      drawDot(pdf, leftDotX, rowTop + index * RELIER_ROW + RELIER_IMAGE_H / 2);
    });
    labels.forEach((_, index) => {
      drawDot(pdf, rightDotX, rowTop + index * RELIER_ROW + RELIER_IMAGE_H / 2);
    });
  }
}

function drawEtiquettes(
  pdf: jsPDF,
  text: PdfText,
  sheet: VocabSheet,
  images: Record<string, string>,
  cursiveImages: Record<string, string>,
  top: number,
  variant: FicheVariant,
  title: string,
) {
  const gap = 8;
  const colW = (PAGE_W - MARGIN * 2 - gap) / 2;
  const imageH = 42;
  const pasteH = 18;
  const cellH = imageH + 3 + pasteH;
  const fit = fitVocabWords(
    text,
    sheet.script,
    sheetWordValues(sheet),
    { w: colW - 4, h: pasteH - 2 },
    cursiveImages,
  );
  let cursor = top;
  text.set("bold");
  text.size(12);
  text.color(INK);
  text.draw("Images", MARGIN, cursor);
  cursor += 4;

  for (let index = 0; index < sheet.cards.length; index += 2) {
    if (cursor + cellH > CONTENT_BOTTOM) {
      cursor = continuation(pdf, text, title);
    }
    for (const column of [0, 1]) {
      const card = sheet.cards[index + column];
      if (!card) continue;
      const x = MARGIN + column * (colW + gap);
      strokeSolidRect(pdf, x, cursor, colW, imageH);
      drawContainedImage(pdf, text, card, images, x, cursor, colW, imageH);
      const pasteY = cursor + imageH + 3;
      strokeDashedRect(pdf, x, pasteY, colW, pasteH);
      if (variant === "corrige") {
        drawWord(
          pdf,
          text,
          sheet,
          card.formatted,
          { x: x + 2, y: pasteY + 1, w: colW - 4, h: pasteH - 2 },
          cursiveImages,
          fit,
        );
      }
    }
    cursor += cellH + 8;
  }

  if (variant === "corrige") return;

  cursor += 2;
  if (cursor + 10 + pasteH > CONTENT_BOTTOM) {
    cursor = continuation(pdf, text, title);
  }
  text.set("bold");
  text.size(12);
  text.color(INK);
  text.draw("Étiquettes à découper", MARGIN, cursor);
  cursor += 5;

  for (let index = 0; index < sheet.labels.length; index += 2) {
    if (cursor + pasteH > CONTENT_BOTTOM) {
      cursor = continuation(pdf, text, title);
    }
    for (const column of [0, 1]) {
      const label = sheet.labels[index + column];
      if (!label) continue;
      const x = MARGIN + column * (colW + gap);
      strokeDashedRect(pdf, x, cursor, colW, pasteH);
      drawWord(
        pdf,
        text,
        sheet,
        label.formatted,
        { x: x + 2, y: cursor + 1, w: colW - 4, h: pasteH - 2 },
        cursiveImages,
        fit,
      );
    }
    cursor += pasteH + 12;
  }
}

function drawGallery(
  pdf: jsPDF,
  text: PdfText,
  sheet: VocabSheet,
  variant: FicheVariant,
  images: Record<string, string>,
  cursiveImages: Record<string, string>,
  top: number,
  title: string,
) {
  const gapX = 8;
  const gapY = 8;
  const cardW = (PAGE_W - MARGIN * 2 - gapX) / 2;
  const imageH = 42;
  const cardH = imageH + 24;
  const fit = fitVocabWords(
    text,
    sheet.script,
    sheetWordValues(sheet),
    { w: cardW - 8, h: 16 },
    cursiveImages,
  );
  let rowY = top;

  for (let index = 0; index < sheet.cards.length; index += 2) {
    if (rowY + cardH > CONTENT_BOTTOM) {
      rowY = continuation(pdf, text, title);
    }
    for (const column of [0, 1]) {
      const card = sheet.cards[index + column];
      if (!card) continue;
      const x = MARGIN + column * (cardW + gapX);
      strokeSolidRect(pdf, x, rowY, cardW, cardH);
      drawContainedImage(pdf, text, card, images, x + 3, rowY + 3, cardW - 6, imageH);
      if (variant === "corrige") {
        drawWord(
          pdf,
          text,
          sheet,
          card.formatted,
          { x: x + 4, y: rowY + imageH + 6, w: cardW - 8, h: 16 },
          cursiveImages,
          fit,
        );
      } else {
        pdf.setDrawColor(...INK);
        pdf.setLineWidth(0.35);
        pdf.line(x + 8, rowY + imageH + 12, x + cardW - 8, rowY + imageH + 12);
        pdf.line(x + 8, rowY + imageH + 18, x + cardW - 8, rowY + imageH + 18);
      }
    }
    rowY += cardH + gapY;
  }
}
