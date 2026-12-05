import { createRng, shuffle } from "@/lib/fiches/rng";

export const RELIER_PER_PAGE = 4;

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN_X = 34;
const FOOTER_Y = 24;
const BODY_X = 24;
const BODY_Y = 58;
const BODY_WIDTH = 547;
const BODY_HEIGHT = 690;
const VIOLET: readonly [number, number, number] = [0.431, 0.235, 0.604];
const GOLD: readonly [number, number, number] = [0.784, 0.635, 0.365];
const INK: readonly [number, number, number] = [0.192, 0.149, 0.275];
const SOFT: readonly [number, number, number] = [0.349, 0.282, 0.463];
const WHITE: readonly [number, number, number] = [1, 1, 1];

export type RelierImage = {
  width: number;
  height: number;
  bitsPerComponent: 8;
  colorSpace: "DeviceRGB";
  filter: "DCTDecode" | "FlateDecode";
  data: Buffer;
  smask?: Buffer;
};

export type RelierItem = {
  id: string;
  label: string;
  image: RelierImage | null;
};

export type RelierHeading = {
  title: string;
  level: string;
  subject: string;
  themeLabel: string;
  statusLabel: string;
};

export type RelierPage = {
  kind: "eleve" | "corrige";
  stream: string;
  images: Array<RelierImage & { name: string }>;
};

type Rgb = readonly [number, number, number];

function toPdfSafeText(value: string) {
  return value
    .replace(/œ/g, "oe")
    .replace(/Œ/g, "OE")
    .replace(/[\r\n]+/g, " ")
    .replace(/[^\u0000-\u00FF]/g, "?")
    .replaceAll("\\", "\\\\")
    .replaceAll("(", "\\(")
    .replaceAll(")", "\\)");
}

function textCommand(
  fontAlias: "F1" | "F2" | "F3",
  size: number,
  x: number,
  y: number,
  text: string,
) {
  return `BT /${fontAlias} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${toPdfSafeText(text)}) Tj ET`;
}

function truncateText(value: string, maxChars: number) {
  if (value.length <= maxChars) {
    return value;
  }
  if (maxChars <= 3) {
    return value.slice(0, maxChars);
  }
  return `${value.slice(0, maxChars - 3)}...`;
}

function fillRect(
  commands: string[],
  x: number,
  y: number,
  width: number,
  height: number,
  rgb: Rgb,
) {
  commands.push(`q ${rgb[0]} ${rgb[1]} ${rgb[2]} rg ${x} ${y} ${width} ${height} re f Q`);
}

function strokeRect(
  commands: string[],
  x: number,
  y: number,
  width: number,
  height: number,
  lineWidth: number,
  rgb: Rgb,
) {
  commands.push(
    `q ${rgb[0]} ${rgb[1]} ${rgb[2]} RG ${lineWidth} w ${x} ${y} ${width} ${height} re S Q`,
  );
}

