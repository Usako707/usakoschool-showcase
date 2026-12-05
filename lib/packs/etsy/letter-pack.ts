import { createRng, shuffle } from "@/lib/coloriages/rng";
import { INK, MUTED } from "@/lib/fiches/pdf-kit";
import { paintPracticeRow } from "@/lib/packs/etsy/trace-font";
import { drawPhoto, openPackSheet, sheetPair } from "@/lib/packs/etsy/worksheet";

export const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

// Objets et animaux dont le mot français est évident. Pas de personne, ni de corps.
export const LETTER_PICTURES: readonly { letter: string; id: string }[] = [
  { letter: "A", id: "vehicules-avion" },
  { letter: "B", id: "vehicules-bus" },
  { letter: "C", id: "animaux-chat" },
  { letter: "F", id: "vehicules-fusee" },
  { letter: "G", id: "scolaire-gomme" },
  { letter: "H", id: "vehicules-helicoptere" },
  { letter: "M", id: "vehicules-moto" },
  { letter: "N", id: "meteo-nuage" },
  { letter: "O", id: "animaux-oiseau" },
  { letter: "P", id: "animaux-poule" },
  { letter: "R", id: "legumes-radis" },
  { letter: "S", id: "meteo-soleil" },
  { letter: "T", id: "legumes-tomate" },
  { letter: "V", id: "animaux-vache" },
];

export type PictureWord = {
  letter: string;
  label: string;
  imageUrl: string;
};

export type BuiltSheet = {
  label: string;
  group: "lettres";
  student: Uint8Array;
  answer: Uint8Array;
};

function chunk(letters: string[], size: number): string[][] {
  const rows: string[][] = [];
  for (let index = 0; index < letters.length; index += size) {
    rows.push(letters.slice(index, index + size));
  }
  return rows;
}

function tracePage(letters: string[], label: string): BuiltSheet {
  const columns = letters.length === 2 ? 2 : 3;
  const rows = chunk(letters, columns);
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "Tracer",
      "Grande section",
      variant === "corrige"
        ? "Modèle : les lettres sont repassées, puis écrites sur la ligne."
        : "Repasse entre les pointillés, dans le sens de la flèche. Écris la lettre sur la ligne.",
    );
    const rowH = (272 - top) / rows.length;
    rows.forEach((row, index) => {
      paintPracticeRow(pdf, text, row, 12, top + index * rowH, 186, rowH - 1.5, variant);
    });
  });
  return { label, group: "lettres", ...pair };
}

function matchPage(letters: string[], label: string, seed: number): BuiltSheet {
  const rng = createRng(seed);
  let right = shuffle(letters, rng);
  if (right.every((letter, index) => letter === letters[index])) {
    const swap = right[0];
    right[0] = right[1] ?? right[0];
    right[1] = swap;
  }
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "Majuscule et script",
      "Grande section",
      variant === "corrige"
        ? "Les traits relient la majuscule et la même lettre en script."
        : "Relie chaque majuscule à la même lettre en script.",
    );
    const rowH = (270 - top) / letters.length;
    const leftX = 22;
    const rightX = 132;
    const centers = letters.map((letter, index) => {
      const y = top + index * rowH + rowH / 2;
      return { letter, y, right: right[index] ?? letter };
    });
    for (const row of centers) {
      text.set("bold");
      text.size(Math.min(28, rowH * 0.72));
      text.color(INK);
      text.draw(row.letter, leftX, row.y, { align: "center", baseline: "middle" });
      text.draw((row.right ?? "").toLocaleLowerCase("fr-FR"), rightX, row.y, {
        align: "center",
        baseline: "middle",
      });
    }
    if (variant === "corrige") {
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.45);
      for (const row of centers) {
        const match = centers.find((item) => item.right === row.letter);
        if (!match) continue;
        pdf.line(leftX + 10, row.y, rightX - 10, match.y);
      }
    }
  });
  return { label, group: "lettres", ...pair };
}

function choicesFor(letter: string, rng: () => number): string[] {
  const decoys = shuffle(
    ALPHABET.filter((item) => item !== letter),
    rng,
  ).slice(0, 2);
  return shuffle([letter, ...decoys], rng);
}

