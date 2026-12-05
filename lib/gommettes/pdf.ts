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
  type Rgb,
  slugify,
  strokeDashedRect,
  strokeSolidRect,
} from "@/lib/fiches/pdf-kit";
import { containRect, readDataImageSize } from "@/lib/fiches/image-fit";
import { createRng, shuffle } from "@/lib/fiches/rng";
import { dotPositions } from "@/lib/gommettes/dots";
import { getMathLevel } from "@/lib/gommettes/levels";
import { whitenNearWhite } from "@/lib/gommettes/near-white";
import { drawDiceFace } from "@/lib/gommettes/quantity-marks";
import {
  gridStickerRects,
  levelStickerFitCount,
  packedStampRects,
  stickerRects,
} from "@/lib/gommettes/stamps";
import { mathInstruction, pointsInstruction } from "@/lib/gommettes/templates";
import type { CutPicture, FicheVariant, MathSheet } from "@/lib/gommettes/types";

const MARGIN = 14;
const CONTENT_BOTTOM = 270;

function stackedRow(
  count: number,
  top: number,
  gap: number,
  maxH: number,
): { h: number; pitch: number } {
  const rows = Math.max(count, 1);
  const available = Math.max(22, CONTENT_BOTTOM - top);
  const h = Math.min(maxH, (available - gap * Math.max(0, rows - 1)) / rows);
  const height = Math.max(18, h);
  return { h: height, pitch: height + gap };
}

export function mathPdfFileName(sheet: MathSheet, variant: FicheVariant): string {
  const suffix = variant === "corrige" ? "-corrige" : "";
  return `gommettes-${slugify(sheet.title)}-${sheet.levelId.toLowerCase()}${suffix}.pdf`;
}

function drawDots(
  pdf: jsPDF,
  count: number,
  x: number,
  y: number,
  w: number,
  h: number,
  color: Rgb,
  filled: boolean,
  imageData?: string,
  alias?: string,
  fitCount = count,
  fill = false,
) {
  const points = dotPositions(count);
  if (points.length === 0 || w <= 0 || h <= 0) {
    return;
  }
  if (
    imageData &&
    alias &&
    filled &&
    fill &&
    drawPackedMarks(pdf, imageData, alias, count, x, y, w, h)
  ) {
    return;
  }
  if (
    imageData &&
    alias &&
    filled &&
    drawImageMarks(pdf, imageData, alias, count, x, y, w, h, fitCount)
  ) {
    return;
  }
  const radius = Math.max(1.1, Math.min(w, h) / (count <= 6 ? 8 : 11));
  pdf.setDrawColor(color[0], color[1], color[2]);
  pdf.setFillColor(color[0], color[1], color[2]);
  pdf.setLineWidth(0.45);
  for (const point of points) {
    pdf.circle(x + point.x * w, y + point.y * h, radius, filled ? "F" : "S");
  }
}

function drawDomino(
  pdf: jsPDF,
  left: number,
  right: number,
  x: number,
  y: number,
  w: number,
  h: number,
  images: Record<string, string> = {},
  leftImageUrl?: string,
  rightImageUrl?: string,
  fitCount = Math.max(left, right, 1),
  fill = false,
) {
  strokeSolidRect(pdf, x, y, w, h);
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.35);
  pdf.line(x + w / 2, y + 1.6, x + w / 2, y + h - 1.6);
  const leftData = storedImage(images, leftImageUrl);
  const rightData = storedImage(images, rightImageUrl);
  drawDots(
    pdf,
    left,
    x + 1.2,
    y + 1.2,
    w / 2 - 2.4,
    h - 2.4,
    INK,
    true,
    leftData,
    leftImageUrl,
    fitCount,
    fill,
  );
  drawDots(
    pdf,
    right,
    x + w / 2 + 1.2,
    y + 1.2,
    w / 2 - 2.4,
    h - 2.4,
    INK,
    true,
    rightData,
    rightImageUrl,
    fitCount,
    fill,
  );
}

function answerLine(pdf: jsPDF, text: PdfText, value: string, x: number, y: number, w: number) {
  text.set("bold");
  text.size(16);
  text.color(INK);
  if (value) {
    text.draw(value, x + w / 2, y, { align: "center" });
  }
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.35);
  pdf.line(x, y + 2.2, x + w, y + 2.2);
}