function strokeLine(
  commands: string[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  lineWidth: number,
  rgb: Rgb,
) {
  commands.push(
    `q ${rgb[0]} ${rgb[1]} ${rgb[2]} RG ${lineWidth} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`,
  );
}

function drawDot(commands: string[], cx: number, cy: number) {
  const radius = 3.2;
  const handle = radius * 0.5522847498;
  const n = (value: number) => value.toFixed(2);
  commands.push(
    `q ${VIOLET[0]} ${VIOLET[1]} ${VIOLET[2]} rg ${n(cx + radius)} ${n(cy)} m ${n(cx + radius)} ${n(cy + handle)} ${n(cx + handle)} ${n(cy + radius)} ${n(cx)} ${n(cy + radius)} c ${n(cx - handle)} ${n(cy + radius)} ${n(cx - radius)} ${n(cy + handle)} ${n(cx - radius)} ${n(cy)} c ${n(cx - radius)} ${n(cy - handle)} ${n(cx - handle)} ${n(cy - radius)} ${n(cx)} ${n(cy - radius)} c ${n(cx + handle)} ${n(cy - radius)} ${n(cx + radius)} ${n(cy - handle)} ${n(cx + radius)} ${n(cy)} c f Q`,
  );
}

function drawCornerTriangles(
  commands: string[],
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const size = 4.2;
  commands.push(
    `q ${GOLD[0]} ${GOLD[1]} ${GOLD[2]} rg ${x} ${y + height} m ${x + size} ${y + height} l ${x} ${y + height - size} l h f Q`,
  );
  commands.push(
    `q ${GOLD[0]} ${GOLD[1]} ${GOLD[2]} rg ${x + width} ${y + height} m ${x + width - size} ${y + height} l ${x + width} ${y + height - size} l h f Q`,
  );
  commands.push(
    `q ${GOLD[0]} ${GOLD[1]} ${GOLD[2]} rg ${x} ${y} m ${x + size} ${y} l ${x} ${y + size} l h f Q`,
  );
  commands.push(
    `q ${GOLD[0]} ${GOLD[1]} ${GOLD[2]} rg ${x + width} ${y} m ${x + width - size} ${y} l ${x + width} ${y + size} l h f Q`,
  );
}

function pageChrome(
  heading: RelierHeading,
  pageNumber: number,
  totalPages: number,
  sectionTitle: string,
  sectionHint: string,
) {
  const commands: string[] = [];
  const titleSize = 20;
  const titleY = PAGE_HEIGHT - 16 - titleSize;
  const sectionLineY = BODY_Y + BODY_HEIGHT - 40;
  fillRect(commands, 0, 0, PAGE_WIDTH, PAGE_HEIGHT, WHITE);
  fillRect(commands, BODY_X, BODY_Y, BODY_WIDTH, BODY_HEIGHT, WHITE);
  strokeRect(commands, BODY_X, BODY_Y, BODY_WIDTH, BODY_HEIGHT, 0.9, VIOLET);
  drawCornerTriangles(commands, BODY_X, BODY_Y, BODY_WIDTH, BODY_HEIGHT);
  commands.push(`${INK[0]} ${INK[1]} ${INK[2]} rg`);
  commands.push(textCommand("F2", 8.6, MARGIN_X, 828, "USAKO SCHOOL"));
  commands.push(`${SOFT[0]} ${SOFT[1]} ${SOFT[2]} rg`);
  commands.push(textCommand("F3", 10, MARGIN_X + 94, 827, "Grimoire fantasy moderne"));
  commands.push(`${VIOLET[0]} ${VIOLET[1]} ${VIOLET[2]} rg`);
  commands.push(textCommand("F2", titleSize, MARGIN_X, titleY, truncateText(heading.title, 48)));
  commands.push(`${SOFT[0]} ${SOFT[1]} ${SOFT[2]} rg`);
  commands.push(
    textCommand(
      "F1",
      9.8,
      MARGIN_X,
      titleY - 18,
      `${heading.level} · ${heading.subject} · ${heading.themeLabel}`,
    ),
  );
  commands.push(`${INK[0]} ${INK[1]} ${INK[2]} rg`);
  commands.push(
    textCommand(
      "F1",
      8.8,
      PAGE_WIDTH - MARGIN_X - 114,
      titleY + 1,
      `Statut : ${heading.statusLabel}`,
    ),
  );
  commands.push(`${VIOLET[0]} ${VIOLET[1]} ${VIOLET[2]} rg`);
  commands.push(textCommand("F2", 12.2, BODY_X + 14, sectionLineY + 9, sectionTitle));
  commands.push(`${SOFT[0]} ${SOFT[1]} ${SOFT[2]} rg`);
  commands.push(textCommand("F3", 10, BODY_X + 14, sectionLineY - 9, sectionHint));
  commands.push(`${SOFT[0]} ${SOFT[1]} ${SOFT[2]} rg`);
  commands.push(textCommand("F1", 9, 34, FOOTER_Y, "UsakoSchool - Grimoire imprimable"));
  commands.push(textCommand("F1", 9, 485, FOOTER_Y, `Page ${pageNumber}/${totalPages}`));
  return commands;
}

export function relierPageCount(itemCount: number) {
  const sheets = Math.max(1, Math.ceil(Math.max(itemCount, 1) / RELIER_PER_PAGE));
  return itemCount === 0 ? 2 : sheets * 2;
}

export function planRelierOrder(count: number, seed: number): number[] {
  const indexes = Array.from({ length: count }, (_, index) => index);
  if (count < 2) {
    return indexes;
  }
  const rng = createRng(seed);
  for (let guard = 0; guard < 12; guard += 1) {
    const next = shuffle(indexes, rng);
    if (next.every((item, index) => item !== index)) {
      return next;
    }
  }
  return [...indexes.slice(1), indexes[0]];
}

function chunkItems<T>(items: readonly T[], size: number): T[][] {
  if (items.length === 0) {
    return [[]];
  }
  const chunks: T[][] = [];
  for (let cursor = 0; cursor < items.length; cursor += size) {
    chunks.push(items.slice(cursor, cursor + size));
  }
  return chunks;
}

function drawImage(
  commands: string[],
  images: RelierPage["images"],
  image: RelierImage,
  name: string,
  x: number,
  y: number,
  box: number,
) {
  const ratio = Math.min(box / image.width, box / image.height);
  const drawWidth = Math.max(1, image.width * ratio);
  const drawHeight = Math.max(1, image.height * ratio);
  const drawX = x + (box - drawWidth) / 2;
  const drawY = y + (box - drawHeight) / 2;
  commands.push(
    `q ${drawWidth.toFixed(2)} 0 0 ${drawHeight.toFixed(2)} ${drawX.toFixed(2)} ${drawY.toFixed(2)} cm /${name} Do Q`,
  );
  images.push({ ...image, name });
}

function drawSheet(
  heading: RelierHeading,
  items: RelierItem[],
  order: number[],
  kind: "eleve" | "corrige",
  pageNumber: number,
  totalPages: number,
  sheetIndex: number,
): RelierPage {
  const title = kind === "corrige" ? "Corrigé. Relier l'image au mot" : "Relier l'image au mot";
  const hint =
    kind === "corrige"
      ? "Les traits relient chaque image à son mot."
      : "Relie chaque image au bon mot.";
  const commands = pageChrome(heading, pageNumber, totalPages, title, hint);
  const images: RelierPage["images"] = [];
  const contentX = BODY_X + 16;

  if (items.length === 0) {
    commands.push(`${VIOLET[0]} ${VIOLET[1]} ${VIOLET[2]} rg`);
    commands.push(textCommand("F2", 14, contentX, 480, "Aucun mot dans ce pack."));
    commands.push(`${SOFT[0]} ${SOFT[1]} ${SOFT[2]} rg`);
    commands.push(
      textCommand("F3", 11, contentX, 458, "Ajoute des images et des mots, puis relance le PDF."),
    );
    return { kind, stream: commands.join("\n"), images };
  }

  const rowH = 124;
  const firstTop = 640;
  const imageBox = 96;
  const leftX = contentX;
  const leftDotX = leftX + imageBox + 18;
  const rightDotX = 250;
  const wordX = rightDotX + 16;
  const centers: Array<{ left: number; right: number; wordIndex: number }> = [];

  items.forEach((item, index) => {
    const top = firstTop - index * rowH;
    const bottom = top - imageBox;
    const centerY = bottom + imageBox / 2;
    strokeRect(commands, leftX - 4, bottom - 4, imageBox + 8, imageBox + 8, 0.6, VIOLET);
    if (item.image) {
      drawImage(
        commands,
        images,
        item.image,
        `IM_REL_${sheetIndex}_${index + 1}`,
        leftX,
        bottom,
        imageBox,
      );
    } else {
      commands.push(`${SOFT[0]} ${SOFT[1]} ${SOFT[2]} rg`);
      commands.push(
        textCommand(
          "F2",
          14,
          leftX + 16,
          centerY - 4,
          truncateText(item.label, 1).toLocaleUpperCase("fr-FR"),
        ),
      );
    }
    const wordIndex = order.indexOf(index);
    const wordTop = firstTop - wordIndex * rowH;
    const wordCenter = wordTop - imageBox / 2;
    centers.push({ left: centerY, right: wordCenter, wordIndex });
  });

  order.forEach((sourceIndex, index) => {
    const centerY = firstTop - index * rowH - imageBox / 2;
    const word = items[sourceIndex]?.label ?? "";
    const wordH = 48;
    strokeRect(commands, wordX, centerY - wordH / 2, 250, wordH, 0.6, VIOLET);
    commands.push(`${INK[0]} ${INK[1]} ${INK[2]} rg`);
    commands.push(textCommand("F2", 13, wordX + 12, centerY - 4, truncateText(word, 26)));
  });

  if (kind === "corrige") {
    for (const pair of centers) {
      strokeLine(commands, leftDotX, pair.left, rightDotX, pair.right, 1.15, VIOLET);
    }
  }
  for (const pair of centers) {
    drawDot(commands, leftDotX, pair.left);
    drawDot(commands, rightDotX, pair.right);
  }

  return { kind, stream: commands.join("\n"), images };
}

export function buildRelierPages(input: {
  heading: RelierHeading;
  items: RelierItem[];
  seed: number;
  pageStart: number;
  totalPages: number;
}): RelierPage[] {
  const chunks = chunkItems(input.items, RELIER_PER_PAGE);
  const pages: RelierPage[] = [];
  chunks.forEach((chunk, chunkIndex) => {
    const order = planRelierOrder(chunk.length, input.seed + chunkIndex + 1);
    const studentPage = input.pageStart + pages.length;
    pages.push(
      drawSheet(
        input.heading,
        chunk,
        order,
        "eleve",
        studentPage,
        input.totalPages,
        chunkIndex + 1,
      ),
    );
    pages.push(
      drawSheet(
        input.heading,
        chunk,
        order,
        "corrige",
        input.pageStart + pages.length,
        input.totalPages,
        chunkIndex + 1,
      ),
    );
  });
  return pages;
}
