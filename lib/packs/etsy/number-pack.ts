import type { jsPDF } from "jspdf";

import { createRng, shuffle } from "@/lib/coloriages/rng";
import { getDrawing } from "@/lib/coloriages/drawings";
import { generateMysterySheet } from "@/lib/coloriages/generate";
import { buildMysteryPdf } from "@/lib/coloriages/pdf";
import { INK, type PdfText } from "@/lib/fiches/pdf-kit";
import { readDataImageSize } from "@/lib/fiches/image-fit";
import { drawSchoolGlyph, paintPracticeRow, type PracticeLayout } from "@/lib/packs/etsy/trace-font";
import { drawPhoto, openPackSheet, sheetPair } from "@/lib/packs/etsy/worksheet";

export type CountWord = {
  label: string;
  imageUrl: string;
};

export type BuiltSheet = {
  label: string;
  group: "nombres" | "dominos" | "gommettes" | "coloriage";
  student: Uint8Array;
  answer: Uint8Array;
};

const FILL = [255, 214, 140] as const;
const MIN_IMAGE = 25;
const CARD: [number, number, number] = [150, 168, 198];
const CARD_X = 12;
const CARD_W = 186;

type CountShape = "dice" | "row" | "compact";

function strokeGroup(pdf: jsPDF, x: number, y: number, w: number, h: number) {
  pdf.setDrawColor(...CARD);
  pdf.setLineWidth(0.7);
  pdf.setLineDashPattern([], 0);
  pdf.roundedRect(x, y, w, h, 3, 3, "S");
}

export type NumberTone = {
  levelLabel: string;
  max: number;
  // Consignes de la fiche élève, quand un pack les adresse à l'adulte.
  // Sans elles, les fiches gardent leurs consignes habituelles.
  instructions?: Partial<Record<"count" | "link" | "color" | "write", string>>;
};

function packFooter(tone: NumberTone): string {
  return `Usako School · ${tone.levelLabel}`;
}

const LARGE_TRACE: PracticeLayout = { bands: 1, copies: 2, modelShare: 0.58 };
const HUGE_TRACE: PracticeLayout = { bands: 1, copies: 2, modelShare: 0.64 };
const GAP_X = 1.8;
const GAP_Y = 1.4;
const PAGE_BOTTOM = 270;

function range(from: number, to: number): number[] {
  const values: number[] = [];
  for (let value = from; value <= to; value += 1) values.push(value);
  return values;
}

function wordAt(words: CountWord[], index: number): CountWord {
  const word = words[index % words.length];
  if (!word) throw new Error("Le pack nombres n'a aucune image.");
  return word;
}

function tracePage(
  values: number[],
  label: string,
  tone: NumberTone,
  layout?: PracticeLayout,
): BuiltSheet {
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "Tracer",
      tone.levelLabel,
      variant === "corrige"
        ? "Modèle : les chiffres sont repassés, puis écrits sur la ligne."
        : "Repasse entre les pointillés, dans le sens de la flèche. Écris le chiffre sur la ligne.",
    );
    paintPracticeRow(pdf, text, values.map(String), 12, top, 186, 272 - top, variant, layout);
  }, packFooter(tone));
  return { label, group: "nombres", ...pair };
}

function baseCell(data: string | undefined): { w: number; h: number } {
  const size = data ? readDataImageSize(data) : null;
  const ratio = size && size.height > 0 ? size.width / size.height : 1;
  if (ratio >= 1) return { w: MIN_IMAGE * ratio, h: MIN_IMAGE };
  return { w: MIN_IMAGE, h: MIN_IMAGE / Math.max(ratio, 0.25) };
}

function columnsFor(cellWidth: number, maxWidth: number): number {
  const step = cellWidth + GAP_X;
  if (step <= 0) return 1;
  return Math.max(1, Math.min(5, Math.floor((maxWidth + GAP_X) / step)));
}