export type QuantityNotation = "digits" | "points";

function headingY(
  pdf: jsPDF,
  text: PdfText,
  sheet: MathSheet,
  variant: FicheVariant,
  notation: QuantityNotation,
): number {
  const level = getMathLevel(sheet.levelId);
  const instruction =
    notation === "points"
      ? pointsInstruction(sheet.mode, variant)
      : mathInstruction(sheet.mode, variant);
  return drawHeading(pdf, text, {
    title: variant === "corrige" ? `Corrigé. ${sheet.title}` : sheet.title,
    subtitle: `${level.label}.`,
    instruction,
    nameLabel: variant === "corrige" ? null : "Prénom : ....................................",
  });
}

function shuffledSpan(seed: number, index: number, min: number, max: number): number[] {
  const values: number[] = [];
  for (let value = min; value <= max; value += 1) values.push(value);
  return shuffle(values, createRng(seed * 1000 + index * 17 + 3));
}

const stampCache = new Map<string, string>();

export function buildMathPdf(
  sheet: MathSheet,
  variant: FicheVariant,
  images: Record<string, string> = {},
  options?: { notation?: QuantityNotation },
): ArrayBuffer {
  stampCache.clear();
  const notation = options?.notation === "points" ? "points" : "digits";
  const { pdf, text } = createPdf();
  const top = headingY(pdf, text, sheet, variant, notation);
  if (sheet.mode === "compter" || sheet.mode === "coller") {
    if (notation === "points") drawCountsPoints(pdf, text, sheet, variant, top, images);
    else drawCounts(pdf, text, sheet, variant, top, images);
  } else if (sheet.mode === "dominos") {
    if (notation === "points") drawDominosPoints(pdf, sheet, variant, top, images);
    else drawDominos(pdf, text, sheet, variant, top, images);
  } else if (sheet.mode === "associer") {
    if (notation === "points") drawMatchPoints(pdf, text, sheet, variant, top, images);
    else drawMatch(pdf, text, sheet, variant, top, images);
  } else if (sheet.mode === "decoupage") {
    if (notation === "points") drawCutsPoints(pdf, sheet, variant, top, images);
    else drawCuts(pdf, text, sheet, variant, top, images);
  } else if (sheet.mode === "tableaux") {
    drawArrays(pdf, text, sheet, variant, top, images);
  }
  return finishPdf(pdf, text);
}

function storedImage(images: Record<string, string>, url?: string): string | undefined {
  if (!url) {
    return undefined;
  }
  return images[url] || undefined;
}

function rasterKind(data: string): "PNG" | "JPEG" {
  if (data.startsWith("data:image/jpeg") || data.startsWith("data:image/jpg")) return "JPEG";
  return "PNG";
}

function drawImageStamp(
  pdf: jsPDF,
  data: string,
  alias: string,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  if (w <= 0 || h <= 0) return false;
  const cached = stampCache.get(alias);
  let source = cached;
  if (!source) {
    try {
      source = whitenNearWhite(data);
    } catch {
      source = data;
    }
    stampCache.set(alias, source);
  }
  try {
    pdf.addImage(source, rasterKind(source), x, y, w, h, alias);
    return true;
  } catch {
    return false;
  }
}

function drawPackedMarks(
  pdf: jsPDF,
  data: string,
  alias: string,
  count: number,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const size = readDataImageSize(data);
  if (!size) return false;
  const rects = packedStampRects(count, w, h, size);
  if (rects.length === 0) return false;
  for (const rect of rects) {
    const ok = drawImageStamp(pdf, data, alias, x + rect.x, y + rect.y, rect.w, rect.h);
    if (!ok) return false;
  }
  return true;
}

function drawImageMarks(
  pdf: jsPDF,
  data: string,
  alias: string,
  count: number,
  x: number,
  y: number,
  w: number,
  h: number,
  fitCount: number,
) {
  const size = readDataImageSize(data);
  if (!size) return false;
  const rects = stickerRects(count, w, h, size, fitCount);
  if (rects.length === 0) return false;
  for (const rect of rects) {
    const ok = drawImageStamp(pdf, data, alias, x + rect.x, y + rect.y, rect.w, rect.h);
    if (!ok) return false;
  }
  return true;
}

