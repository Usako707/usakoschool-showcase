import type { jsPDF } from "jspdf";

import { drawingFromPixelSecret } from "@/lib/coloriages/pixel-secret";
import { generateMysterySheet } from "@/lib/coloriages/generate";
import { buildMysteryPdf } from "@/lib/coloriages/pdf";
import type { MysterySheet, SheetCell } from "@/lib/coloriages/types";
import { createRng, shuffle } from "@/lib/coloriages/rng";
import { INK, type PdfText } from "@/lib/fiches/pdf-kit";
import { paintPracticeRow } from "@/lib/packs/etsy/trace-font";
import {
  colorPage,
  countPage,
  linkPage,
  unalignAnswers,
  type CountWord,
  type NumberTone,
} from "@/lib/packs/etsy/number-pack";
import { drawPhoto, openPackSheet, sheetPair, type SheetVariant } from "@/lib/packs/etsy/worksheet";
import { buildVocabPdf } from "@/lib/vocabulaire/pdf";
import { atelierFicheEntitlements } from "@/lib/fiches/access";
import { generateVocabSheet } from "@/lib/vocabulaire/generate";
import { formatWord } from "@/lib/vocabulaire/script";
import type { VocabWord } from "@/lib/vocabulaire/types";

export type NoelSheet = {
  label: string;
  group: "nombres" | "graphisme" | "vocab" | "lettres" | "coloriage";
  student: Uint8Array;
  answer: Uint8Array;
};

const TRACE: [number, number, number] = [150, 156, 172];
const BANNED = new Set(["noel", "etoile", "pere"]);

const TREE = [
  "................",
  "......jj........",
  ".....jjjj.......",
  "......vv........",
  ".....vvvv.......",
  "....vvvvvv......",
  "...vvvvvvvv.....",
  "..vvvrvvvvvv....",
  "..vvvvvvvrvv....",
  ".vvvvvvvvvvvv...",
  ".vvrvvvvvvvvv...",
  "..vvvvvvvvvvvv..",
  ".vvvvvrvvvvvv...",
  "..vvvvvvvvvv....",
  "...vvvvvvvv.....",
  ".....mmmm.......",
  ".....mmmm.......",
  "................",
];

const GIFT = [
  "........................................",
  "........................................",
  "........................................",
  "........................................",
  "........................................",
  ".....jjjjjjjjj............jjjjjjjjj.....",
  "...jjjjjjjjjjjjj........jjjjjjjjjjjjj...",
  "..jjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjj..",
  "..jjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjj..",
  "...jjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjj...",
  "....jjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjj....",
  "...rrrrrrrrrrrrjjjjjjjjjjrrrrrrrrrrrr...",
  "...rrrrrrrrrrjjjrrjjjjrrjjjrrrrrrrrrr...",
  "...rrrrrrrrjjjrrrrjjjjrrrrjjjrrrrrrrr...",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....jjjjjjjjjjjjjjjjjjjjjjjjjjjjjj.....",
  ".....jjjjjjjjjjjjjjjjjjjjjjjjjjjjjj.....",
  ".....jjjjjjjjjjjjjjjjjjjjjjjjjjjjjj.....",
  ".....jjjjjjjjjjjjjjjjjjjjjjjjjjjjjj.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  ".....rrrrrrrrrrrrrjjjjrrrrrrrrrrrrr.....",
  "........................................",
  "........................................",
];

const COLOR_INDEX: Record<string, number> = { ".": 1, v: 2, m: 3, r: 4, j: 5 };

function footer(levelLabel: string): string {
  return `Usako School · ${levelLabel}`;
}

function assertChildWords(words: readonly VocabWord[]): void {
  for (const word of words) {
    if (!/^[a-z]+$/.test(word.label) || BANNED.has(word.label)) {
      throw new Error(`Mot interdit pour la maternelle: ${word.label}`);
    }
    const shown = formatWord(word.label, "capitales");
    if (!/^[A-Z]+$/.test(shown)) {
      throw new Error(`Le mot ${word.label} garde un accent en capitales.`);
    }
  }
}