function placeCount(count: number, columns: number, shape: CountShape): Array<[number, number]> {
  if (shape === "compact") {
    const cols = count === 4 ? 2 : Math.min(3, Math.max(1, count));
    return range(0, count - 1).map(
      (index) => [index % cols, Math.floor(index / cols)] as [number, number],
    );
  }
  const cols = Math.max(1, columns);
  if (count <= 1) return [[0, 0]];
  if (shape === "dice") {
    if (count === 2) return cols >= 2 ? [[0, 0], [1, 0]] : [[0, 0], [0, 1]];
    if (count === 3 && cols >= 3) return [[0, 0], [2, 0], [1, 1]];
    if (count === 4 && cols >= 2) return [[0, 0], [1, 0], [0, 1], [1, 1]];
    if (count === 5 && cols >= 5) return [0, 1, 2, 3, 4].map((column) => [column, 0]);
    if (count === 5 && cols >= 3) return [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]];
    if (count === 6 && cols >= 3) {
      return [
        [0, 0],
        [1, 0],
        [2, 0],
        [0, 1],
        [1, 1],
        [2, 1],
      ];
    }
    if (count === 6 && cols >= 2) {
      return [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
        [0, 2],
        [1, 2],
      ];
    }
  }
  const width = Math.min(5, cols);
  return range(0, count - 1).map(
    (index) => [index % width, Math.floor(index / width)] as [number, number],
  );
}

type QuantityBlock = {
  cell: { w: number; h: number };
  slots: Array<[number, number]>;
  w: number;
  h: number;
};

function layoutQuantity(
  count: number,
  data: string | undefined,
  maxWidth: number,
  scale: number,
  shape: CountShape,
): QuantityBlock {
  const base = baseCell(data);
  const cell = { w: base.w * scale, h: base.h * scale };
  const slots = placeCount(count, columnsFor(cell.w, maxWidth), shape);
  let maxColumn = 0;
  let maxRow = 0;
  for (const [column, row] of slots) {
    if (column > maxColumn) maxColumn = column;
    if (row > maxRow) maxRow = row;
  }
  return {
    cell,
    slots,
    w: (maxColumn + 1) * cell.w + maxColumn * GAP_X,
    h: (maxRow + 1) * cell.h + maxRow * GAP_Y,
  };
}

function drawBlock(
  pdf: jsPDF,
  images: Record<string, string>,
  word: CountWord,
  block: QuantityBlock,
  x: number,
  y: number,
) {
  const stepX = block.cell.w + GAP_X;
  const stepY = block.cell.h + GAP_Y;
  for (const [column, row] of block.slots) {
    drawPhoto(
      pdf,
      images[word.imageUrl],
      x + column * stepX,
      y + row * stepY,
      block.cell.w,
      block.cell.h,
    );
  }
}

function fitScale(
  items: Array<{ count: number; data: string | undefined }>,
  maxWidth: number,
  available: number,
  minBand: number,
  shape: CountShape,
): number {
  const heightAt = (scale: number) =>
    items.reduce((sum, item) => {
      const block = layoutQuantity(item.count, item.data, maxWidth, scale, shape);
      return sum + Math.max(block.h, minBand);
    }, 0);
  const widthOk = (scale: number) =>
    items.every(
      (item) => layoutQuantity(item.count, item.data, maxWidth, scale, shape).w <= maxWidth + 0.6,
    );
  const fits = (scale: number) => widthOk(scale) && heightAt(scale) <= available + 0.4;
  let low = 0.32;
  let high = 2.4;
  if (!fits(low)) return low;
  for (let step = 0; step < 18; step += 1) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid;
    else high = mid;
  }
  return low;
}

// Plus grande échelle où chaque groupe tient dans une case de taille fixe.
function uniformScale(
  items: Array<{ count: number; data: string | undefined }>,
  maxWidth: number,
  maxHeight: number,
): number {
  const fits = (scale: number) =>
    items.every((item) => {
      const block = layoutQuantity(item.count, item.data, maxWidth, scale, "compact");
      return block.w <= maxWidth + 0.6 && block.h <= maxHeight + 0.4;
    });
  let low = 0.2;
  let high = 1.6;
  if (!fits(low)) return low;
  for (let step = 0; step < 18; step += 1) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid;
    else high = mid;
  }
  return low;
}

function choiceCircles(
  pdf: jsPDF,
  text: PdfText,
  choices: number[],
  count: number,
  x: number,
  y: number,
  variant: "eleve" | "corrige",
) {
  choices.forEach((choice, index) => {
    const cx = x + (index % 2) * 24;
    const cy = y + Math.floor(index / 2) * 24;
    // Les chiffres sont déjà dans un rond : l'élève colorie le bon rond.
    const right = variant === "corrige" && choice === count;
    pdf.setDrawColor(...INK);
    pdf.setFillColor(...FILL);
    pdf.setLineWidth(right ? 1.1 : 0.55);
    pdf.circle(cx, cy, 10, right ? "FD" : "S");
    text.set("bold");
    text.size(20);
    text.color(INK);
    text.draw(String(choice), cx, cy, { align: "center", baseline: "middle" });
  });
}

