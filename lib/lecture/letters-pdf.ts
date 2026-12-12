import type { jsPDF } from "jspdf";

import { readDataImageSize, type Box, type ImageSize } from "@/lib/fiches/image-fit";
import { INK, MUTED, PAGE_W, type PdfText, strokeSolidRect, type Rgb } from "@/lib/fiches/pdf-kit";
import type { LetterCursiveImages } from "@/lib/lecture/letters-cursive";
import {
  isCursiveScript,
  isUpperScript,
  isUpperText,
  LETTER_SCRIPT_LABELS,
} from "@/lib/lecture/letters";
import type {
  FicheVariant,
  LectureSheet,
  LetterCell,
  LetterRecognition,
} from "@/lib/lecture/types";
import { placeAtScale, sharedContainScale } from "@/lib/vocabulaire/word-size";

const MARGIN = 14;
const CONTENT_W = PAGE_W - MARGIN * 2;
const MODEL_GAP = 4;
const MODEL_W = (CONTENT_W - MODEL_GAP * 3) / 4;
const MODEL_H = 30;
const GRID_GAP = 2;
const CELL_H = 26;
/** Le rouge du corrigé : les lettres cherchées sont entourées. */
export const CIRCLE_RGB: Rgb = [200, 48, 70];

/** Les minuscules cursives ne dépassent jamais 1,3 fois l'échelle des majuscules. */
const MAX_LOWER_RATIO = 1.3;
const MODEL_FONT_PT = 52;
const CELL_FONT_PT = 28;

/** Une échelle pour les minuscules cursives, une autre pour les majuscules cursives. */
type CursiveScales = { lower: number; upper: number };

function cursiveScales(
  box: { w: number; h: number },
  words: readonly string[],
  images: Record<string, string>,
): CursiveScales {
  const lower = sharedContainScale(
    box,
    imageSizes(
      words.filter((word) => !isUpperText(word)),
      images,
    ),
  );
  const upper = sharedContainScale(box, imageSizes(words.filter(isUpperText), images));
  // Sans plafond, une fiche sans lettre haute ni basse gonflerait les minuscules.
  return { lower: upper > 0 ? Math.min(lower, upper * MAX_LOWER_RATIO) : lower, upper };
}

function imageSizes(words: readonly string[], images: Record<string, string>): ImageSize[] {
  const sizes: ImageSize[] = [];
  for (const word of words) {
    const png = images[word];
    const size = png ? readDataImageSize(png) : null;
    if (size) sizes.push(size);
  }
  return sizes;
}

function drawLetter(
  pdf: jsPDF,
  text: PdfText,
  cell: LetterCell,
  box: Box,
  fontPt: number,
  scales: CursiveScales,
  images: Record<string, string>,
) {
  const scale = isUpperScript(cell.script) ? scales.upper : scales.lower;
  if (isCursiveScript(cell.script)) {
    const png = images[cell.text];
    const size = png ? readDataImageSize(png) : null;
    if (png && size && scale > 0) {
      try {
        const rect = placeAtScale(box, size, scale);
        pdf.addImage(png, "PNG", rect.x, rect.y, rect.w, rect.h);
        return;
      } catch {
        // La lettre reste en italique si l'image cursive est illisible.
      }
    }
    text.set("cursive");
  } else {
    text.set("bold");
  }
  text.size(fontPt);
  text.color(INK);
  text.draw(cell.text, box.x + box.w / 2, box.y + box.h / 2, {
    align: "center",
    baseline: "middle",
  });
}

function drawModels(
  pdf: jsPDF,
  text: PdfText,
  letters: LetterRecognition,
  y: number,
  images: Record<string, string>,
): number {
  const words = letters.models.map((cell) => cell.text);
  const scales = cursiveScales({ w: MODEL_W - 4, h: MODEL_H - 4 }, words, images);
  letters.models.forEach((cell, index) => {
    const x = MARGIN + index * (MODEL_W + MODEL_GAP);
    strokeSolidRect(pdf, x, y, MODEL_W, MODEL_H);
    drawLetter(
      pdf,
      text,
      cell,
      { x: x + 2, y: y + 2, w: MODEL_W - 4, h: MODEL_H - 4 },
      MODEL_FONT_PT,
      scales,
      images,
    );
    text.set("regular");
    text.size(8);
    text.color(MUTED);
    text.draw(LETTER_SCRIPT_LABELS[cell.script], x + MODEL_W / 2, y + MODEL_H + 4.2, {
      align: "center",
    });
  });
  return y + MODEL_H + 8;
}

/**
 * Corps de la fiche « Reconnaître la lettre » : les quatre modèles, puis la grille.
 * Au corrigé, chaque lettre cherchée est entourée. Renvoie le y sous la grille.
 */
export function drawLetterBody(
  pdf: jsPDF,
  text: PdfText,
  sheet: LectureSheet,
  variant: FicheVariant,
  startY: number,
  images: LetterCursiveImages,
): number {
  const letters = sheet.letters;
  if (!letters) return startY;
  const y = drawModels(pdf, text, letters, startY, images.models);

  const cellW = (CONTENT_W - GRID_GAP * (letters.columns - 1)) / letters.columns;
  const words = letters.cells.map((cell) => cell.text);
  const scales = cursiveScales({ w: cellW - 2, h: CELL_H - 2 }, words, images.cells);
  letters.cells.forEach((cell, index) => {
    const column = index % letters.columns;
    const row = Math.floor(index / letters.columns);
    const x = MARGIN + column * (cellW + GRID_GAP);
    const cellY = y + row * (CELL_H + GRID_GAP);
    strokeSolidRect(pdf, x, cellY, cellW, CELL_H);
    drawLetter(
      pdf,
      text,
      cell,
      { x: x + 1, y: cellY + 1, w: cellW - 2, h: CELL_H - 2 },
      CELL_FONT_PT,
      scales,
      images.cells,
    );
    if (variant === "corrige" && cell.target) {
      pdf.setDrawColor(...CIRCLE_RGB);
      pdf.setLineWidth(0.9);
      pdf.ellipse(x + cellW / 2, cellY + CELL_H / 2, cellW / 2 - 0.4, CELL_H / 2 - 0.4, "S");
    }
  });
  pdf.setLineWidth(0.4);
  return y + letters.rows * (CELL_H + GRID_GAP);
}