function counted(word: CountWord, counts: number[]): Array<{ count: number; word: CountWord }> {
  return counts.map((count) => ({ count, word }));
}

function chunk(letters: string[], size: number): string[][] {
  const rows: string[][] = [];
  for (let index = 0; index < letters.length; index += size) {
    rows.push(letters.slice(index, index + size));
  }
  return rows;
}

function strokeOpen(pdf: jsPDF, points: Array<[number, number]>, variant: SheetVariant) {
  if (points.length < 2) return;
  const [start, ...rest] = points;
  const relative: Array<[number, number]> = [];
  let previousX = start[0];
  let previousY = start[1];
  for (const [x, y] of rest) {
    relative.push([x - previousX, y - previousY]);
    previousX = x;
    previousY = y;
  }
  pdf.setDrawColor(...(variant === "corrige" ? INK : TRACE));
  pdf.setLineWidth(variant === "corrige" ? 1.2 : 1.05);
  pdf.setLineDashPattern(variant === "corrige" ? [] : [1.2, 2.4], 0);
  pdf.lines(relative, start[0], start[1], [1, 1], "S", false);
  pdf.setLineDashPattern([], 0);
  pdf.setFillColor(...INK);
  pdf.circle(start[0], start[1], 1.15, "F");
}

function wave(x: number, y: number, width: number, amplitude: number, cycles: number) {
  const points: Array<[number, number]> = [];
  const steps = Math.max(8, Math.round(width / 2));
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    points.push([x + t * width, y + Math.sin(t * cycles * Math.PI * 2) * amplitude]);
  }
  return points;
}

function zigzag(x: number, y: number, width: number, amplitude: number, teeth: number) {
  const points: Array<[number, number]> = [[x, y]];
  const step = width / teeth;
  for (let index = 0; index < teeth; index += 1) {
    const mid = x + step * index + step / 2;
    points.push([mid, y + (index % 2 === 0 ? amplitude : -amplitude)]);
    points.push([x + step * (index + 1), y]);
  }
  return points;
}

function loop(cx: number, cy: number, radius: number) {
  const points: Array<[number, number]> = [];
  const samples = 28;
  for (let index = 0; index <= samples; index += 1) {
    const angle = -Math.PI / 2 + (index / samples) * Math.PI * 2;
    points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]);
  }
  return points;
}

function snowflake(cx: number, cy: number, radius: number) {
  const arms: Array<Array<[number, number]>> = [];
  for (let index = 0; index < 6; index += 1) {
    const angle = -Math.PI / 2 + (index / 6) * Math.PI * 2;
    const tipX = cx + Math.cos(angle) * radius;
    const tipY = cy + Math.sin(angle) * radius;
    arms.push([
      [cx, cy],
      [tipX, tipY],
    ]);
    const branch = radius * 0.28;
    const jointX = cx + Math.cos(angle) * radius * 0.62;
    const jointY = cy + Math.sin(angle) * radius * 0.62;
    for (const turn of [angle + 0.65, angle - 0.65]) {
      arms.push([
        [jointX, jointY],
        [jointX + Math.cos(turn) * branch, jointY + Math.sin(turn) * branch],
      ]);
    }
  }
  return arms;
}

function gesturePage(
  label: string,
  title: string,
  levelLabel: string,
  studentLine: string,
  paint: (pdf: jsPDF, variant: SheetVariant, top: number) => void,
): NoelSheet {
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      title,
      levelLabel,
      variant === "corrige" ? "Le trait continu montre le geste." : studentLine,
    );
    paint(pdf, variant, top);
  }, footer(levelLabel));
  return { label, group: "graphisme", ...pair };
}

function traceWordPage(word: string, levelLabel: string): NoelSheet {
  const letters = word.split("");
  const rows = chunk(letters, 3);
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "Tracer",
      levelLabel,
      variant === "corrige"
        ? "Modèle : les lettres sont repassées, puis écrites sur la ligne."
        : "Repasse entre les pointillés, dans le sens de la flèche. Écris la lettre sur la ligne.",
    );
    text.set("bold");
    text.size(18);
    text.color(INK);
    text.draw(word, 105, top + 5, { align: "center", baseline: "middle" });
    const rowTop = top + 12;
    const rowH = (268 - rowTop) / rows.length;
    rows.forEach((row, index) => {
      paintPracticeRow(pdf, text, row, 12, rowTop + index * rowH, 186, rowH - 2, variant);
    });
  }, footer(levelLabel));
  return { label: `Tracer, ${word}`, group: "lettres", ...pair };
}