export function countPage(
  items: Array<{ count: number; word: CountWord }>,
  images: Record<string, string>,
  label: string,
  seed: number,
  tone: NumberTone,
): BuiltSheet {
  const rng = createRng(seed);
  const cards = items.map((item) => {
    const decoys = new Set<number>();
    while (decoys.size < 3) {
      const value = 1 + Math.floor(rng() * tone.max);
      if (value !== item.count) decoys.add(value);
    }
    return { ...item, choices: shuffle([item.count, ...decoys], rng) };
  });
  const ordered = shuffle(cards, rng);
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "Compte",
      tone.levelLabel,
      variant === "corrige"
        ? "Le rond colorié est le bon chiffre."
        : (tone.instructions?.count ?? "Compte les images. Colorie le rond du bon chiffre."),
    );
    const pad = 4;
    const gap = 3.5;
    const choiceW = 46;
    const choiceH = 44;
    const imageMaxW = CARD_W - pad * 2 - choiceW - 6;
    const chrome = ordered.length * pad * 2 + Math.max(0, ordered.length - 1) * gap;
    const samples = ordered.map((item) => ({
      count: item.count,
      data: images[item.word.imageUrl],
    }));
    const scale = fitScale(samples, imageMaxW, PAGE_BOTTOM - top - chrome, choiceH, "compact");
    const blocks = ordered.map((item) =>
      layoutQuantity(item.count, images[item.word.imageUrl], imageMaxW, scale, "compact"),
    );
    const inners = blocks.map((block) => Math.max(block.h, choiceH));
    const used =
      inners.reduce((sum, height) => sum + height, 0) +
      ordered.length * pad * 2 +
      Math.max(0, ordered.length - 1) * gap;
    const extra = Math.max(0, (PAGE_BOTTOM - top - used) / ordered.length);
    let y = top;
    ordered.forEach((item, index) => {
      const block = blocks[index];
      const inner = inners[index];
      if (!block || inner === undefined) return;
      const cardH = inner + extra + pad * 2;
      strokeGroup(pdf, CARD_X, y, CARD_W, cardH);
      drawBlock(
        pdf,
        images,
        item.word,
        block,
        CARD_X + pad,
        y + pad + (inner + extra - block.h) / 2,
      );
      choiceCircles(
        pdf,
        text,
        item.choices,
        item.count,
        CARD_X + CARD_W - pad - 34,
        y + (cardH - choiceH) / 2 + 10,
        variant,
      );
      y += cardH + gap;
    });
  }, packFooter(tone));
  return { label, group: "nombres", ...pair };
}

// Aucun chiffre ne reste sur la même ligne que son groupe.
export function unalignAnswers<T>(order: readonly T[], source: readonly T[]): T[] {
  const next = order.slice();
  for (let pass = 0; pass < next.length + 1; pass += 1) {
    const index = next.findIndex((value, row) => value === source[row]);
    if (index < 0) return next;
    const partner = next.findIndex((value, row) => row !== index && value === source[row]);
    let other = partner >= 0 ? partner : (index + 1) % next.length;
    if (partner < 0) {
      for (let step = 1; step < next.length; step += 1) {
        const candidate = (index + step) % next.length;
        const moving = next[index];
        const displaced = next[candidate];
        if (moving !== source[candidate] && displaced !== source[index]) {
          other = candidate;
          break;
        }
      }
    }
    const current = next[index];
    next[index] = next[other] as T;
    next[other] = current as T;
  }
  return next;
}