function firstLetterPage(
  items: PictureWord[],
  images: Record<string, string>,
  label: string,
  seed: number,
  write: boolean,
): BuiltSheet {
  const rng = createRng(seed);
  const cards = items.map((item) => ({ ...item, choices: choicesFor(item.letter, rng) }));
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "La première lettre",
      "Grande section",
      write
        ? variant === "corrige"
          ? "La lettre écrite est la première lettre du mot."
          : "Regarde l'image. Écris la première lettre du mot, en majuscule."
        : variant === "corrige"
          ? "La lettre entourée est la première lettre du mot."
          : "Regarde l'image. Entoure la première lettre du mot.",
    );
    const columns = items.length <= 2 ? 1 : 2;
    const gapX = 6;
    const gapY = 5;
    const cardW = (182 - gapX * (columns - 1)) / columns;
    const rowCount = Math.ceil(cards.length / columns);
    const cardH = (268 - top) / rowCount - gapY;
    cards.forEach((item, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const x = 14 + column * (cardW + gapX);
      const y = top + row * (cardH + gapY);
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.3);
      pdf.roundedRect(x, y, cardW, cardH, 2, 2, "S");
      const photoH = cardH - (write ? 22 : 28);
      drawPhoto(pdf, images[item.imageUrl], x + 4, y + 3, cardW - 8, photoH);
      if (write) {
        const lineY = y + cardH - 8;
        pdf.setDrawColor(...MUTED);
        pdf.setLineWidth(0.35);
        pdf.line(x + 8, lineY, x + cardW - 8, lineY);
        if (variant === "corrige") {
          text.set("bold");
          text.size(16);
          text.color(INK);
          text.draw(item.letter, x + cardW / 2, lineY - 2, { align: "center" });
        }
        return;
      }
      item.choices.forEach((letter, choice) => {
        const cx = x + 12 + choice * ((cardW - 16) / 3);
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
  });
  return { label, group: "lettres", ...pair };
}

function circlePage(letters: string[], label: string, seed: number): BuiltSheet {
  const rng = createRng(seed);
  const rows = letters.map((letter) => {
    const pool = ALPHABET.filter((item) => item !== letter);
    const decoys = shuffle(pool, rng).slice(0, 4);
    return { letter, row: shuffle([letter, ...decoys], rng) };
  });
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "Entoure la lettre",
      "Grande section",
      variant === "corrige"
        ? "Les lettres pareilles au modèle sont entourées."
        : "Entoure toutes les lettres pareilles au modèle (dans la case de couleur).",
    );
    const rowH = (270 - top) / rows.length;
    rows.forEach((item, index) => {
      const y = top + index * rowH + rowH / 2;
      const boxH = Math.min(13, rowH - 1.2);
      const boxW = 16;
      pdf.setFillColor(186, 222, 255);
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.6);
      pdf.roundedRect(12, y - boxH / 2, boxW, boxH, 1.4, 1.4, "FD");
      text.set("bold");
      text.size(13);
      text.color(INK);
      text.draw(item.letter, 12 + boxW / 2, y, { align: "center", baseline: "middle" });
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.45);
      pdf.line(32, y - boxH / 2, 32, y + boxH / 2);
      pdf.setFillColor(...INK);
      pdf.triangle(33.2, y - 2.1, 37, y, 33.2, y + 2.1, "F");
      item.row.forEach((letter, choice) => {
        const x = 50 + choice * 28;
        text.set("bold");
        text.size(16);
        text.draw(letter, x, y, { align: "center", baseline: "middle" });
        if (variant === "corrige" && letter === item.letter) {
          pdf.setDrawColor(...INK);
          pdf.setLineWidth(0.55);
          pdf.ellipse(x, y, 6.5, 5.2, "S");
        }
      });
    });
  });
  return { label, group: "lettres", ...pair };
}

function missingPage(letters: string[], label: string, seed: number): BuiltSheet {
  const rng = createRng(seed);
  const rows: Array<{ cells: Array<{ letter: string; hidden: boolean }> }> = [];
  for (let start = 0; start + 5 <= letters.length; start += 2) {
    const slice = letters.slice(start, start + 5);
    const hole = Math.floor(rng() * slice.length);
    rows.push({
      cells: slice.map((letter, index) => ({ letter, hidden: index === hole })),
    });
  }
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "La lettre qui manque",
      "Grande section",
      variant === "corrige"
        ? "La lettre manquante est écrite dans la case."
        : "Écris la lettre qui manque pour remettre l'alphabet dans l'ordre.",
    );
    const rowH = (270 - top) / Math.max(rows.length, 1);
    rows.forEach((row, index) => {
      const y = top + index * rowH;
      row.cells.forEach((cell, choice) => {
        const x = 18 + choice * 34;
        pdf.setDrawColor(...INK);
        pdf.setLineWidth(0.35);
        pdf.roundedRect(x, y, 28, rowH - 6, 2, 2, "S");
        if (!cell.hidden || variant === "corrige") {
          text.set("bold");
          text.size(16);
          text.color(cell.hidden ? INK : MUTED);
          text.draw(cell.letter, x + 14, y + (rowH - 6) / 2, {
            align: "center",
            baseline: "middle",
          });
        }
      });
    });
  });
  return { label, group: "lettres", ...pair };
}