function drawCounts(
  pdf: jsPDF,
  text: PdfText,
  sheet: Extract<MathSheet, { mode: "compter" | "coller" }>,
  variant: FicheVariant,
  top: number,
  images: Record<string, string>,
) {
  const gapX = 8;
  const gapY = 5;
  const columns = 2;
  const rows = Math.ceil(sheet.items.length / columns);
  const cardW = (PAGE_W - MARGIN * 2 - gapX) / columns;
  const band = stackedRow(rows, top, gapY, 72);
  const cardH = band.h;
  sheet.items.forEach((item, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const x = MARGIN + col * (cardW + gapX);
    const y = top + row * band.pitch;
    strokeSolidRect(pdf, x, y, cardW, cardH);
    const color = hexToRgb(item.color);
    const data = storedImage(images, item.imageUrl);
    if (sheet.mode === "compter") {
      const answerW = 32;
      if (data && item.imageUrl) {
        drawDots(
          pdf,
          item.count,
          x + 2,
          y + 2,
          cardW - answerW - 6,
          cardH - 4,
          color,
          true,
          data,
          item.imageUrl,
          item.count,
          true,
        );
      } else {
        drawDots(pdf, item.count, x + 4, y + 6, cardW - answerW - 10, cardH - 12, color, true);
      }
      answerLine(
        pdf,
        text,
        variant === "corrige" ? String(item.count) : "",
        x + cardW - answerW - 2,
        y + cardH / 2,
        answerW,
      );
      return;
    }
    const digitW = 24;
    text.set("bold");
    text.size(22);
    text.color(INK);
    text.draw(String(item.count), x + digitW / 2 + 1, y + cardH * 0.62, { align: "center" });
    if (data && item.imageUrl && variant !== "corrige") {
      drawDots(
        pdf,
        1,
        x + 2,
        y + 3,
        digitW - 2,
        Math.min(28, cardH * 0.42),
        color,
        true,
        data,
        item.imageUrl,
        1,
        true,
      );
    }
    drawDots(
      pdf,
      item.count,
      x + digitW + 2,
      y + 2,
      cardW - digitW - 4,
      cardH - 4,
      color,
      variant === "corrige",
      data,
      item.imageUrl,
      item.count,
      true,
    );
  });
}

function drawDominos(
  pdf: jsPDF,
  text: PdfText,
  sheet: Extract<MathSheet, { mode: "dominos" }>,
  variant: FicheVariant,
  top: number,
  images: Record<string, string>,
) {
  const columns = 2;
  const rows = Math.ceil(sheet.items.length / columns);
  const gapX = 6;
  const gapY = 3;
  const labelH = 14;
  const colW = (PAGE_W - MARGIN * 2 - gapX) / columns;
  const band = stackedRow(rows, top, gapY, 82);
  const imageH = Math.max(40, band.h - labelH);
  sheet.items.forEach((item, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const x = MARGIN + col * (colW + gapX);
    const y = top + row * (imageH + labelH + gapY);
    drawDomino(
      pdf,
      item.left,
      item.right,
      x,
      y,
      colW,
      imageH,
      images,
      item.leftImageUrl,
      item.rightImageUrl,
      Math.max(item.left, item.right, 1),
      true,
    );
    answerLine(
      pdf,
      text,
      variant === "corrige" ? String(item.sum) : "",
      x + 6,
      y + imageH + labelH * 0.55,
      colW - 12,
    );
  });
}