export function linkPage(
  counts: number[],
  words: CountWord[],
  images: Record<string, string>,
  label: string,
  seed: number,
  tone: NumberTone,
  misalign = false,
): BuiltSheet {
  const rng = createRng(seed);
  const shuffled = shuffle(counts, rng);
  const order = misalign ? unalignAnswers(shuffled, counts) : shuffled;
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "Relie",
      tone.levelLabel,
      variant === "corrige"
        ? "Chaque groupe est relié à son chiffre."
        : (tone.instructions?.link ?? "Relie chaque groupe d'images au bon chiffre."),
    );
    // Colonne de gauche compacte : toutes les cases ont la même largeur et la
    // même hauteur, alignées sur une colonne, même si une case n'a qu'une image.
    // Les chiffres sont alignés à droite, en face du centre de chaque case, pour
    // que l'élève trace un trait sans contourner les autres cases.
    const maxWidth = 72;
    const pad = 3;
    const gap = 4;
    const entries = counts.map((count, index) => ({
      count,
      word: words[index % words.length] ?? words[0],
    }));
    const bandH = (PAGE_BOTTOM - top - Math.max(0, counts.length - 1) * gap) / counts.length;
    const inner = Math.max(12, bandH - pad * 2);
    const samples = entries.map((item) => ({ count: item.count, data: images[item.word?.imageUrl ?? ""] }));
    const scale = uniformScale(samples, maxWidth, inner);
    const blocks = entries.map((item) =>
      layoutQuantity(item.count, images[item.word?.imageUrl ?? ""], maxWidth, scale, "compact"),
    );
    const widest = blocks.reduce((max, block) => Math.max(max, block.w), 0);
    const frameW = Math.min(maxWidth + pad * 2, Math.max(40, widest + pad * 2));
    const frameRight = CARD_X + frameW;
    const left = entries.map((item, index) => ({
      ...item,
      y: top + index * (bandH + gap),
      band: bandH,
      block: blocks[index],
      frameRight,
    }));
    const right = order.map((count, index) => ({
      count,
      y: left[index] ? left[index].y + left[index].band / 2 : top,
    }));
    left.forEach((item) => {
      if (!item.word || !item.block) return;
      strokeGroup(pdf, CARD_X, item.y, frameW, item.band);
      drawBlock(
        pdf,
        images,
        item.word,
        item.block,
        CARD_X + (frameW - item.block.w) / 2,
        item.y + (item.band - item.block.h) / 2,
      );
      pdf.setFillColor(...INK);
      pdf.circle(frameRight + 3, item.y + item.band / 2, 1.2, "F");
    });
    right.forEach((item) => {
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.6);
      pdf.circle(184, item.y, 12, "S");
      pdf.setFillColor(...INK);
      pdf.circle(169, item.y, 1.2, "F");
      text.set("bold");
      text.size(24);
      text.color(INK);
      text.draw(String(item.count), 184, item.y, { align: "center", baseline: "middle" });
    });
    if (variant === "corrige") {
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.45);
      for (const item of left) {
        const match = right.find((entry) => entry.count === item.count);
        if (!match || !item.block) continue;
        pdf.line(item.frameRight + 3, item.y + item.band / 2, 170, match.y);
      }
    }
  }, packFooter(tone));
  return { label, group: "nombres", ...pair };
}

export function dominoPage(
  counts: number[],
  words: CountWord[],
  images: Record<string, string>,
  label: string,
  seed: number,
  tone: NumberTone,
  title = "Dominos",
  shape: CountShape = "row",
): BuiltSheet {
  const entries = shuffle(
    counts.map((count, index) => ({
      count,
      word: words[index % words.length] ?? words[0],
    })),
    createRng(seed),
  );
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      title,
      tone.levelLabel,
      variant === "corrige"
        ? "Le chiffre écrit est le nombre d'images."
        : (tone.instructions?.write ?? "Compte les images. Écris le chiffre dans la case."),
    );
    const maxWidth = 136;
    const gap = 2.5;
    const pad = 4;
    const available =
      PAGE_BOTTOM - top - entries.length * pad - gap * Math.max(0, entries.length - 1);
    const scale = fitScale(
      entries.map((item) => ({ count: item.count, data: images[item.word?.imageUrl ?? ""] })),
      maxWidth,
      Math.max(24, available),
      0,
      shape,
    );
    const blocks = entries.map((item) =>
      layoutQuantity(item.count, images[item.word?.imageUrl ?? ""], maxWidth, scale, shape),
    );
    const used = blocks.reduce((sum, block) => sum + block.h + pad, 0) + gap * (entries.length - 1);
    const extra = Math.max(0, (PAGE_BOTTOM - top - used) / entries.length);
    let y = top;
    entries.forEach((item, index) => {
      const block = blocks[index];
      const word = item.word;
      if (!block || !word) return;
      const room = PAGE_BOTTOM - y;
      const boxH = Math.min(block.h + pad + extra, room);
      strokeGroup(pdf, 14, y, 182, boxH);
      pdf.setDrawColor(...CARD);
      pdf.setLineWidth(0.6);
      pdf.line(158, y + 1.5, 158, y + boxH - 1.5);
      drawBlock(pdf, images, word, block, 18, y + (boxH - block.h) / 2);
      if (variant === "corrige") {
        text.set("bold");
        text.size(28);
        text.color(INK);
        text.draw(String(item.count), 172, y + boxH / 2, { align: "center", baseline: "middle" });
      }
      y += boxH + gap;
    });
  }, packFooter(tone));
  return { label, group: "dominos", ...pair };
}

