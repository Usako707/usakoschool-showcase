import sharp from "sharp";
import type { jsPDF } from "jspdf";

import { createRng, shuffle, type Rng } from "@/lib/fiches/rng";
import { INK, MUTED, PAGE_W, drawHeading, type PdfText } from "@/lib/fiches/pdf-kit";
import { drawPhoto, sheetPair, type SheetVariant } from "@/lib/packs/etsy/worksheet";
import type { VocabWord } from "@/lib/vocabulaire/types";

export type PsExtraSheet = {
  label: string;
  student: Uint8Array;
  answer: Uint8Array;
};

type Box = { x: number; y: number; w: number; h: number };

const CONTENT_BOTTOM = 268;

export async function buildPsExtraSheets(
  words: readonly VocabWord[],
  images: Record<string, string>,
  seed: number,
): Promise<PsExtraSheet[]> {
  if (words.length < 4) {
    throw new Error("Les ateliers PS demandent au moins quatre animaux distincts.");
  }
  const shadows: Record<string, string> = {};
  for (const word of words) {
    const data = images[word.imageUrl];
    if (!data) continue;
    shadows[word.imageUrl] = await toSilhouette(data);
  }
  const shadowsTargets =
    words.length >= 6
      ? [wordAt(words, 0), wordAt(words, 3), wordAt(words, 4), wordAt(words, 5)]
      : words.slice(0, 4);
  return [
    sizeSheet(takeDistinct(words, 0, 3), images, seed + 1, "Grand ou petit"),
    sizeSheet(takeDistinct(words, 3, 3), images, seed + 2, "Grand ou petit, autre série"),
    sortSheet(wordAt(words, 0), wordAt(words, 1), images, seed + 3, "Classer"),
    sortSheet(
      wordAt(words, words.length - 2),
      wordAt(words, words.length - 1),
      images,
      seed + 4,
      "Classer, autre série",
    ),
    shadowSheet(shadowsTargets, words, images, shadows, seed + 5, "Ombres"),
    mazeSheet(wordAt(words, 0), images, "Labyrinthe"),
  ];
}

function wordAt(words: readonly VocabWord[], index: number): VocabWord {
  const word = words[index];
  if (!word) throw new Error("Animal manquant pour un atelier PS.");
  return word;
}

function takeDistinct(words: readonly VocabWord[], start: number, count: number): VocabWord[] {
  const picked: VocabWord[] = [];
  for (let step = 0; step < words.length && picked.length < count; step += 1) {
    const word = words[(start + step) % words.length];
    if (!word || picked.some((item) => item.id === word.id)) continue;
    picked.push(word);
  }
  if (picked.length < count) {
    throw new Error("Pas assez d'animaux distincts pour cette fiche.");
  }
  return picked;
}

function imageOf(images: Record<string, string>, word: VocabWord): string {
  const data = images[word.imageUrl];
  if (!data) throw new Error(`Image absente pour ${word.label}.`);
  return data;
}

function heading(
  pdf: jsPDF,
  text: PdfText,
  title: string,
  instruction: string,
  variant: SheetVariant,
): number {
  return drawHeading(pdf, text, {
    title: variant === "corrige" ? `Corrigé. ${title}` : title,
    subtitle: "Petite section.",
    instruction,
    nameLabel: variant === "corrige" ? null : "Prénom : ....................................",
  });
}

function frame(pdf: jsPDF, box: Box, thick: boolean) {
  pdf.setLineDashPattern([], 0);
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(thick ? 0.9 : 0.4);
  pdf.roundedRect(box.x, box.y, box.w, box.h, 2, 2, "S");
}

function markOval(pdf: jsPDF, box: Box) {
  pdf.setLineDashPattern([], 0);
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.8);
  pdf.ellipse(box.x + box.w / 2, box.y + box.h / 2, box.w / 2 + 3, box.h / 2 + 3, "S");
}