function choicesFor(letter: string, rng: () => number): string[] {
  const pool = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").filter((item) => item !== letter);
  return shuffle([letter, ...shuffle(pool, rng).slice(0, 2)], rng);
}

function firstLetterPage(
  items: Array<{ letter: string; imageUrl: string }>,
  images: Record<string, string>,
  levelLabel: string,
  seed: number,
): NoelSheet {
  const rng = createRng(seed);
  const cards = items.map((item) => ({ ...item, choices: choicesFor(item.letter, rng) }));
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "La première lettre",
      levelLabel,
      variant === "corrige"
        ? "La lettre entourée est la première lettre du mot."
        : "Regarde l'image. Entoure la première lettre du mot.",
    );
    const gapX = 6;
    const gapY = 5;
    const cardW = (182 - gapX) / 2;
    const cardH = (268 - top) / 2 - gapY;
    cards.forEach((item, index) => {
      const column = index % 2;
      const row = Math.floor(index / 2);
      const x = 14 + column * (cardW + gapX);
      const y = top + row * (cardH + gapY);
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.3);
      pdf.roundedRect(x, y, cardW, cardH, 2, 2, "S");
      drawPhoto(pdf, images[item.imageUrl], x + 4, y + 3, cardW - 8, cardH - 28);
      item.choices.forEach((letter, choice) => {
        const cx = x + 16 + choice * ((cardW - 24) / 2);
        const cy = y + cardH - 12;
        text.set("bold");
        text.size(18);
        text.color(INK);
        text.draw(letter, cx, cy, { align: "center", baseline: "middle" });
        if (variant === "corrige" && letter === item.letter) {
          pdf.setDrawColor(...INK);
          pdf.setLineWidth(0.6);
          pdf.ellipse(cx, cy, 7.5, 6.2, "S");
        }
      });
    });
  }, footer(levelLabel));
  return { label: "Première lettre", group: "lettres", ...pair };
}

function vocabPage(
  words: VocabWord[],
  templateId: string,
  label: string,
  themeLabel: string,
  images: Record<string, string>,
  seed: number,
): NoelSheet {
  const sheet = generateVocabSheet({
    templateId,
    themeId: "noel",
    script: "capitales",
    seed,
    words: words.map((word) => ({ id: word.id, label: word.label })),
    // Pack généré par l'admin : tous les modèles sont autorisés.
    entitlements: atelierFicheEntitlements(true),
  });
  sheet.themeTitle = themeLabel;
  if (sheet.mode === "relier") {
    const byId = new Map(sheet.labels.map((label) => [label.cardId, label]));
    const placed = unalignAnswers(
      sheet.labels.map((label) => label.cardId),
      sheet.cards.map((card) => card.id),
    );
    sheet.labels = placed.map((id) => {
      const label = byId.get(id);
      if (!label) throw new Error("Étiquette manquante.");
      return label;
    });
  }
  for (const card of sheet.cards) {
    if (!/^[A-Z]+$/.test(card.formatted)) {
      throw new Error(`Mot affiché avec un accent: ${card.formatted}`);
    }
  }
  return {
    label,
    group: "vocab",
    student: new Uint8Array(buildVocabPdf(sheet, "eleve", images)),
    answer: new Uint8Array(buildVocabPdf(sheet, "corrige", images)),
  };
}