function stickerPage(counts: number[], label: string, seed: number, tone: NumberTone): BuiltSheet {
  const ordered = shuffle(counts, createRng(seed));
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "Gommettes",
      tone.levelLabel,
      variant === "corrige"
        ? "Les gommettes collées sont aussi nombreuses que le chiffre."
        : "Colle autant de gommettes que le chiffre. Un rond, une gommette.",
    );
    const rowH = (PAGE_BOTTOM - top) / ordered.length;
    const dots = tone.max;
    const gap = 3;
    const radius = dots <= 5 ? Math.min(12, Math.max(8, (rowH - gap - 8) * 0.32)) : 6.2;
    const step = dots <= 5 ? radius * 2 + 5 : 14.6;
    const start = dots <= 5 ? 56 : 48;
    ordered.forEach((count, index) => {
      const cardY = top + index * rowH + gap / 2;
      const cardH = rowH - gap;
      strokeGroup(pdf, CARD_X, cardY, CARD_W, cardH);
      const y = cardY + cardH / 2;
      text.set("bold");
      text.size(dots <= 5 ? 32 : 26);
      text.color(INK);
      text.draw(String(count), dots <= 5 ? 28 : 24, y, { align: "center", baseline: "middle" });
      for (let dot = 0; dot < dots; dot += 1) {
        const cx = start + dot * step;
        pdf.setDrawColor(...INK);
        pdf.setLineWidth(0.4);
        if (variant === "corrige" && dot < count) {
          pdf.setFillColor(...FILL);
          pdf.circle(cx, y, radius, "FD");
        } else {
          pdf.circle(cx, y, radius, "S");
        }
      }
    });
  }, packFooter(tone));
  return { label, group: "gommettes", ...pair };
}

export function colorPage(
  items: Array<{ count: number; word: CountWord }>,
  images: Record<string, string>,
  label: string,
  tone: NumberTone,
): BuiltSheet {
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "Colorie",
      tone.levelLabel,
      variant === "corrige"
        ? "Les cases coloriées sont le bon nombre."
        : (tone.instructions?.color ??
          "Colorie autant d'images que le chiffre. Les autres restent blanches."),
    );
    const pad = 4;
    const gap = 4;
    const labelH = 10;
    const span = tone.max;
    const imageMaxW = CARD_W - pad * 2;
    const chrome = items.length * (pad * 2 + labelH) + Math.max(0, items.length - 1) * gap;
    const samples = items.map((item) => ({ count: span, data: images[item.word.imageUrl] }));
    const scale = fitScale(samples, imageMaxW, PAGE_BOTTOM - top - chrome, 0, "compact");
    const blocks = items.map((item) =>
      layoutQuantity(span, images[item.word.imageUrl], imageMaxW, scale, "compact"),
    );
    const used =
      blocks.reduce((sum, block) => sum + block.h + labelH + pad * 2, 0) +
      Math.max(0, items.length - 1) * gap;
    const extra = Math.max(0, (PAGE_BOTTOM - top - used) / items.length);
    let y = top;
    items.forEach((item, index) => {
      const block = blocks[index];
      if (!block) return;
      const cardH = labelH + block.h + pad * 2 + extra;
      strokeGroup(pdf, CARD_X, y, CARD_W, cardH);
      const contentTop = y + pad + extra / 2;
      text.set("bold");
      text.size(18);
      text.color(INK);
      text.draw(`Colorie ${item.count}.`, CARD_X + pad, contentTop + 5);
      const gridY = contentTop + labelH;
      const stepX = block.cell.w + GAP_X;
      const stepY = block.cell.h + GAP_Y;
      const gridX = CARD_X + (CARD_W - block.w) / 2;
      block.slots.forEach(([column, row], box) => {
        const x = gridX + column * stepX;
        const boxY = gridY + row * stepY;
        pdf.setDrawColor(...INK);
        pdf.setLineWidth(0.4);
        if (variant === "corrige" && box < item.count) {
          pdf.setFillColor(...FILL);
          pdf.roundedRect(x, boxY, block.cell.w, block.cell.h, 1.4, 1.4, "FD");
        } else {
          pdf.roundedRect(x, boxY, block.cell.w, block.cell.h, 1.4, 1.4, "S");
        }
        drawPhoto(
          pdf,
          images[item.word.imageUrl],
          x + 0.6,
          boxY + 0.6,
          block.cell.w - 1.2,
          block.cell.h - 1.2,
        );
      });
      y += cardH + gap;
    });
  }, packFooter(tone));
  return { label, group: "nombres", ...pair };
}