function sizeSheet(
  animals: readonly VocabWord[],
  images: Record<string, string>,
  seed: number,
  label: string,
): PsExtraSheet {
  const rng = createRng(seed);
  const bigOnLeft = animals.map(() => rng() < 0.5);
  const first = bigOnLeft[0];
  if (first !== undefined && bigOnLeft.every((value) => value === first) && bigOnLeft.length > 1) {
    bigOnLeft[1] = !first;
  }
  const pair = sheetPair((pdf, text, variant) => {
    const top = heading(
      pdf,
      text,
      "Grand ou petit",
      variant === "corrige" ? "Le plus grand animal est entouré." : "Entoure le plus grand animal.",
      variant,
    );
    const rowH = (CONTENT_BOTTOM - top) / animals.length;
    animals.forEach((animal, index) => {
      const y = top + index * rowH;
      if (index > 0) {
        pdf.setDrawColor(...MUTED);
        pdf.setLineWidth(0.2);
        pdf.line(16, y, PAGE_W - 16, y);
      }
      const big = { w: 68, h: Math.min(60, rowH - 10) };
      const small = { w: 30, h: Math.min(26, rowH - 18) };
      const leftSize = bigOnLeft[index] ? big : small;
      const rightSize = bigOnLeft[index] ? small : big;
      const mid = y + rowH / 2;
      const left = { x: 18, y: mid - leftSize.h / 2, w: leftSize.w, h: leftSize.h };
      const right = {
        x: PAGE_W - 18 - rightSize.w,
        y: mid - rightSize.h / 2,
        w: rightSize.w,
        h: rightSize.h,
      };
      const data = imageOf(images, animal);
      frame(pdf, left, false);
      frame(pdf, right, false);
      drawPhoto(pdf, data, left.x + 1.5, left.y + 1.5, left.w - 3, left.h - 3);
      drawPhoto(pdf, data, right.x + 1.5, right.y + 1.5, right.w - 3, right.h - 3);
      if (variant === "corrige") markOval(pdf, bigOnLeft[index] ? left : right);
    });
  });
  return { label, ...pair };
}

function sortSheet(
  modelA: VocabWord,
  modelB: VocabWord,
  images: Record<string, string>,
  seed: number,
  label: string,
): PsExtraSheet {
  if (modelA.id === modelB.id) {
    throw new Error("Classer demande deux animaux différents.");
  }
  const cards = shuffle([modelA, modelA, modelA, modelB, modelB, modelB], createRng(seed));
  const pair = sheetPair((pdf, text, variant) => {
    const top = heading(
      pdf,
      text,
      "Classer",
      variant === "corrige"
        ? "Chaque animal est relié au modèle qui lui ressemble."
        : "Relie chaque animal au modèle qui lui ressemble.",
      variant,
    );
    const model = { w: 44, h: 50 };
    const leftModel = { x: 16, y: top, ...model };
    const rightModel = { x: PAGE_W - 16 - model.w, y: top, ...model };
    drawModel(pdf, text, leftModel, imageOf(images, modelA));
    drawModel(pdf, text, rightModel, imageOf(images, modelB));
    const gridTop = top + model.h + 8;
    const rowH = (CONTENT_BOTTOM - gridTop) / 3;
    const cardW = 36;
    const cardH = Math.min(36, rowH - 6);
    const colX = [PAGE_W / 2 - cardW - 8, PAGE_W / 2 + 8];
    cards.forEach((animal, index) => {
      const col = index % 2;
      const row = Math.floor(index / 2);
      const box = {
        x: colX[col] ?? 80,
        y: gridTop + row * rowH + (rowH - cardH) / 2,
        w: cardW,
        h: cardH,
      };
      frame(pdf, box, false);
      drawPhoto(pdf, imageOf(images, animal), box.x + 1.5, box.y + 1.5, box.w - 3, box.h - 3);
      if (variant !== "corrige") return;
      const target = animal.id === modelA.id ? leftModel : rightModel;
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.45);
      pdf.line(box.x + box.w / 2, box.y, target.x + target.w / 2, target.y + target.h);
    });
  });
  return { label, ...pair };
}

function drawModel(pdf: jsPDF, text: PdfText, box: Box, data: string) {
  frame(pdf, box, true);
  drawPhoto(pdf, data, box.x + 2, box.y + 1.5, box.w - 4, box.h - 12);
  text.set("regular");
  text.size(9);
  text.color(MUTED);
  text.draw("Modèle", box.x + box.w / 2, box.y + box.h - 4.2, {
    align: "center",
    baseline: "middle",
  });
}