function drawMatch(
  pdf: jsPDF,
  text: PdfText,
  sheet: Extract<MathSheet, { mode: "associer" }>,
  variant: FicheVariant,
  top: number,
  images: Record<string, string>,
) {
  text.set("bold");
  text.size(11);
  text.color(INK);
  text.draw("Dominos", MARGIN, top);
  const resultX = MARGIN + 128;
  text.draw("Résultats", resultX, top);
  const row = stackedRow(sheet.items.length, top + 5, 3, 34);
  const dominoW = 108;
  sheet.items.forEach((item, index) => {
    const y = top + 5 + index * row.pitch;
    text.set("bold");
    text.size(12);
    text.color(INK);
    text.draw(item.code, MARGIN + 3, y + row.h / 2, { align: "center", baseline: "middle" });
    drawDomino(
      pdf,
      item.left,
      item.right,
      MARGIN + 8,
      y,
      dominoW,
      row.h,
      images,
      item.leftImageUrl,
      item.rightImageUrl,
      Math.max(item.left, item.right, 1),
      true,
    );
  });
  sheet.results.forEach((result, index) => {
    const y = top + 5 + index * row.pitch;
    const boxW = PAGE_W - MARGIN - resultX;
    strokeSolidRect(pdf, resultX, y, boxW, row.h);
    text.set("bold");
    text.size(16);
    text.color(INK);
    const label = variant === "corrige" ? `${result.code} : ${result.sum}` : String(result.sum);
    text.draw(label, resultX + boxW / 2, y + row.h / 2, { align: "center", baseline: "middle" });
  });
}

function drawCutPicture(
  pdf: jsPDF,
  picture: CutPicture,
  x: number,
  y: number,
  w: number,
  h: number,
  images: Record<string, string>,
  fitCount: number,
  fill = false,
) {
  if (picture.kind === "gommettes") {
    const data = storedImage(images, picture.imageUrl);
    drawDots(
      pdf,
      picture.sum,
      x,
      y,
      w,
      h,
      hexToRgb(picture.color),
      true,
      data,
      picture.imageUrl,
      fitCount,
      fill,
    );
    return;
  }
  drawDomino(
    pdf,
    picture.left,
    picture.right,
    x,
    y,
    w,
    h,
    images,
    picture.leftImageUrl,
    picture.rightImageUrl,
    fitCount,
    fill,
  );
}

function drawCuts(
  pdf: jsPDF,
  text: PdfText,
  sheet: Extract<MathSheet, { mode: "decoupage" }>,
  variant: FicheVariant,
  top: number,
  images: Record<string, string>,
) {
  const columns = 2;
  const gapX = 6;
  const gapY = 4;
  const labelH = 18;
  const rows = Math.ceil(sheet.pictures.length / columns);
  const colW = (PAGE_W - MARGIN * 2 - gapX * (columns - 1)) / columns;
  const band = stackedRow(rows, top, gapY, labelH + 64);
  const imageH = Math.max(32, band.h - labelH);
  const fitCount = levelStickerFitCount(sheet.levelId, sheet.mode);
  sheet.pictures.forEach((picture, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const x = MARGIN + col * (colW + gapX);
    const y = top + row * (imageH + labelH + gapY);
    const stroke = variant === "corrige" ? strokeSolidRect : strokeDashedRect;
    stroke(pdf, x, y, colW, imageH);
    drawCutPicture(
      pdf,
      picture,
      x + 1.4,
      y + 1.4,
      colW - 2.8,
      imageH - 2.8,
      images,
      fitCount,
      true,
    );
    const labelY = y + imageH;
    stroke(pdf, x, labelY, colW, labelH);
    const sum = variant === "corrige" ? picture.sum : sheet.labels[index]?.sum;
    text.set("bold");
    text.size(16);
    text.color(INK);
    text.draw(String(sum ?? ""), x + colW / 2, labelY + labelH / 2, {
      align: "center",
      baseline: "middle",
    });
  });
}