function orderPage(rows: number[][], label: string, seed: number, tone: NumberTone): BuiltSheet {
  const rng = createRng(seed);
  const lines = rows.map((row) => {
    const hole = Math.floor(rng() * row.length);
    return row.map((value, index) => ({ value, hidden: index === hole }));
  });
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "La suite",
      tone.levelLabel,
      variant === "corrige"
        ? "Le chiffre manquant est écrit dans la case."
        : "Écris le chiffre qui manque.",
    );
    const rowH = (272 - top) / lines.length;
    const roomy = tone.max <= 5;
    const pitch = roomy ? 34 : 25;
    const boxW = roomy ? 30 : 22;
    lines.forEach((line, index) => {
      const y = top + index * rowH;
      const boxH = rowH - 4;
      const lineSpan = line.reduce((sum, cell) => sum + (cell.value === 10 ? 2 : 1), 0) * pitch;
      let x = roomy ? 14 + Math.max(0, (182 - lineSpan) / 2) : 14;
      line.forEach((cell) => {
        const slots = cell.value === 10 ? 2 : 1;
        const span = slots * pitch;
        const glyphW = slots === 1 ? boxW - 3 : (boxW - 3) * 2 + 1.4;
        const outer = glyphW + 3;
        const rectX = x + (span - outer) / 2;
        pdf.setDrawColor(...INK);
        pdf.setLineWidth(0.4);
        pdf.roundedRect(rectX, y, outer, boxH, 2, 2, "S");
        if (!cell.hidden || variant === "corrige") {
          drawSchoolGlyph(
            pdf,
            text,
            String(cell.value),
            {
              x: rectX + (outer - glyphW) / 2,
              y: y + 1.5,
              w: glyphW,
              h: boxH - 3,
            },
            "ink",
            "none",
          );
        }
        x += cell.value === 10 ? pitch * 2 : pitch;
      });
    });
  }, packFooter(tone));
  return { label, group: "nombres", ...pair };
}

function cowPage(seed: number, tone: NumberTone): BuiltSheet {
  const drawing = getDrawing("vache");
  const sheet = generateMysterySheet({
    drawing,
    levelId: "MS",
    promptKind: "number",
    seed,
    simplify: "regions",
    cellSize: "l",
  });
  return {
    label: "Coloriage, La vache",
    group: "coloriage",
    student: new Uint8Array(buildMysteryPdf(drawing, sheet, "eleve", tone.levelLabel)),
    answer: new Uint8Array(buildMysteryPdf(drawing, sheet, "corrige", tone.levelLabel)),
  };
}