function drawingFrom(
  id: string,
  title: string,
  rows: string[],
): ReturnType<typeof drawingFromPixelSecret> {
  const cols = rows[0]?.length ?? 0;
  if (rows.length < 8 || cols < 8) throw new Error(`${id}: grille trop petite.`);
  const grid = rows.flatMap((row) => {
    if (row.length !== cols) throw new Error(`${id}: ligne de ${row.length} cases.`);
    return [...row].map((sign) => {
      const index = COLOR_INDEX[sign];
      if (index === undefined) throw new Error(`${id}: signe inconnu.`);
      return index;
    });
  });
  return drawingFromPixelSecret({
    id,
    title,
    rows: rows.length,
    cols,
    grid,
    palette: {
      "1": "#FFFFFF",
      "2": "#3AAA5A",
      "3": "#8B5A2B",
      "4": "#E23D3D",
      "5": "#F6C431",
    },
    names: { "1": "blanc", "2": "vert", "3": "marron", "4": "rouge", "5": "jaune" },
    access: "free",
  });
}

function clearAnchor(cell: SheetCell): void {
  cell.anchor = false;
  cell.label = "";
  cell.labelLines = [];
  cell.symbol = null;
  cell.operation = null;
  cell.spanW = 1;
  cell.spanH = 1;
  cell.boxLeft = 0;
  cell.boxUp = 0;
}

/**
 * The 6-by-6 split leaves a one-cell column of numbers on the box edge,
 * another against the vertical ribbon, and a tiny 2 on the bow tip.
 * Those strips join the neighbouring zone, which already has a number.
 * The right lid tip keeps a 1, moved into the middle of the lid.
 */
function relaxGiftNumbers(sheet: MysterySheet): void {
  const at = (row: number, col: number) =>
    sheet.cells.find((cell) => cell.row === row && cell.col === col);
  const yellow = at(20, 19)?.colorKey;
  const red = at(20, 10)?.colorKey;
  if (!yellow || !red) return;

  const neighbor = (cells: SheetCell[], dir: -1 | 1): number | null => {
    const score = new Map<number, number>();
    const color = cells[0]?.colorKey;
    for (const cell of cells) {
      const other = at(cell.row, cell.col + dir);
      if (!other || other.role !== "paint" || other.colorKey !== color) continue;
      if (other.zoneId === cell.zoneId) continue;
      score.set(other.zoneId, (score.get(other.zoneId) ?? 0) + 1);
    }
    let best: number | null = null;
    let bestScore = 0;
    for (const [id, count] of score) {
      if (count > bestScore) {
        best = id;
        bestScore = count;
      }
    }
    return best;
  };

  const groupsOf = () => {
    const groups = new Map<number, SheetCell[]>();
    for (const cell of sheet.cells) {
      if (cell.role !== "paint") continue;
      const list = groups.get(cell.zoneId) ?? [];
      list.push(cell);
      groups.set(cell.zoneId, list);
    }
    return groups;
  };

  let guard = 24;
  while (guard > 0) {
    guard -= 1;
    let merged = false;
    for (const [id, cells] of groupsOf()) {
      const cols = cells.map((cell) => cell.col);
      const rows = cells.map((cell) => cell.row);
      const minC = Math.min(...cols);
      const maxC = Math.max(...cols);
      const minR = Math.min(...rows);
      const maxR = Math.max(...rows);
      const color = cells[0]?.colorKey;
      const leftEdge = maxC === minC && minC === 5 && minR >= 14;
      const besideRibbon = color === red && minC >= 22 && maxC <= 23;
      const bowTip = color === yellow && minC >= 36 && cells.length <= 8 && maxR <= 10;
      const ribbonEnd = color === yellow && maxC === minC && cells.length <= 6;
      if (!leftEdge && !besideRibbon && !bowTip && !ribbonEnd) continue;
      const into = neighbor(cells, bowTip ? -1 : 1);
      if (into === null) continue;
      for (const cell of cells) {
        cell.zoneId = into;
        if (cell.anchor) clearAnchor(cell);
      }
      merged = true;
      break;
    }
    if (!merged) break;
  }

  const lid = sheet.cells.filter(
    (cell) =>
      cell.role === "paint" &&
      cell.colorKey === red &&
      cell.row >= 11 &&
      cell.row <= 13 &&
      cell.col >= 24 &&
      cell.col <= 34,
  );
  if (lid.length === 0) return;
  const zone = lid[0]?.zoneId;
  const lidCells = lid.filter((cell) => cell.zoneId === zone);
  const tip = sheet.cells.find(
    (cell) => cell.anchor && cell.colorKey === red && cell.col >= 35 && cell.row <= 13,
  );
  if (tip && tip.zoneId !== zone) {
    const from = tip.zoneId;
    for (const cell of sheet.cells) {
      if (cell.zoneId !== from) continue;
      cell.zoneId = zone;
      if (cell.anchor) clearAnchor(cell);
    }
  }
  const meanCol = lidCells.reduce((sum, cell) => sum + cell.col, 0) / lidCells.length;
  const meanRow = lidCells.reduce((sum, cell) => sum + cell.row, 0) / lidCells.length;
  let seat = lidCells[0];
  let best = Number.POSITIVE_INFINITY;
  for (const cell of lidCells) {
    const distance = (cell.col - meanCol) ** 2 + (cell.row - meanRow) ** 2;
    if (distance < best) {
      best = distance;
      seat = cell;
    }
  }
  if (!seat) return;
  for (const cell of sheet.cells) {
    if (cell.zoneId !== zone || !cell.anchor) continue;
    if (cell !== seat) clearAnchor(cell);
  }
  const label = "1";
  seat.anchor = true;
  seat.label = label;
  seat.labelLines = [label];
  seat.spanW = 5;
  seat.spanH = 3;
  seat.boxLeft = 2;
  seat.boxUp = 1;

  for (const cells of groupsOf().values()) {
    if (!cells.some((cell) => cell.anchor && cell.label)) {
      throw new Error("Une zone du cadeau n'a plus de chiffre.");
    }
  }
}