function drawCountsPoints(
  pdf: jsPDF,
  text: PdfText,
  sheet: Extract<MathSheet, { mode: "compter" | "coller" }>,
  variant: FicheVariant,
  top: number,
  images: Record<string, string>,
) {
  const gapX = 8;
  const gapY = 5;
  const columns = 2;
  const rows = Math.ceil(sheet.items.length / columns);
  const cardW = (PAGE_W - MARGIN * 2 - gapX) / columns;
  const band = stackedRow(rows, top, gapY, 72);
  const cardH = band.h;
  const choiceMax = Math.min(5, getMathLevel(sheet.levelId).countMax);
  sheet.items.forEach((item, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const x = MARGIN + col * (cardW + gapX);
    const y = top + row * band.pitch;
    strokeSolidRect(pdf, x, y, cardW, cardH);
    const color = hexToRgb(item.color);
    const data = storedImage(images, item.imageUrl);
    if (sheet.mode === "coller") {
      const dice = 26;
      drawDiceFace(pdf, item.count, x + 5, y + (cardH - dice) / 2, dice, false);
      const zoneX = x + 34;
      const zoneY = y + 4;
      const zoneW = cardW - 38;
      const zoneH = cardH - 8;
      if (variant === "corrige") {
        drawDots(
          pdf,
          item.count,
          zoneX,
          zoneY,
          zoneW,
          zoneH,
          color,
          true,
          data,
          item.imageUrl,
          item.count,
          true,
        );
      } else {
        pdf.setDrawColor(...INK);
        pdf.setLineWidth(0.4);
        pdf.setLineDashPattern([1.3, 1], 0);
        pdf.roundedRect(zoneX, zoneY, zoneW, zoneH, 3, 3, "S");
        pdf.setLineDashPattern([], 0);
        text.set("regular");
        text.size(11);
        text.color(MUTED);
        text.draw("colle ici", zoneX + zoneW / 2, zoneY + zoneH / 2, {
          align: "center",
          baseline: "middle",
        });
      }
      return;
    }
    const choices = shuffledSpan(sheet.seed, index, 1, choiceMax);
    const dice = 12;
    const gap = 3;
    const choiceW = choices.length * dice + Math.max(0, choices.length - 1) * gap;
    const choiceX = x + cardW - 4 - choiceW;
    const imageW = Math.max(16, choiceX - x - 6);
    if (data && item.imageUrl) {
      drawDots(
        pdf,
        item.count,
        x + 2,
        y + 3,
        imageW,
        cardH - 6,
        color,
        true,
        data,
        item.imageUrl,
        item.count,
        true,
      );
    } else {
      drawDots(pdf, item.count, x + 3, y + 6, imageW - 2, cardH - 12, color, true);
    }
    const diceY = y + (cardH - dice) / 2;
    choices.forEach((choice, choiceIndex) => {
      drawDiceFace(
        pdf,
        choice,
        choiceX + choiceIndex * (dice + gap),
        diceY,
        dice,
        variant === "corrige" && choice === item.count,
      );
    });
  });
}

function drawDominosPoints(
  pdf: jsPDF,
  sheet: Extract<MathSheet, { mode: "dominos" }>,
  variant: FicheVariant,
  top: number,
  images: Record<string, string>,
) {
  const fitCount = levelStickerFitCount(sheet.levelId, sheet.mode);
  const rowH = 36;
  sheet.items.forEach((item, index) => {
    const y = top + index * rowH;
    drawDomino(
      pdf,
      item.left,
      item.right,
      MARGIN,
      y,
      86,
      28,
      images,
      item.leftImageUrl,
      item.rightImageUrl,
      fitCount,
    );
    const choices = shuffledSpan(sheet.seed, index + 40, 1, 5);
    const dice = 11.5;
    const gap = 2.6;
    const diceY = y + (28 - dice) / 2;
    let cursor = MARGIN + 90;
    choices.forEach((choice) => {
      drawDiceFace(pdf, choice, cursor, diceY, dice, variant === "corrige" && choice === item.sum);
      cursor += dice + gap;
    });
  });
}

function drawMatchPoints(
  pdf: jsPDF,
  text: PdfText,
  sheet: Extract<MathSheet, { mode: "associer" }>,
  variant: FicheVariant,
  top: number,
  images: Record<string, string>,
) {
  text.set("bold");
  text.size(11);
  text.color(INK);
  text.draw("Dominos", MARGIN, top);
  text.draw("Points", MARGIN + 110, top);
  const fitCount = levelStickerFitCount(sheet.levelId, sheet.mode);
  sheet.items.forEach((item, index) => {
    const y = top + 6 + index * 34;
    text.set("bold");
    text.size(12);
    text.color(INK);
    text.draw(item.code, MARGIN + 3, y + 13, { align: "center", baseline: "middle" });
    drawDomino(
      pdf,
      item.left,
      item.right,
      MARGIN + 10,
      y,
      74,
      26,
      images,
      item.leftImageUrl,
      item.rightImageUrl,
      fitCount,
    );
  });
  sheet.results.forEach((result, index) => {
    const y = top + 6 + index * 34;
    const boxW = 58;
    const boxH = 26;
    strokeSolidRect(pdf, MARGIN + 110, y, boxW, boxH);
    const dice = 16;
    const diceX = MARGIN + 110 + boxW - dice - 5;
    const diceY = y + (boxH - dice) / 2;
    if (variant === "corrige") {
      text.set("bold");
      text.size(12);
      text.color(INK);
      text.draw(result.code, MARGIN + 122, y + boxH / 2, { align: "center", baseline: "middle" });
    }
    drawDiceFace(pdf, result.sum, diceX, diceY, dice, false);
  });
}