function stickerPage(
  items: PictureWord[],
  images: Record<string, string>,
  label: string,
  seed: number,
): BuiltSheet {
  const rng = createRng(seed);
  const tiles = shuffle(items, rng);
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "Gommettes de lettres",
      "Grande section",
      variant === "corrige"
        ? "Chaque image a sa lettre, la première du mot."
        : "Découpe les lettres en bas. Colle chaque lettre sous la bonne image.",
    );
    const columns = items.length <= 2 ? 1 : 2;
    const rows = Math.ceil(items.length / columns);
    const gap = 4;
    const cardW = (182 - gap * (columns - 1)) / columns;
    const stripBlock = 42;
    const bottom = 268;
    const usable = Math.max(40, bottom - top - stripBlock);
    const cardH = (usable - gap * (rows - 1)) / rows;
    items.forEach((item, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const x = 14 + column * (cardW + gap);
      const y = top + row * (cardH + gap);
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.3);
      pdf.roundedRect(x, y, cardW, cardH, 2, 2, "S");
      drawPhoto(pdf, images[item.imageUrl], x + 3, y + 3, cardW - 6, cardH - 32);
      const boxY = y + cardH - 22;
      pdf.setLineDashPattern([1.1, 0.8], 0);
      pdf.rect(x + cardW / 2 - 8, boxY, 16, 16, "S");
      pdf.setLineDashPattern([], 0);
      if (variant === "corrige") {
        text.set("bold");
        text.size(14);
        text.color(INK);
        text.draw(item.letter, x + cardW / 2, boxY + 8, { align: "center", baseline: "middle" });
      }
    });
    const cardsBottom = top + rows * cardH + (rows - 1) * gap;
    const stripY = cardsBottom + 8;
    text.set("regular");
    text.size(10);
    text.color(MUTED);
    text.draw("Lettres à découper", 14, stripY);
    pdf.setDrawColor(...MUTED);
    pdf.setLineDashPattern([1.4, 1], 0);
    pdf.setLineWidth(0.4);
    pdf.line(14, stripY + 3, 196, stripY + 3);
    pdf.setLineDashPattern([], 0);
    const tileW = 24;
    const tileGap = 6;
    const stripWidth = tiles.length * tileW + (tiles.length - 1) * tileGap;
    const stripX = 14 + Math.max(0, (182 - stripWidth) / 2);
    tiles.forEach((item, index) => {
      const x = stripX + index * (tileW + tileGap);
      pdf.setDrawColor(...INK);
      pdf.setLineDashPattern([1.1, 0.8], 0);
      pdf.roundedRect(x, stripY + 7, 24, 22, 2, 2, "S");
      pdf.setLineDashPattern([], 0);
      text.set("bold");
      text.size(16);
      text.color(INK);
      text.draw(item.letter, x + 12, stripY + 18, { align: "center", baseline: "middle" });
    });
  });
  return { label, group: "lettres", ...pair };
}

function picturesFor(letters: string[], pictures: PictureWord[]): PictureWord[] {
  return letters.map((letter) => {
    const found = pictures.find((item) => item.letter === letter);
    if (!found) throw new Error(`Pas d'image pour la lettre ${letter}.`);
    return found;
  });
}

export function buildLetterSheets(
  pictures: PictureWord[],
  images: Record<string, string>,
  seed: number,
): BuiltSheet[] {
  const byLetter = new Map(pictures.map((item) => [item.letter, item]));
  for (const picture of LETTER_PICTURES) {
    if (!byLetter.has(picture.letter)) {
      throw new Error(`Image manquante pour ${picture.letter}.`);
    }
  }
  const first = [
    picturesFor(["A", "B", "C", "F"], pictures),
    picturesFor(["G", "H", "M", "N"], pictures),
    picturesFor(["O", "P", "R", "S"], pictures),
    picturesFor(["T", "V"], pictures),
  ];
  return [
    tracePage("ABCDEF".split(""), "Tracer, A à F"),
    tracePage("GHIJKL".split(""), "Tracer, G à L"),
    tracePage("MNOPQR".split(""), "Tracer, M à R"),
    tracePage("STUVWX".split(""), "Tracer, S à X"),
    tracePage(["Y", "Z"], "Tracer, Y et Z"),
    matchPage("ABCDEFGHI".split(""), "Relier, A à I", seed + 1),
    matchPage("JKLMNOPQR".split(""), "Relier, J à R", seed + 2),
    matchPage("STUVWXYZ".split(""), "Relier, S à Z", seed + 3),
    firstLetterPage(first[0] ?? [], images, "Première lettre, A à F", seed + 5, false),
    firstLetterPage(first[1] ?? [], images, "Première lettre, G à N", seed + 6, false),
    firstLetterPage(first[2] ?? [], images, "Première lettre, O à S", seed + 7, false),
    firstLetterPage(first[3] ?? [], images, "Première lettre, T et V", seed + 8, false),
    circlePage(ALPHABET.slice(0, 13), "Entourer, A à M", seed + 9),
    circlePage(ALPHABET.slice(13), "Entourer, N à Z", seed + 10),
    missingPage(ALPHABET.slice(0, 13), "Lettre manquante, A à M", seed + 11),
    missingPage(ALPHABET.slice(13), "Lettre manquante, N à Z", seed + 12),
    stickerPage(first[0] ?? [], images, "Gommettes, A à F", seed + 13),
    stickerPage(first[1] ?? [], images, "Gommettes, G à N", seed + 14),
    stickerPage(first[2] ?? [], images, "Gommettes, O à S", seed + 15),
    stickerPage(first[3] ?? [], images, "Gommettes, T et V", seed + 16),
  ];
}
