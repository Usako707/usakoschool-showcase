import type { jsPDF } from "jspdf";

import {
  createPdf,
  drawHeading,
  finishPdf,
  hexToRgb,
  INK,
  MUTED,
  PAGE_W,
  type PdfText,
  slugify,
  strokeSolidRect,
} from "@/lib/fiches/pdf-kit";
import {
  markGridCell,
  markSentence,
  SILENT_LETTER_COLOR,
  type RichChunk,
} from "@/lib/lecture/silent-letters";
import { NO_LETTER_IMAGES, type LetterCursiveImages } from "@/lib/lecture/letters-cursive";
import { drawLetterBody } from "@/lib/lecture/letters-pdf";
import { getLectureLetter } from "@/lib/lecture/letters";
import { lectureSheetInstruction } from "@/lib/lecture/templates";
import type { FicheVariant, LectureSheet } from "@/lib/lecture/types";

/** Même gris clair que l'aperçu à l'écran. */
const SILENT_RGB = hexToRgb(SILENT_LETTER_COLOR);
const MARGIN = 14;
const GRID_GAP = 3.2;
const GRID_SIZE = PAGE_W - MARGIN * 2;
const CELL = (GRID_SIZE - GRID_GAP * 3) / 4;

export function lecturePdfFileName(sheet: LectureSheet, variant: FicheVariant): string {
  const suffix = variant === "corrige" ? "-corrige" : "";
  if (sheet.letters) {
    return `lecture-lettre-${getLectureLetter(sheet.letters.letter).slug}${suffix}.pdf`;
  }
  return `lecture-son-${slugify(sheet.soundLabel)}-${slugify(sheet.title)}${suffix}.pdf`;
}

function drawBookPictogram(pdf: jsPDF, x: number, y: number) {
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.45);
  pdf.roundedRect(x, y, 8, 6.4, 0.6, 0.6, "S");
  pdf.line(x + 4, y, x + 4, y + 6.4);
  pdf.line(x + 1.4, y + 2, x + 3.2, y + 2);
  pdf.line(x + 1.4, y + 3.4, x + 3.2, y + 3.4);
  pdf.line(x + 4.8, y + 2, x + 6.6, y + 2);
  pdf.line(x + 4.8, y + 3.4, x + 6.6, y + 3.4);
}

function drawAdultNote(pdf: jsPDF, text: PdfText, y: number): number {
  drawBookPictogram(pdf, MARGIN, y - 1.2);
  text.set("regular");
  text.size(9);
  text.color(MUTED);
  text.draw("Consigne à lire par l'adulte.", MARGIN + 11, y + 3);
  return y + 10;
}

/**
 * @param letterImages Les lettres cursives de « Reconnaître la lettre », dessinées par le
 *   serveur avec la police Marelle (même mécanisme que le vocabulaire). Sans image, la
 *   lettre reste en italique.
 */
export function buildLecturePdf(
  sheet: LectureSheet,
  variant: FicheVariant,
  letterImages: LetterCursiveImages = NO_LETTER_IMAGES,
): ArrayBuffer {
  const { pdf, text } = createPdf();
  let y = drawHeading(pdf, text, {
    title: sheet.title,
    subtitle: variant === "corrige" ? "Corrigé" : "Fiche élève",
    instruction: lectureSheetInstruction(sheet, variant),
    nameLabel: "Prénom : ................",
  });
  y = drawAdultNote(pdf, text, y);

  if (sheet.letters) {
    drawLetterBody(pdf, text, sheet, variant, y, letterImages);
    return finishPdf(pdf, text);
  }

  text.set("bold");
  text.size(28);
  text.color(INK);
  text.draw(sheet.soundLabel, PAGE_W / 2, y + 10, { align: "center" });
  y += 16;

  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const x = MARGIN + col * (CELL + GRID_GAP);
      const cellY = y + row * (CELL + GRID_GAP);
      strokeSolidRect(pdf, x, cellY, CELL, CELL);
      const syllable = sheet.grid[row]?.[col] ?? "";
      text.set("bold");
      text.size(syllable.length > 3 ? 18 : 22);
      drawGridCell(text, syllable, sheet.showSilentLetters, x + CELL / 2, cellY + CELL / 2 + 1.2);
    }
  }

  y += 4 * (CELL + GRID_GAP) + 6;
  if (sheet.showSentence) {
    text.set("bold");
    text.size(12);
    text.color(INK);
    text.draw("La phrase", MARGIN, y);
    y += 8;
    drawSentence(pdf, text, sheet, variant, y);
  }

  return finishPdf(pdf, text);
}