function drawCutsPoints(
  pdf: jsPDF,
  sheet: Extract<MathSheet, { mode: "decoupage" }>,
  variant: FicheVariant,
  top: number,
  images: Record<string, string>,
) {
  const count = sheet.pictures.length;
  const columns = count <= 3 ? Math.max(count, 1) : 2;
  const rows = Math.ceil(count / columns);
  const gapX = 6;
  const gapY = 5;
  const labelH = 22;
  const colW = (PAGE_W - MARGIN * 2 - gapX * (columns - 1)) / columns;
  const band = stackedRow(rows, top, gapY, labelH + 86);
  const imageH = Math.max(40, band.h - labelH);
  const dice = 16;
  sheet.pictures.forEach((picture, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const x = MARGIN + col * (colW + gapX);
    const y = top + row * (imageH + labelH + gapY);
    const stroke = variant === "corrige" ? strokeSolidRect : strokeDashedRect;
    stroke(pdf, x, y, colW, imageH);
    drawCutPicture(
      pdf,
      picture,
      x + 1.6,
      y + 1.6,
      colW - 3.2,
      imageH - 3.2,
      images,
      picture.kind === "gommettes" ? picture.sum : Math.max(picture.left, picture.right, 1),
      true,
    );
    const labelY = y + imageH;
    stroke(pdf, x, labelY, colW, labelH);
    const sum = variant === "corrige" ? picture.sum : (sheet.labels[index]?.sum ?? picture.sum);
    drawDiceFace(pdf, sum, x + (colW - dice) / 2, labelY + (labelH - dice) / 2, dice, false);
  });
}

function drawArray(
  pdf: jsPDF,
  rows: number,
  cols: number,
  x: number,
  y: number,
  w: number,
  h: number,
  color: Rgb,
  imageData?: string,
  alias?: string,
) {
  const imageSize = imageData ? readDataImageSize(imageData) : null;
  if (imageData && alias && imageSize) {
    const rects = gridStickerRects(rows, cols, w, h, imageSize);
    let stamped = rects.length === rows * cols;
    for (const rect of rects) {
      const ok = drawImageStamp(pdf, imageData, alias, x + rect.x, y + rect.y, rect.w, rect.h);
      if (!ok) {
        stamped = false;
        break;
      }
    }
    if (stamped) {
      return;
    }
  }
  const radius = Math.max(0.9, Math.min(w / (cols + 1), h / (rows + 1)) * 0.38);
  pdf.setFillColor(color[0], color[1], color[2]);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const cx = x + ((col + 1) * w) / (cols + 1);
      const cy = y + ((row + 1) * h) / (rows + 1);
      pdf.circle(cx, cy, radius, "F");
    }
  }
}

function drawArrays(
  pdf: jsPDF,
  text: PdfText,
  sheet: Extract<MathSheet, { mode: "tableaux" }>,
  variant: FicheVariant,
  top: number,
  images: Record<string, string>,
) {
  const gapX = 8;
  const gapY = 6;
  const cardW = (PAGE_W - MARGIN * 2 - gapX) / 2;
  const cardH = 62;
  sheet.items.forEach((item, index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const x = MARGIN + col * (cardW + gapX);
    const y = top + row * (cardH + gapY);
    strokeSolidRect(pdf, x, y, cardW, cardH);
    const data = storedImage(images, item.imageUrl);
    drawArray(
      pdf,
      item.rows,
      item.cols,
      x + 4,
      y + 4,
      cardW - 8,
      40,
      hexToRgb(item.color),
      data,
      item.imageUrl,
    );
    const equation =
      variant === "corrige"
        ? `${item.rows} × ${item.cols} = ${item.product}`
        : "...... × ...... = ......";
    text.set("bold");
    text.size(12);
    text.color(INK);
    text.draw(equation, x + cardW / 2, y + 54, { align: "center" });
  });
}
