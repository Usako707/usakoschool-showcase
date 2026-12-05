import type { jsPDF } from "jspdf";

import {
  createPdf,
  drawHeading,
  finishPdf,
  INK,
  MUTED,
  PAGE_W,
  type PdfText,
  slugify,
  strokeSolidRect,
} from "@/lib/fiches/pdf-kit";
import { markSound } from "@/lib/lecture/mark-sound";
import { lectureSheetInstruction } from "@/lib/lecture/templates";
import type { FicheVariant, LectureSheet } from "@/lib/lecture/types";

const MARGIN = 14;
const GRID_GAP = 3.2;
const GRID_SIZE = PAGE_W - MARGIN * 2;
const CELL = (GRID_SIZE - GRID_GAP * 3) / 4;

export function lecturePdfFileName(sheet: LectureSheet, variant: FicheVariant): string {
  const suffix = variant === "corrige" ? "-corrige" : "";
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

export function buildLecturePdf(sheet: LectureSheet, variant: FicheVariant): ArrayBuffer {
  const { pdf, text } = createPdf();
  let y = drawHeading(pdf, text, {
    title: sheet.title,
    subtitle: variant === "corrige" ? "Corrigé" : "Fiche élève",
    instruction: lectureSheetInstruction(sheet, variant),
    nameLabel: "Prénom : ................",
  });
  y = drawAdultNote(pdf, text, y);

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
      text.color(INK);
      text.draw(syllable, x + CELL / 2, cellY + CELL / 2 + 1.2, {
        align: "center",
        baseline: "middle",
      });
    }
  }

  y += 4 * (CELL + GRID_GAP) + 6;
  text.set("bold");
  text.size(12);
  text.color(INK);
  text.draw("La phrase", MARGIN, y);
  y += 8;
  drawSentence(pdf, text, sheet, variant, y);

  return finishPdf(pdf, text);
}

const SENTENCE_SIZES = [14, 13, 12, 11, 10];
const SENTENCE_MAX_LINES = 2;

/** Taille de police la plus grande (14 pt au départ) qui tient sur deux lignes. */
function sentenceFontSize(
  text: PdfText,
  sentence: string,
  soundId: string,
  maxWidth: number,
): number {
  text.set("regular");
  for (const size of SENTENCE_SIZES) {
    text.size(size);
    // La fiche élève et le corrigé coupent les lignes de deux façons proches : on prend la pire.
    const plain = text.wrap(sentence, maxWidth).length;
    const marked = splitMarkedLines(markSound(sentence, soundId), text, maxWidth).length;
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
  const size = sentenceFontSize(text, sheet.sentence, sheet.soundId, maxWidth);
  const lineHeight = size >= 14 ? 8 : 7;
  text.set("regular");
  text.size(size);
  text.color(INK);
  const chunks = variant === "corrige" ? markSound(sheet.sentence, sheet.soundId) : null;
  if (!chunks) {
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
  // gardant le soulignement lettre à lettre du corrigé.
  const tokens = splitMarkedLines(chunks, text, maxWidth);
  for (const line of tokens) {
    x = MARGIN;
    for (const chunk of line) {
      text.set("regular");
      text.size(size);
      text.color(INK);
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
  chunks: ReturnType<typeof markSound>,
  text: PdfText,
  maxWidth: number,
): ReturnType<typeof markSound>[] {
  const lines: ReturnType<typeof markSound>[] = [[]];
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
      current?.push({ text: piece, hit: chunk.hit && !/^\s+$/.test(piece) });
      width += pieceWidth;
    }
  }
  return lines.filter((line) => line.length > 0);
}