/**
 * Case de la grille. Les consonnes muettes d'un vrai mot sont en gris clair ; les
 * syllabes d'entrainement restent toutes noires. Le texte est centré en une fois.
 */
function drawGridCell(
  text: PdfText,
  cell: string,
  showSilent: boolean,
  centerX: number,
  y: number,
) {
  const chunks = markGridCell(cell, showSilent);
  const total = chunks.reduce((sum, chunk) => sum + text.width(chunk.text), 0);
  let x = centerX - total / 2;
  for (const chunk of chunks) {
    text.color(chunk.silent ? SILENT_RGB : INK);
    text.draw(chunk.text, x, y, { baseline: "middle" });
    x += text.width(chunk.text);
  }
  text.color(INK);
}

/** Phrase découpée pour le PDF : son souligné au corrigé, lettres muettes grisées si demandé. */
function sentenceChunks(sheet: LectureSheet, variant: FicheVariant): RichChunk[] {
  return markSentence(sheet.sentence, sheet.soundId, {
    underline: variant === "corrige",
    silent: sheet.showSilentLetters,
  });
}

const SENTENCE_SIZES = [14, 13, 12, 11, 10];
const SENTENCE_MAX_LINES = 2;

/** Taille de police la plus grande (14 pt au départ) qui tient sur deux lignes. */
function sentenceFontSize(
  text: PdfText,
  sentence: string,
  chunks: readonly RichChunk[],
  maxWidth: number,
): number {
  text.set("regular");
  for (const size of SENTENCE_SIZES) {
    text.size(size);
    // La fiche élève et le corrigé coupent les lignes de deux façons proches : on prend la pire.
    const plain = text.wrap(sentence, maxWidth).length;
    const marked = splitMarkedLines(chunks, text, maxWidth).length;
    if (Math.max(plain, marked) <= SENTENCE_MAX_LINES) return size;
  }
  return SENTENCE_SIZES[SENTENCE_SIZES.length - 1] ?? 10;
}

function drawSentence(
  pdf: jsPDF,
  text: PdfText,
  sheet: LectureSheet,
  variant: FicheVariant,
  startY: number,
) {
  const maxWidth = PAGE_W - MARGIN * 2;
  const chunks = sentenceChunks(sheet, variant);
  const size = sentenceFontSize(text, sheet.sentence, chunks, maxWidth);
  const lineHeight = size >= 14 ? 8 : 7;
  text.set("regular");
  text.size(size);
  text.color(INK);
  if (variant !== "corrige" && !sheet.showSilentLetters) {
    const lines = text.wrap(sheet.sentence, maxWidth);
    let y = startY;
    for (const line of lines) {
      text.draw(line, MARGIN, y);
      y += lineHeight;
    }
    return;
  }

  let x = MARGIN;
  let y = startY;
  // On redécoupe par mots pour aller à la ligne proprement, tout en
  // gardant le soulignement du corrigé et le gris des lettres muettes.
  const tokens = splitMarkedLines(chunks, text, maxWidth);
  for (const line of tokens) {
    x = MARGIN;
    for (const chunk of line) {
      text.set("regular");
      text.size(size);
      text.color(chunk.silent ? SILENT_RGB : INK);
      text.draw(chunk.text, x, y);
      if (chunk.hit) {
        const width = text.width(chunk.text);
        pdf.setDrawColor(...INK);
        pdf.setLineWidth(0.45);
        pdf.line(x, y + 1.4, x + width, y + 1.4);
      }
      x += text.width(chunk.text);
    }
    y += lineHeight;
  }
}

function splitMarkedLines(
  chunks: readonly RichChunk[],
  text: PdfText,
  maxWidth: number,
): RichChunk[][] {
  const lines: RichChunk[][] = [[]];
  let width = 0;
  for (const chunk of chunks) {
    const pieces = chunk.text.split(/(\s+)/).filter((piece) => piece.length > 0);
    for (const piece of pieces) {
      const pieceWidth = text.width(piece);
      const isBreak = width > 0 && width + pieceWidth > maxWidth && !/^\s+$/.test(piece);
      if (isBreak) {
        lines.push([]);
        width = 0;
      }
      const current = lines[lines.length - 1];
      current?.push({
        text: piece,
        hit: chunk.hit && !/^\s+$/.test(piece),
        silent: chunk.silent,
      });
      width += pieceWidth;
    }
  }
  return lines.filter((line) => line.length > 0);
}