export function buildNumberSheets(
  words: CountWord[],
  images: Record<string, string>,
  seed: number,
  tone: NumberTone = { levelLabel: "Moyenne section", max: 10 },
): BuiltSheet[] {
  if (words.length < 2) throw new Error("Il faut au moins deux images pour compter.");
  const counted = (counts: number[], shift: number) =>
    counts.map((count, index) => ({ count, word: wordAt(words, index + shift) }));
  if (tone.max <= 5) return buildSheetsToFive(words, images, seed, tone, counted);
  return [
    tracePage([1, 2, 3], "Tracer, 1 à 3", tone),
    tracePage([4, 5, 6], "Tracer, 4 à 6", tone),
    tracePage([7, 8, 9, 10], "Tracer, 7 à 10", tone),
    countPage(counted([1, 2, 3], 0), images, "Compter, 1 à 3", seed + 1, tone),
    countPage(counted([4, 5, 6], 1), images, "Compter, 4 à 6", seed + 2, tone),
    countPage(counted([7, 8, 9], 2), images, "Compter, 7 à 9", seed + 3, tone),
    countPage(counted([5, 10], 3), images, "Compter, 5 et 10", seed + 4, tone),
    linkPage([1, 2, 3], words, images, "Relier, 1 à 3", seed + 5, tone),
    linkPage([4, 5, 6], words, images, "Relier, 4 à 6", seed + 6, tone),
    linkPage([7, 8, 9], words, images, "Relier, 7 à 9", seed + 7, tone),
    linkPage([6, 10], words, images, "Relier, 6 et 10", seed + 8, tone),
    dominoPage(range(1, 5), words, images, "Dominos, 1 à 5", seed + 12, tone),
    dominoPage([6, 7], words, images, "Dominos, 6 et 7", seed + 13, tone),
    dominoPage([8, 9, 10], words, images, "Dominos, 8 à 10", seed + 14, tone),
    stickerPage(range(1, 5), "Gommettes, 1 à 5", seed + 15, tone),
    stickerPage(range(6, 10), "Gommettes, 6 à 10", seed + 16, tone),
    colorPage(counted([2, 4], 0), images, "Colorier, 2 et 4", tone),
    colorPage(counted([6, 10], 1), images, "Colorier, 6 et 10", tone),
    orderPage(
      [
        range(1, 6),
        range(2, 7),
        range(3, 8),
        range(4, 9),
        range(5, 10),
        [1, 2, 3, 4, 5],
        [6, 7, 8, 9, 10],
      ],
      "Suite, 1 à 10",
      seed + 9,
      tone,
    ),
    cowPage(seed + 11, tone),
  ];
}

function buildSheetsToFive(
  words: CountWord[],
  images: Record<string, string>,
  seed: number,
  tone: NumberTone,
  counted: (counts: number[], shift: number) => Array<{ count: number; word: CountWord }>,
): BuiltSheet[] {
  return [
    tracePage([1, 2], "Tracer, 1 et 2", tone, LARGE_TRACE),
    tracePage([3, 4], "Tracer, 3 et 4", tone, LARGE_TRACE),
    tracePage([5], "Tracer, 5", tone, HUGE_TRACE),
    countPage(counted([1, 2], 0), images, "Compter, 1 et 2", seed + 1, tone),
    countPage(counted([3, 4], 1), images, "Compter, 3 et 4", seed + 2, tone),
    countPage(counted([5, 1], 2), images, "Compter, 5 et 1", seed + 3, tone),
    countPage(counted([2, 5], 3), images, "Compter, 2 et 5", seed + 4, tone),
    linkPage([1, 2, 3], words, images, "Relier, 1 à 3", seed + 5, tone),
    linkPage([2, 3, 4], words, images, "Relier, 2 à 4", seed + 6, tone),
    linkPage([3, 4, 5], words, images, "Relier, 3 à 5", seed + 7, tone),
    dominoPage([1, 2, 3], words, images, "Dominos, 1 à 3", seed + 12, tone),
    dominoPage([4, 5], words, images, "Dominos, 4 et 5", seed + 13, tone),
    dominoPage(
      [1, 2, 3],
      words,
      images,
      "Constellations, 1 à 3",
      seed + 17,
      tone,
      "Constellations",
      "dice",
    ),
    dominoPage(
      [4, 5],
      words,
      images,
      "Constellations, 4 et 5",
      seed + 18,
      tone,
      "Constellations",
      "dice",
    ),
    stickerPage([1, 2, 3], "Gommettes, 1 à 3", seed + 15, tone),
    stickerPage([4, 5], "Gommettes, 4 et 5", seed + 16, tone),
    colorPage(counted([1, 3], 0), images, "Colorier, 1 et 3", tone),
    colorPage(counted([2, 5], 1), images, "Colorier, 2 et 5", tone),
    orderPage(
      [
        [1, 2, 3, 4, 5],
        [1, 2, 3, 4, 5],
        [2, 3, 4, 5],
        [1, 2, 3, 4],
        [1, 2, 3, 4, 5],
      ],
      "Suite, 1 à 5",
      seed + 9,
      tone,
    ),
    cowPage(seed + 11, tone),
  ];
}