function coloringPage(rows: string[], id: string, title: string, levelLabel: string, seed: number) {
  const drawing = drawingFrom(id, title, rows);
  const sheet = generateMysterySheet({
    drawing,
    levelId: "MS",
    promptKind: "number",
    seed,
    simplify: "regions",
    cellSize: "l",
  });
  if (id === "cadeau-noel") relaxGiftNumbers(sheet);
  return {
    label: `Coloriage, ${title}`,
    group: "coloriage" as const,
    student: new Uint8Array(buildMysteryPdf(drawing, sheet, "eleve", levelLabel)),
    answer: new Uint8Array(buildMysteryPdf(drawing, sheet, "corrige", levelLabel)),
  };
}

function takeOne(words: VocabWord[], id: string): VocabWord {
  const found = words.find((word) => word.id === id);
  if (!found) throw new Error(`Mot manquant: ${id}`);
  return found;
}

function take(words: VocabWord[], ids: string[]): VocabWord[] {
  return ids.map((id) => takeOne(words, id));
}

function asCount(word: VocabWord): CountWord {
  return { label: word.label, imageUrl: word.imageUrl };
}

export function buildNoelSheets(
  words: VocabWord[],
  images: Record<string, string>,
  seed: number,
  levelLabel: string,
): NoelSheet[] {
  assertChildWords(words);
  const tone: NumberTone = { levelLabel, max: 10 };
  const boule = asCount(takeOne(words, "noel-boule"));
  const cadeau = asCount(takeOne(words, "noel-cadeau"));
  const quantity = (built: {
    label: string;
    student: Uint8Array;
    answer: Uint8Array;
  }): NoelSheet => ({ ...built, group: "nombres" });

  const letters = [
    { id: "noel-sapin", letter: "S" },
    { id: "noel-cadeau", letter: "C" },
    { id: "noel-boule", letter: "B" },
    { id: "noel-lutin", letter: "L" },
  ].map((item) => {
    const word = takeOne(words, item.id);
    if (formatWord(word.label, "capitales")[0] !== item.letter) {
      throw new Error(`La première lettre de ${word.label} n'est pas ${item.letter}.`);
    }
    return { letter: item.letter, imageUrl: word.imageUrl };
  });

  return [
    quantity(
      countPage(counted(boule, [1, 2, 3]), images, "Compter les boules, 1 à 3", seed + 1, tone),
    ),
    quantity(
      countPage(counted(boule, [4, 5, 6]), images, "Compter les boules, 4 à 6", seed + 2, tone),
    ),
    quantity(
      countPage(counted(cadeau, [7, 8, 9]), images, "Compter les cadeaux, 7 à 9", seed + 3, tone),
    ),
    quantity(
      linkPage([1, 2, 3, 4, 5], [boule], images, "Relier les boules, 1 à 5", seed + 4, tone, true),
    ),
    quantity(
      linkPage(
        [6, 8, 10],
        [cadeau],
        images,
        "Relier les cadeaux, 6, 8 et 10",
        seed + 5,
        tone,
        true,
      ),
    ),
    quantity(colorPage(counted(boule, [4, 8]), images, "Colorier les boules, 4 et 8", tone)),
    quantity(colorPage(counted(cadeau, [5, 10]), images, "Colorier les cadeaux, 5 et 10", tone)),
    gesturePage(
      "Guirlandes, lignes",
      "Guirlandes",
      levelLabel,
      "Repasse les guirlandes sur les pointillés.",
      (pdf, variant, top) => {
        const rows = 5;
        const band = (268 - top) / rows;
        for (let index = 0; index < rows; index += 1) {
          strokeOpen(pdf, wave(18, top + band * index + band / 2, 174, 5.5, 2), variant);
        }
      },
    ),
    gesturePage(
      "Guirlandes, boucles",
      "Boucles",
      levelLabel,
      "Repasse les boucles sur les pointillés.",
      (pdf, variant, top) => {
        const rows = 4;
        const band = (268 - top) / rows;
        const radius = Math.min(12, band * 0.34);
        for (let row = 0; row < rows; row += 1) {
          const y = top + band * row + band / 2;
          for (let index = 0; index < 6; index += 1) {
            strokeOpen(pdf, loop(28 + index * 28, y, radius), variant);
          }
        }
      },
    ),
    gesturePage(
      "Rubans, zigzags",
      "Rubans",
      levelLabel,
      "Repasse les rubans en zigzag sur les pointillés.",
      (pdf, variant, top) => {
        const rows = 5;
        const band = (268 - top) / rows;
        for (let index = 0; index < rows; index += 1) {
          strokeOpen(pdf, zigzag(18, top + band * index + band / 2, 174, 7, 8), variant);
        }
      },
    ),
    gesturePage(
      "Flocons",
      "Flocons",
      levelLabel,
      "Repasse les flocons sur les pointillés.",
      (pdf, variant, top) => {
        const band = (268 - top) / 2;
        const radius = Math.min(30, band * 0.36);
        const centers: Array<[number, number]> = [
          [58, top + band * 0.5],
          [152, top + band * 0.5],
          [58, top + band * 1.5],
          [152, top + band * 1.5],
        ];
        for (const [cx, cy] of centers) {
          for (const arm of snowflake(cx, cy, radius)) strokeOpen(pdf, arm, variant);
        }
      },
    ),
    vocabPage(
      take(words, ["noel-sapin", "noel-cadeau", "noel-boule", "noel-lutin"]),
      "relier-image-mot",
      "Relier, SAPIN à LUTIN",
      "Noël",
      images,
      seed + 11,
    ),
    vocabPage(
      take(words, ["noel-renne", "noel-bonnet", "noel-neige", "noel-bougie"]),
      "relier-image-mot",
      "Relier, RENNE à BOUGIE",
      "Noël",
      images,
      seed + 12,
    ),
    vocabPage(
      take(words, ["noel-sapin", "noel-cadeau", "noel-boule", "noel-lutin"]),
      "ecrire-le-mot",
      "Écrire, capitales",
      "Noël",
      images,
      seed + 13,
    ),
    vocabPage(
      take(words, ["noel-cloche", "noel-houx", "noel-flocon", "noel-ruban"]),
      "etiquettes-a-decouper",
      "Étiquettes, capitales",
      "Noël",
      images,
      seed + 14,
    ),
    traceWordPage("SAPIN", levelLabel),
    traceWordPage("CADEAU", levelLabel),
    firstLetterPage(letters, images, levelLabel, seed + 15),
    coloringPage(TREE, "sapin-noel", "Le sapin", levelLabel, seed + 16),
    coloringPage(GIFT, "cadeau-noel", "Le cadeau", levelLabel, seed + 17),
  ];
}