function shadowSheet(
  targets: readonly VocabWord[],
  pool: readonly VocabWord[],
  images: Record<string, string>,
  shadows: Record<string, string>,
  seed: number,
  label: string,
): PsExtraSheet {
  const rng = createRng(seed);
  const rows = targets.map((target) => {
    const [first, second] = decoysFor(target, pool, rng);
    const options = shuffle([target, first, second], rng);
    return { target, options };
  });
  const firstSlot = rows[0]?.options.findIndex((word) => word.id === rows[0]?.target.id) ?? -1;
  const aligned =
    firstSlot >= 0 &&
    rows.every((row) => row.options.findIndex((word) => word.id === row.target.id) === firstSlot);
  if (aligned && rows[0] && rows[0].options.length > 1) {
    const other = firstSlot === 0 ? 1 : 0;
    const current = rows[0].options[firstSlot];
    const next = rows[0].options[other];
    if (current && next) {
      rows[0].options[firstSlot] = next;
      rows[0].options[other] = current;
    }
  }
  const pair = sheetPair((pdf, text, variant) => {
    const top = heading(
      pdf,
      text,
      "Ombres",
      variant === "corrige"
        ? "L'ombre de la même forme est entourée."
        : "Entoure l'ombre qui a la même forme.",
      variant,
    );
    const rowH = (CONTENT_BOTTOM - top) / rows.length;
    const photo = { w: 42, h: Math.min(42, rowH - 8) };
    const optionW = 34;
    const optionH = Math.min(36, rowH - 8);
    const gap = 5;
    rows.forEach((row, index) => {
      const y = top + index * rowH;
      const photoBox = {
        x: 16,
        y: y + (rowH - photo.h) / 2,
        w: photo.w,
        h: photo.h,
      };
      frame(pdf, photoBox, false);
      drawPhoto(
        pdf,
        imageOf(images, row.target),
        photoBox.x + 1.2,
        photoBox.y + 1.2,
        photoBox.w - 2.4,
        photoBox.h - 2.4,
      );
      const startX = 74;
      row.options.forEach((option, optionIndex) => {
        const box = {
          x: startX + optionIndex * (optionW + gap),
          y: y + (rowH - optionH) / 2,
          w: optionW,
          h: optionH,
        };
        frame(pdf, box, false);
        drawPhoto(
          pdf,
          shadowOf(option, shadows),
          box.x + 1.2,
          box.y + 1.2,
          box.w - 2.4,
          box.h - 2.4,
        );
        if (variant === "corrige" && option.id === row.target.id) markOval(pdf, box);
      });
    });
  });
  return { label, ...pair };
}

function shadowOf(word: VocabWord, shadows: Record<string, string>): string {
  const shadow = shadows[word.imageUrl];
  if (!shadow) throw new Error(`Ombre absente pour ${word.label}.`);
  return shadow;
}

function decoysFor(
  target: VocabWord,
  pool: readonly VocabWord[],
  rng: Rng,
): [VocabWord, VocabWord] {
  const others = pool.filter((word) => word.id !== target.id);
  const preferred = others.filter((word) => familyOf(word.id) !== familyOf(target.id));
  const source = preferred.length >= 2 ? preferred : others;
  const picked = shuffle(source, rng);
  const first = picked[0];
  const second = picked[1];
  if (!first || !second) throw new Error("Pas assez d'ombres différentes.");
  return [first, second];
}

function familyOf(id: string): string {
  if (id.includes("poule") || id.includes("coq") || id.includes("poussin")) return "poule";
  if (id.includes("vache") || id.includes("veau") || id.includes("taureau")) return "vache";
  if (id.includes("chat")) return "chat";
  if (id.includes("chien") || id.includes("chiot")) return "chien";
  return id;
}

// Couloir large, un seul chemin de (0,0) à (3,4), trois impasses courtes.
const MAZE_COLS = 4;
const MAZE_ROWS = 5;
const MAZE_OPEN: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 0, 1, 0],
  [1, 0, 2, 0],
  [2, 0, 3, 0],
  [3, 0, 3, 1],
  [1, 0, 1, 1],
  [1, 1, 0, 1],
  [2, 0, 2, 1],
  [2, 1, 2, 2],
  [2, 2, 1, 2],
  [1, 2, 0, 2],
  [1, 2, 1, 3],
  [1, 3, 2, 3],
  [2, 3, 3, 3],
  [3, 3, 3, 2],
  [0, 2, 0, 3],
  [0, 3, 0, 4],
  [0, 4, 1, 4],
  [1, 4, 2, 4],
  [2, 4, 3, 4],
];
const MAZE_PATH: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [1, 0],
  [2, 0],
  [2, 1],
  [2, 2],
  [1, 2],
  [0, 2],
  [0, 3],
  [0, 4],
  [1, 4],
  [2, 4],
  [3, 4],
];

function mazeSheet(animal: VocabWord, images: Record<string, string>, label: string): PsExtraSheet {
  const data = imageOf(images, animal);
  const open = new Set(MAZE_OPEN.map(([c1, r1, c2, r2]) => edgeKey(c1, r1, c2, r2)));
  const pair = sheetPair((pdf, text, variant) => {
    const top = heading(
      pdf,
      text,
      "Labyrinthe",
      variant === "corrige"
        ? "Le chemin entre les deux animaux est repassé."
        : "Repasse le chemin entre les deux animaux.",
      variant,
    );
    const cell = Math.min(
      40,
      168 / MAZE_COLS,
      Math.max(28, (CONTENT_BOTTOM - top - 2) / MAZE_ROWS),
    );
    const originX = (PAGE_W - MAZE_COLS * cell) / 2;
    const originY = top + 2;
    pdf.setDrawColor(...INK);
    pdf.setLineWidth(1.25);
    pdf.setLineCap("square");
    pdf.setLineJoin("miter");
    for (let row = 0; row < MAZE_ROWS; row += 1) {
      for (let col = 0; col < MAZE_COLS; col += 1) {
        const x = originX + col * cell;
        const y = originY + row * cell;
        if (row === 0 || !open.has(edgeKey(col, row, col, row - 1))) {
          pdf.line(x, y, x + cell, y);
        }
        if (col === 0 || !open.has(edgeKey(col, row, col - 1, row))) {
          pdf.line(x, y, x, y + cell);
        }
        if (row === MAZE_ROWS - 1) pdf.line(x, y + cell, x + cell, y + cell);
        if (col === MAZE_COLS - 1) pdf.line(x + cell, y, x + cell, y + cell);
      }
    }
    if (variant === "corrige") {
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.9);
      pdf.setLineCap("round");
      for (let index = 1; index < MAZE_PATH.length; index += 1) {
        const previous = MAZE_PATH[index - 1];
        const current = MAZE_PATH[index];
        if (!previous || !current) continue;
        pdf.line(
          originX + previous[0] * cell + cell / 2,
          originY + previous[1] * cell + cell / 2,
          originX + current[0] * cell + cell / 2,
          originY + current[1] * cell + cell / 2,
        );
      }
    }
    const pad = cell * 0.16;
    for (const [col, row] of [
      [0, 0],
      [3, 4],
    ] as const) {
      drawPhoto(
        pdf,
        data,
        originX + col * cell + pad,
        originY + row * cell + pad,
        cell - pad * 2,
        cell - pad * 2,
      );
    }
  });
  return { label, ...pair };
}

function edgeKey(c1: number, r1: number, c2: number, r2: number): string {
  if (r1 < r2 || (r1 === r2 && c1 <= c2)) return `${c1},${r1}:${c2},${r2}`;
  return `${c2},${r2}:${c1},${r1}`;
}

async function toSilhouette(dataUrl: string): Promise<string> {
  const marker = ";base64,";
  const start = dataUrl.indexOf(marker);
  if (start < 0) throw new Error("Image illisible pour l'ombre.");
  const input = Buffer.from(dataUrl.slice(start + marker.length), "base64");
  const { data, info } = await sharp(input)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(info.width * info.height * 4);
  for (let index = 0; index < info.width * info.height; index += 1) {
    const offset = index * info.channels;
    const red = data[offset] ?? 255;
    const green = data[offset + 1] ?? 255;
    const blue = data[offset + 2] ?? 255;
    const alpha = data[offset + 3] ?? 255;
    const ink = alpha > 16 && (red < 245 || green < 245 || blue < 245);
    const target = index * 4;
    if (ink) {
      out[target] = INK[0];
      out[target + 1] = INK[1];
      out[target + 2] = INK[2];
      out[target + 3] = 255;
    } else {
      out[target] = 255;
      out[target + 1] = 255;
      out[target + 2] = 255;
      out[target + 3] = 255;
    }
  }
  const png = await sharp(out, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .png()
    .toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}
