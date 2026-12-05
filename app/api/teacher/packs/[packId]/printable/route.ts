import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";
import { preparePrintImage } from "@/lib/images/print-image";
import { buildRelierPages, relierPageCount, type RelierHeading } from "@/lib/packs/relier-page";
import { resourceThemeLabel } from "@/lib/packs/theme-label";
import { resolveLexiconImagePath } from "@/lib/site-gallery";
import { parseIdToBigInt } from "@/lib/student-profiles";

const querySchema = z.object({
  // Ancien mode : un seul template (retro-compatibilite).
  template: z.enum(["kit", "cards", "memory", "loto", "familles"]).default("kit"),
  // Nouveau mode : composition a la carte, ex. "parts=cards,loto". Les
  // parties cochees par la maitresse. Si present, prime sur `template`.
  parts: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(120).optional(),
});

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN_X = 34;
const FOOTER_Y = 24;
const BODY_X = 24;
const BODY_Y = 58;
const BODY_WIDTH = 547;
const BODY_HEIGHT = 690;
const COLOR_VIOLET: readonly [number, number, number] = [0.431, 0.235, 0.604];
const COLOR_GOLD: readonly [number, number, number] = [0.784, 0.635, 0.365];
const COLOR_TEXT_MAIN: readonly [number, number, number] = [0.192, 0.149, 0.275];
const COLOR_TEXT_SOFT: readonly [number, number, number] = [0.349, 0.282, 0.463];
const COLOR_WHITE: readonly [number, number, number] = [1, 1, 1];

type PrintableItem = {
  id: bigint;
  label: string;
  phonetic: string | null;
  hint: string | null;
  sortOrder: number;
  imageUrl: string | null;
};

type PrintablePack = {
  id: bigint;
  slug: string;
  title: string;
  level: "Maternelle" | "CP" | "CE1" | "CE2" | "Mixte";
  subject: string;
  theme: "Fantasy" | "General";
  status: "draft" | "review" | "published" | "archived";
  createdBy: bigint;
  items: PrintableItem[];
};

type PdfImageResource = {
  name: string;
  width: number;
  height: number;
  bitsPerComponent: 8;
  colorSpace: "DeviceRGB";
  filter: "DCTDecode" | "FlateDecode";
  data: Buffer;
  smask?: Buffer;
};

type PdfPageStream = {
  stream: string;
  images: PdfImageResource[];
};

type LoadedPdfImage = {
  width: number;
  height: number;
  bitsPerComponent: 8;
  colorSpace: "DeviceRGB";
  filter: "DCTDecode" | "FlateDecode";
  data: Buffer;
  smask?: Buffer;
};

function canAccessTeacherPacks(role: "teacher" | "parent" | "admin") {
  return role === "teacher" || role === "parent" || role === "admin";
}

function canManagePack(role: "teacher" | "parent" | "admin", ownerId: bigint, currentUserId: bigint) {
  return role === "admin" || ownerId === currentUserId;
}

function packStatusLabel(status: PrintablePack["status"]) {
  if (status === "draft") {
    return "Brouillon";
  }

  if (status === "review") {
    return "Relecture";
  }

  if (status === "published") {
    return "Publié";
  }

  return "Archivé";
}

function safeFileSlug(value: string) {
  const base = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return base.slice(0, 80) || "pack";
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

// Demande des maitresses : sur les fiches, les phrases commencent par une
// majuscule et se terminent par un point. Applique aux champs "phrase"
// (indices/devinettes), PAS aux labels de mots.
function toSentenceCase(value: string) {
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (!trimmed) {
    return trimmed;
  }
  const capitalized = trimmed.charAt(0).toLocaleUpperCase("fr-FR") + trimmed.slice(1);
  return /[.!?…]$/.test(capitalized) ? capitalized : `${capitalized}.`;
}

function wrapTextToLines(value: string, maxChars: number, maxLines: number) {
  const words = value.trim().split(/\s+/).filter(Boolean);

  if (words.length === 0) {
    return [""];
  }

  const lines: string[] = [];
  let currentLine = "";

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;

    if (candidate.length <= maxChars) {
      currentLine = candidate;
      continue;
    }

    if (currentLine) {
      lines.push(currentLine);
      currentLine = "";
    }

    if (word.length <= maxChars) {
      currentLine = word;
      continue;
    }

    lines.push(truncateText(word, maxChars));
  }

  if (currentLine) {
    lines.push(currentLine);
  }

  if (lines.length <= maxLines) {
    return lines;
  }

  return [...lines.slice(0, maxLines - 1), truncateText(lines.slice(maxLines - 1).join(" "), maxChars)];
}

function wrapPhoneticToLines(value: string, maxChars: number, maxLines: number) {
  const expanded = value
    .replaceAll("/", "/ ")
    .replaceAll("-", "- ")
    .replace(/\s+/g, " ")
    .trim();

  const lines = wrapTextToLines(expanded, maxChars, maxLines);
  return lines.map((line) => line.replace(/-\s+/g, "-").replace(/\/\s+/g, "/").trim());
}

// Les polices du PDF sont declarees en /WinAnsiEncoding (Windows-1252), qui
// contient PLUS que Latin-1 : oe lie, tirets longs, vrais guillemets, points
// de suspension, euro... Ces caracteres Unicode sont mappes sur leur octet
// CP1252 (zone 0x80-0x9F) au lieu d'etre remplaces par "?".
const WINANSI_EXTRA: Record<string, string> = {
  "\u20AC": "\u0080", // euro
  "\u201A": "\u0082", // guillemet-virgule bas
  "\u0192": "\u0083", // f hameconne
  "\u201E": "\u0084", // double guillemet bas
  "\u2026": "\u0085", // points de suspension
  "\u2020": "\u0086", // obele
  "\u2021": "\u0087", // double obele
  "\u02C6": "\u0088", // accent circonflexe seul
  "\u2030": "\u0089", // pour mille
  "\u0160": "\u008A", // S caron
  "\u2039": "\u008B", // guillemet simple ouvrant
  "\u0152": "\u008C", // OE lie majuscule
  "\u017D": "\u008E", // Z caron
  "\u2018": "\u0091", // apostrophe ouvrante
  "\u2019": "\u0092", // apostrophe typographique
  "\u201C": "\u0093", // guillemet double ouvrant
  "\u201D": "\u0094", // guillemet double fermant
  "\u2022": "\u0095", // puce
  "\u2013": "\u0096", // tiret demi-cadratin
  "\u2014": "\u0097", // tiret cadratin
  "\u02DC": "\u0098", // tilde seul
  "\u2122": "\u0099", // marque TM
  "\u0161": "\u009A", // s caron
  "\u203A": "\u009B", // guillemet simple fermant
  "\u0153": "\u009C", // oe lie minuscule
  "\u017E": "\u009E", // z caron
  "\u0178": "\u009F", // Y trema majuscule
};

function toPdfSafeText(value: string) {
  return value
    .replace(/[\r\n]+/g, " ")
    .replace(/[^\u0000-\u00FF]/g, (char) => WINANSI_EXTRA[char] ?? "?")
    .replaceAll("\\", "\\\\")
    .replaceAll("(", "\\(")
    .replaceAll(")", "\\)");
}

function textCommand(fontAlias: "F1" | "F2" | "F3", size: number, x: number, y: number, text: string) {
  return `BT /${fontAlias} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${toPdfSafeText(text)}) Tj ET`;
}

function estimateTextWidth(text: string, size: number) {
  return text.length * size * 0.5;
}

function centeredTextX(text: string, size: number, boxX: number, boxWidth: number) {
  const textWidth = estimateTextWidth(text, size);
  return boxX + (boxWidth - textWidth) / 2;
}

function fillRect(
  commands: string[],
  x: number,
  y: number,
  width: number,
  height: number,
  rgb: readonly [number, number, number],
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
  rgb: readonly [number, number, number],
  dash?: [number, number],
) {
  if (dash) {
    commands.push(
      `q ${rgb[0]} ${rgb[1]} ${rgb[2]} RG ${lineWidth} w [${dash[0]} ${dash[1]}] 0 d ${x} ${y} ${width} ${height} re S [] 0 d Q`,
    );
    return;
  }

  commands.push(`q ${rgb[0]} ${rgb[1]} ${rgb[2]} RG ${lineWidth} w ${x} ${y} ${width} ${height} re S Q`);
}

function strokeLine(
  commands: string[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  lineWidth: number,
  rgb: readonly [number, number, number],
) {
  commands.push(`q ${rgb[0]} ${rgb[1]} ${rgb[2]} RG ${lineWidth} w ${x1} ${y1} m ${x2} ${y2} l S Q`);
}

function drawSparkle(
  commands: string[],
  x: number,
  y: number,
  size: number,
  rgb: readonly [number, number, number],
) {
  const diag = size * 0.72;
  commands.push(
    `q ${rgb[0]} ${rgb[1]} ${rgb[2]} RG 0.75 w ${x - size} ${y} m ${x + size} ${y} l S ${x} ${y - size} m ${x} ${y + size} l S ${x - diag} ${y - diag} m ${x + diag} ${y + diag} l S ${x - diag} ${y + diag} m ${x + diag} ${y - diag} l S Q`,
  );
}

function drawFadedRuneEmblem(commands: string[], x: number, y: number, size: number) {
  const half = size / 2;
  const arm = size * 0.9;
  commands.push(
    `q /GS_FADE gs ${COLOR_GOLD[0]} ${COLOR_GOLD[1]} ${COLOR_GOLD[2]} rg ${COLOR_VIOLET[0]} ${COLOR_VIOLET[1]} ${COLOR_VIOLET[2]} RG 0.5 w ${x} ${y + half} m ${x + half} ${y} l ${x} ${y - half} l ${x - half} ${y} l h B ${x - arm} ${y} m ${x + arm} ${y} l S ${x} ${y - arm} m ${x} ${y + arm} l S Q`,
  );
}

function drawRuneDiamond(
  commands: string[],
  x: number,
  y: number,
  radius: number,
  fillRgb: readonly [number, number, number],
  strokeRgb: readonly [number, number, number],
) {
  commands.push(
    `q ${fillRgb[0]} ${fillRgb[1]} ${fillRgb[2]} rg ${x} ${y + radius} m ${x + radius} ${y} l ${x} ${y - radius} l ${x - radius} ${y} l h f Q`,
  );
  commands.push(
    `q ${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG 0.7 w ${x} ${y + radius} m ${x + radius} ${y} l ${x} ${y - radius} l ${x - radius} ${y} l h S Q`,
  );
}

function drawFeather(
  commands: string[],
  x: number,
  y: number,
  scale: number,
  rgb: readonly [number, number, number],
) {
  const width = 10 * scale;
  const height = 20 * scale;
  commands.push(
    `q ${rgb[0]} ${rgb[1]} ${rgb[2]} rg ${x} ${y} m ${x + width} ${y + height * 0.52} l ${x + width * 0.26} ${y + height} l ${x - width * 0.46} ${y + height * 0.48} l h f Q`,
  );
  commands.push(
    `q 0.92 0.88 0.98 RG 0.55 w ${x - width * 0.22} ${y + height * 0.14} m ${x + width * 0.42} ${y + height * 0.8} l S Q`,
  );
}

function drawGrimoireCorners(
  commands: string[],
  x: number,
  y: number,
  width: number,
  height: number,
  strokeRgb: readonly [number, number, number],
  runeRgb: readonly [number, number, number],
) {
  const corner = 14;
  const inner = 7;
  const lineWidth = 1.05;
  const [sr, sg, sb] = strokeRgb;
  commands.push(
    `q ${sr} ${sg} ${sb} RG ${lineWidth} w ${x} ${y + height - corner} m ${x} ${y + height} l ${x + corner} ${y + height} l S ${x + width - corner} ${y + height} m ${x + width} ${y + height} l ${x + width} ${y + height - corner} l S ${x} ${y + corner} m ${x} ${y} l ${x + corner} ${y} l S ${x + width - corner} ${y} m ${x + width} ${y} l ${x + width} ${y + corner} l S Q`,
  );

  drawRuneDiamond(commands, x + inner, y + height - inner, 2.4, runeRgb, strokeRgb);
  drawRuneDiamond(commands, x + width - inner, y + height - inner, 2.4, runeRgb, strokeRgb);
  drawRuneDiamond(commands, x + inner, y + inner, 2.4, runeRgb, strokeRgb);
  drawRuneDiamond(commands, x + width - inner, y + inner, 2.4, runeRgb, strokeRgb);
}

function drawCornerTriangles(
  commands: string[],
  x: number,
  y: number,
  width: number,
  height: number,
  rgb: readonly [number, number, number],
) {
  const size = 4.2;
  commands.push(
    `q ${rgb[0]} ${rgb[1]} ${rgb[2]} rg ${x} ${y + height} m ${x + size} ${y + height} l ${x} ${y + height - size} l h f Q`,
  );
  commands.push(
    `q ${rgb[0]} ${rgb[1]} ${rgb[2]} rg ${x + width} ${y + height} m ${x + width - size} ${y + height} l ${x + width} ${y + height - size} l h f Q`,
  );
  commands.push(
    `q ${rgb[0]} ${rgb[1]} ${rgb[2]} rg ${x} ${y} m ${x + size} ${y} l ${x} ${y + size} l h f Q`,
  );
  commands.push(
    `q ${rgb[0]} ${rgb[1]} ${rgb[2]} rg ${x + width} ${y} m ${x + width - size} ${y} l ${x + width} ${y + size} l h f Q`,
  );
}

function drawImageXObject(
  commands: string[],
  imageName: string,
  x: number,
  y: number,
  width: number,
  height: number,
  faded = false,
) {
  if (faded) {
    commands.push(
      `q /GS_FADE gs ${width.toFixed(2)} 0 0 ${height.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /${imageName} Do Q`,
    );
    return;
  }

  commands.push(
    `q ${width.toFixed(2)} 0 0 ${height.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /${imageName} Do Q`,
  );
}

async function loadPrintableImageAsset(imageUrl: string | null): Promise<LoadedPdfImage | null> {
  if (!imageUrl) {
    return null;
  }

  const resolvedPath = resolveLexiconImagePath(imageUrl);
  if (!resolvedPath) {
    return null;
  }

  try {
    const prepared = await preparePrintImage(resolvedPath);
    return {
      width: prepared.width,
      height: prepared.height,
      bitsPerComponent: 8,
      colorSpace: "DeviceRGB",
      filter: prepared.pdfFilter,
      data: prepared.pdfData,
      smask: prepared.smask,
    };
  } catch {
    return null;
  }
}

function chunkItems<T>(items: T[], size: number) {
  const chunks: T[][] = [];

  if (items.length === 0) {
    return chunks;
  }

  for (let cursor = 0; cursor < items.length; cursor += size) {
    chunks.push(items.slice(cursor, cursor + size));
  }

  return chunks;
}

function createPageBase(
  pack: PrintablePack,
  pageNumber: number,
  totalPages: number,
  sectionTitle: string,
  sectionHint: string,
) {
  const commands: string[] = [];
  const statusText = `Statut : ${packStatusLabel(pack.status)}`;
  const statusX = PAGE_WIDTH - MARGIN_X - 114;
  const titleTopMargin = 16;
  const titleSize = 20;
  const titleY = PAGE_HEIGHT - titleTopMargin - titleSize;
  const sectionLineY = BODY_Y + BODY_HEIGHT - 40;

  // Full white printable background.
  fillRect(commands, 0, 0, PAGE_WIDTH, PAGE_HEIGHT, COLOR_WHITE);
  fillRect(commands, BODY_X, BODY_Y, BODY_WIDTH, BODY_HEIGHT, COLOR_WHITE);
  strokeRect(commands, BODY_X, BODY_Y, BODY_WIDTH, BODY_HEIGHT, 0.9, COLOR_VIOLET);
  drawCornerTriangles(commands, BODY_X, BODY_Y, BODY_WIDTH, BODY_HEIGHT, COLOR_GOLD);

  // Header with minimal fantasy ornaments (no large color blocks).
  commands.push(`${COLOR_TEXT_MAIN[0]} ${COLOR_TEXT_MAIN[1]} ${COLOR_TEXT_MAIN[2]} rg`);
  commands.push(textCommand("F2", 8.6, MARGIN_X, 828, "USAKO SCHOOL"));
  commands.push(`${COLOR_TEXT_SOFT[0]} ${COLOR_TEXT_SOFT[1]} ${COLOR_TEXT_SOFT[2]} rg`);
  commands.push(textCommand("F3", 10, MARGIN_X + 94, 827, "Grimoire fantasy moderne"));
  commands.push(`${COLOR_VIOLET[0]} ${COLOR_VIOLET[1]} ${COLOR_VIOLET[2]} rg`);
  commands.push(textCommand("F2", titleSize, MARGIN_X, titleY, truncateText(pack.title, 48)));
  commands.push(`${COLOR_TEXT_SOFT[0]} ${COLOR_TEXT_SOFT[1]} ${COLOR_TEXT_SOFT[2]} rg`);
  commands.push(
    textCommand(
      "F1",
      9.8,
      MARGIN_X,
      titleY - 18,
      `${pack.level} · ${pack.subject} · ${resourceThemeLabel(pack.theme)}`,
    ),
  );
  commands.push(`${COLOR_TEXT_MAIN[0]} ${COLOR_TEXT_MAIN[1]} ${COLOR_TEXT_MAIN[2]} rg`);
  commands.push(textCommand("F1", 8.8, statusX, titleY + 1, statusText));

  commands.push(`${COLOR_VIOLET[0]} ${COLOR_VIOLET[1]} ${COLOR_VIOLET[2]} rg`);
  commands.push(textCommand("F2", 12.2, BODY_X + 14, sectionLineY + 9, sectionTitle));
  commands.push(`${COLOR_TEXT_SOFT[0]} ${COLOR_TEXT_SOFT[1]} ${COLOR_TEXT_SOFT[2]} rg`);
  commands.push(textCommand("F3", 10, BODY_X + 14, sectionLineY - 9, sectionHint));
  strokeLine(commands, BODY_X + 170, sectionLineY + 3, BODY_X + BODY_WIDTH - 20, sectionLineY + 3, 0.55, COLOR_VIOLET);
  drawSparkle(commands, BODY_X + BODY_WIDTH - 22, sectionLineY + 4, 2.8, COLOR_GOLD);

  commands.push(`${COLOR_TEXT_SOFT[0]} ${COLOR_TEXT_SOFT[1]} ${COLOR_TEXT_SOFT[2]} rg`);
  commands.push(textCommand("F1", 9, 34, FOOTER_Y, "UsakoSchool - Grimoire imprimable"));
  commands.push(textCommand("F1", 9, 485, FOOTER_Y, `Page ${pageNumber}/${totalPages}`));

  return commands;
}

function buildCardsPageStream(
  pack: PrintablePack,
  items: PrintableItem[],
  pageNumber: number,
  totalPages: number,
  pageInCards: number,
  totalCardPages: number,
  cardImages: Array<LoadedPdfImage | null>,
): PdfPageStream {
  const commands = createPageBase(
    pack,
    pageNumber,
    totalPages,
    "Reliques lexicales",
    `Planche ${pageInCards}/${Math.max(1, totalCardPages)} · grimoire chic imprimable.`,
  );
  const images: PdfImageResource[] = [];
  const contentX = BODY_X + 12;
  const contentWidth = BODY_WIDTH - 24;

  if (items.length === 0) {
    fillRect(commands, contentX, 360, contentWidth, 220, COLOR_WHITE);
    strokeRect(commands, contentX, 360, contentWidth, 220, 0.72, COLOR_VIOLET);
    drawCornerTriangles(commands, contentX, 360, contentWidth, 220, COLOR_GOLD);
    commands.push(`${COLOR_VIOLET[0]} ${COLOR_VIOLET[1]} ${COLOR_VIOLET[2]} rg`);
    commands.push(textCommand("F2", 16, contentX + 24, 498, "Aucune relique disponible."));
    commands.push(`${COLOR_TEXT_SOFT[0]} ${COLOR_TEXT_SOFT[1]} ${COLOR_TEXT_SOFT[2]} rg`);
    commands.push(textCommand("F3", 11.3, contentX + 24, 472, "Ajoute des mots pour invoquer les cartes."));
    commands.push(textCommand("F1", 10, contentX + 24, 450, "Puis clique sur Générer kit PDF."));
    return { stream: commands.join("\n"), images };
  }

  const columns = 2;
  const cardGapX = 14;
  const cardGapY = 14;
  const cardWidth = (contentWidth - cardGapX) / columns;
  const cardHeight = 164;
  const gridTopY = 686;

  items.forEach((item, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const cardX = contentX + column * (cardWidth + cardGapX);
    const cardY = gridTopY - row * (cardHeight + cardGapY) - cardHeight;
    const displayIndex = String(index + 1).padStart(2, "0");

    fillRect(commands, cardX, cardY, cardWidth, cardHeight, COLOR_WHITE);
    strokeRect(commands, cardX, cardY, cardWidth, cardHeight, 0.72, COLOR_VIOLET);
    drawCornerTriangles(commands, cardX, cardY, cardWidth, cardHeight, COLOR_GOLD);

    strokeLine(commands, cardX + 10, cardY + cardHeight - 24, cardX + cardWidth - 10, cardY + cardHeight - 24, 0.45, COLOR_VIOLET);

    commands.push(`${COLOR_VIOLET[0]} ${COLOR_VIOLET[1]} ${COLOR_VIOLET[2]} rg`);
    commands.push(textCommand("F2", 9.2, cardX + 10, cardY + cardHeight - 15, "Lexique"));
    commands.push(textCommand("F3", 9.2, cardX + cardWidth - 48, cardY + cardHeight - 15, `No ${displayIndex}`));

    const cardImage = cardImages[index] ?? null;

    if (cardImage) {
      const imageName = `IM_CARD_${index + 1}`;
      const imageBoxWidth = 140;
      const imageBoxHeight = 112;
      const imageBoxX = cardX + cardWidth - imageBoxWidth - 14;
      const imageBoxY = cardY + 20;
      const ratio = Math.min(imageBoxWidth / cardImage.width, imageBoxHeight / cardImage.height);
      const drawWidth = Math.max(1, Math.floor(cardImage.width * ratio));
      const drawHeight = Math.max(1, Math.floor(cardImage.height * ratio));
      const drawX = imageBoxX + (imageBoxWidth - drawWidth) / 2;
      const drawY = imageBoxY + (imageBoxHeight - drawHeight) / 2;

      drawImageXObject(commands, imageName, drawX, drawY, drawWidth, drawHeight);

      images.push({
        name: imageName,
        width: cardImage.width,
        height: cardImage.height,
        bitsPerComponent: cardImage.bitsPerComponent,
        colorSpace: cardImage.colorSpace,
        filter: cardImage.filter,
        data: cardImage.data,
        smask: cardImage.smask,
      });
    } else if (pack.theme === "Fantasy") {
      drawFadedRuneEmblem(commands, cardX + cardWidth - 32, cardY + 88, 18);
    }

    // Texte en colonne gauche : flux sous l'en-tete (plus de Y fixes
    // desalignes par rapport a la vignette image a droite).
    const textLeft = cardX + 14;
    const textMinY = cardY + 14;
    let cursorY = cardY + cardHeight - 38;

    const labelLines = wrapTextToLines(item.label, 14, 2);
    labelLines.forEach((line) => {
      commands.push(`${COLOR_TEXT_MAIN[0]} ${COLOR_TEXT_MAIN[1]} ${COLOR_TEXT_MAIN[2]} rg`);
      commands.push(textCommand("F2", 12.2, textLeft, cursorY, line));
      cursorY -= 14;
    });

    if (item.phonetic) {
      cursorY -= 2;
      if (cursorY >= textMinY) {
        commands.push(`${COLOR_TEXT_SOFT[0]} ${COLOR_TEXT_SOFT[1]} ${COLOR_TEXT_SOFT[2]} rg`);
        commands.push(textCommand("F3", 8.8, textLeft, cursorY, "Phonétique :"));
        cursorY -= 12;
        const phoneticLines = wrapPhoneticToLines(item.phonetic, 12, 2);
        phoneticLines.forEach((line) => {
          if (cursorY < textMinY) {
            return;
          }
          commands.push(textCommand("F3", 9.2, textLeft, cursorY, line));
          cursorY -= 10;
        });
      }
    }

    if (item.hint && cursorY - 4 >= textMinY) {
      cursorY -= 4;
      const hintMaxLines = Math.max(1, Math.floor((cursorY - textMinY) / 10) + 1);
      const hintLines = wrapTextToLines(toSentenceCase(item.hint), 14, Math.min(2, hintMaxLines));
      hintLines.forEach((line) => {
        if (cursorY < textMinY) {
          return;
        }
        commands.push(`${COLOR_TEXT_SOFT[0]} ${COLOR_TEXT_SOFT[1]} ${COLOR_TEXT_SOFT[2]} rg`);
        commands.push(textCommand("F1", 8.8, textLeft, cursorY, line));
        cursorY -= 10;
      });
    }

  });

  fillRect(commands, contentX, 82, contentWidth, 46, COLOR_WHITE);
  strokeRect(commands, contentX, 82, contentWidth, 46, 0.62, COLOR_VIOLET);
  drawCornerTriangles(commands, contentX, 82, contentWidth, 46, COLOR_GOLD);
  commands.push(`${COLOR_TEXT_MAIN[0]} ${COLOR_TEXT_MAIN[1]} ${COLOR_TEXT_MAIN[2]} rg`);
  commands.push(textCommand("F2", 9.5, contentX + 12, 111, "Rituel premium : plastifier les cartes pour le grimoire."));
  commands.push(`${COLOR_TEXT_SOFT[0]} ${COLOR_TEXT_SOFT[1]} ${COLOR_TEXT_SOFT[2]} rg`);
  commands.push(textCommand("F3", 9.1, contentX + 12, 95, "Cadres fins, fond blanc, impression lisible en classe."));

  return { stream: commands.join("\n"), images };
}

function buildMemoryPageStream(
  pack: PrintablePack,
  items: PrintableItem[],
  pageNumber: number,
  totalPages: number,
  pairImages: Array<LoadedPdfImage | null>,
): PdfPageStream {
  const commands = createPageBase(
    pack,
    pageNumber,
    totalPages,
    "Rituels memory",
    "Paires runiques minimalistes · fantasy premium imprimable.",
  );
  const contentX = BODY_X + 12;
  const contentWidth = BODY_WIDTH - 24;

  if (items.length === 0) {
    fillRect(commands, contentX, 360, contentWidth, 220, COLOR_WHITE);
    strokeRect(commands, contentX, 360, contentWidth, 220, 0.72, COLOR_VIOLET);
    drawCornerTriangles(commands, contentX, 360, contentWidth, 220, COLOR_GOLD);
    commands.push(`${COLOR_VIOLET[0]} ${COLOR_VIOLET[1]} ${COLOR_VIOLET[2]} rg`);
    commands.push(textCommand("F2", 16, contentX + 24, 498, "Aucun item pour créer le memory."));
    commands.push(`${COLOR_TEXT_SOFT[0]} ${COLOR_TEXT_SOFT[1]} ${COLOR_TEXT_SOFT[2]} rg`);
    commands.push(textCommand("F3", 11.2, contentX + 24, 472, "Ajoute des mots pour activer les runes."));
    commands.push(textCommand("F1", 10, contentX + 24, 450, "Ensuite relance Générer kit PDF."));
    return { stream: commands.join("\n"), images: [] };
  }

  const basePairs = items.slice(0, 6);
  const memoryCards = basePairs.flatMap((item, index) => [
    { label: item.label, pair: index + 1, image: pairImages[index] ?? null },
    { label: item.label, pair: index + 1, image: pairImages[index] ?? null },
  ]);

  const columns = 4;
  const gapX = 10;
  const gapY = 12;
  const cardWidth = (contentWidth - gapX * (columns - 1)) / columns;
  const cardHeight = 98;
  const gridTopY = 682;
  const images: PdfImageResource[] = [];

  memoryCards.forEach((card, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const cardX = contentX + column * (cardWidth + gapX);
    const cardY = gridTopY - row * (cardHeight + gapY) - cardHeight;

    fillRect(commands, cardX, cardY, cardWidth, cardHeight, COLOR_WHITE);
    strokeRect(commands, cardX, cardY, cardWidth, cardHeight, 0.72, COLOR_VIOLET);
    drawCornerTriangles(commands, cardX, cardY, cardWidth, cardHeight, COLOR_GOLD);
    strokeLine(commands, cardX + 6, cardY + cardHeight - 22, cardX + cardWidth - 6, cardY + cardHeight - 22, 0.45, COLOR_VIOLET);

    // Label en titre (a la place de l'ancien "Paire N"), centre dans l'entete.
    // Bandeau 22pt + baseline -15 (avant 19pt / -13) : plus de marge sous le bord haut.
    const labelText = truncateText(card.label, 20);
    const labelX = centeredTextX(labelText, 9.2, cardX + 6, cardWidth - 12);
    commands.push(`${COLOR_TEXT_MAIN[0]} ${COLOR_TEXT_MAIN[1]} ${COLOR_TEXT_MAIN[2]} rg`);
    commands.push(textCommand("F2", 9.2, labelX, cardY + cardHeight - 15, labelText));

    // Image en pleine opacite dans le corps (sous la ligne de titre) : plus de
    // texte par-dessus, donc plus besoin de fondu.
    if (card.image) {
      const imageName = `IM_MEMORY_${index + 1}`;
      const bodyHeight = cardHeight - 28;
      const ratio = Math.min((cardWidth - 12) / card.image.width, bodyHeight / card.image.height);
      const drawWidth = Math.max(1, Math.floor(card.image.width * ratio));
      const drawHeight = Math.max(1, Math.floor(card.image.height * ratio));
      const drawX = cardX + (cardWidth - drawWidth) / 2;
      const drawY = cardY + 4 + (bodyHeight - drawHeight) / 2;

      drawImageXObject(commands, imageName, drawX, drawY, drawWidth, drawHeight);
      images.push({
        name: imageName,
        width: card.image.width,
        height: card.image.height,
        bitsPerComponent: card.image.bitsPerComponent,
        colorSpace: card.image.colorSpace,
        filter: card.image.filter,
        data: card.image.data,
        smask: card.image.smask,
      });
    }

  });

  fillRect(commands, contentX, 82, contentWidth, 74, COLOR_WHITE);
  strokeRect(commands, contentX, 82, contentWidth, 74, 0.62, COLOR_VIOLET);
  drawCornerTriangles(commands, contentX, 82, contentWidth, 74, COLOR_GOLD);
  commands.push(`${COLOR_VIOLET[0]} ${COLOR_VIOLET[1]} ${COLOR_VIOLET[2]} rg`);
  commands.push(textCommand("F2", 10, contentX + 12, 138, "Rituel de jeu"));
  commands.push(`${COLOR_TEXT_SOFT[0]} ${COLOR_TEXT_SOFT[1]} ${COLOR_TEXT_SOFT[2]} rg`);
  commands.push(textCommand("F3", 9.4, contentX + 12, 122, "1. Retourne deux cartes runiques."));
  commands.push(textCommand("F3", 9.4, contentX + 12, 108, "2. Si les mots sont identiques, capture la paire."));
  commands.push(textCommand("F3", 9.4, contentX + 12, 94, "3. Sinon, repose-les et poursuis le rituel."));

  return { stream: commands.join("\n"), images };
}

// Loto : une planche = 6 grandes images (3x2). Les jetons (memes images en
// petit, a decouper) se posent par-dessus. Format demande par les maitresses.
function buildLotoBoardStream(
  pack: PrintablePack,
  items: PrintableItem[],
  pageNumber: number,
  totalPages: number,
  boardIndex: number,
  totalBoards: number,
  cellImages: Array<LoadedPdfImage | null>,
): PdfPageStream {
  const commands = createPageBase(
    pack,
    pageNumber,
    totalPages,
    "Loto : planche",
    `Planche ${boardIndex}/${Math.max(1, totalBoards)} · pose les jetons sur les bonnes images.`,
  );
  const images: PdfImageResource[] = [];
  const contentX = BODY_X + 12;
  const contentWidth = BODY_WIDTH - 24;

  const columns = 3;
  const rows = 2;
  const gapX = 12;
  const gapY = 14;
  const cellW = (contentWidth - gapX * (columns - 1)) / columns;
  const cellH = 250;
  const gridTopY = 690;

  for (let index = 0; index < columns * rows; index += 1) {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const cellX = contentX + column * (cellW + gapX);
    const cellY = gridTopY - row * (cellH + gapY) - cellH;

    fillRect(commands, cellX, cellY, cellW, cellH, COLOR_WHITE);
    strokeRect(commands, cellX, cellY, cellW, cellH, 1.0, COLOR_VIOLET);
    drawCornerTriangles(commands, cellX, cellY, cellW, cellH, COLOR_GOLD);

    const item = items[index] ?? null;
    if (!item) {
      continue;
    }

    strokeLine(commands, cellX + 8, cellY + 26, cellX + cellW - 8, cellY + 26, 0.45, COLOR_VIOLET);
    const labelText = truncateText(item.label, 24);
    const labelX = centeredTextX(labelText, 11, cellX + 6, cellW - 12);
    commands.push(`${COLOR_TEXT_MAIN[0]} ${COLOR_TEXT_MAIN[1]} ${COLOR_TEXT_MAIN[2]} rg`);
    commands.push(textCommand("F2", 11, labelX, cellY + 10, labelText));

    const cellImage = cellImages[index] ?? null;
    if (cellImage) {
      const imageName = `IM_LOTO_B${boardIndex}_${index + 1}`;
      const boxW = cellW - 20;
      const boxH = cellH - 46;
      const ratio = Math.min(boxW / cellImage.width, boxH / cellImage.height);
      const drawWidth = Math.max(1, Math.floor(cellImage.width * ratio));
      const drawHeight = Math.max(1, Math.floor(cellImage.height * ratio));
      const drawX = cellX + (cellW - drawWidth) / 2;
      const drawY = cellY + 34 + (boxH - drawHeight) / 2;
      drawImageXObject(commands, imageName, drawX, drawY, drawWidth, drawHeight);
      images.push({
        name: imageName,
        width: cellImage.width,
        height: cellImage.height,
        bitsPerComponent: cellImage.bitsPerComponent,
        colorSpace: cellImage.colorSpace,
        filter: cellImage.filter,
        data: cellImage.data,
        smask: cellImage.smask,
      });
    }
  }

  return { stream: commands.join("\n"), images };
}

function buildLotoTokensStream(
  pack: PrintablePack,
  items: PrintableItem[],
  pageNumber: number,
  totalPages: number,
  tokenPageIndex: number,
  totalTokenPages: number,
  tokenImages: Array<LoadedPdfImage | null>,
): PdfPageStream {
  const commands = createPageBase(
    pack,
    pageNumber,
    totalPages,
    "Loto : jetons",
    `Jetons ${tokenPageIndex}/${Math.max(1, totalTokenPages)} · à découper et poser sur les planches.`,
  );
  const images: PdfImageResource[] = [];
  const contentX = BODY_X + 12;
  const contentWidth = BODY_WIDTH - 24;

  const columns = 4;
  const gapX = 10;
  const gapY = 10;
  const cellW = (contentWidth - gapX * (columns - 1)) / columns;
  const cellH = 150;
  const gridTopY = 690;

  items.forEach((item, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const cellX = contentX + column * (cellW + gapX);
    const cellY = gridTopY - row * (cellH + gapY) - cellH;

    fillRect(commands, cellX, cellY, cellW, cellH, COLOR_WHITE);
    strokeRect(commands, cellX, cellY, cellW, cellH, 0.72, COLOR_VIOLET, [3, 3]);

    strokeLine(commands, cellX + 6, cellY + 22, cellX + cellW - 6, cellY + 22, 0.4, COLOR_VIOLET);
    const labelText = truncateText(item.label, 16);
    const labelX = centeredTextX(labelText, 9, cellX + 4, cellW - 8);
    commands.push(`${COLOR_TEXT_MAIN[0]} ${COLOR_TEXT_MAIN[1]} ${COLOR_TEXT_MAIN[2]} rg`);
    commands.push(textCommand("F2", 9, labelX, cellY + 8, labelText));

    const tokenImage = tokenImages[index] ?? null;
    if (tokenImage) {
      const imageName = `IM_LOTO_T${tokenPageIndex}_${index + 1}`;
      const boxW = cellW - 14;
      const boxH = cellH - 36;
      const ratio = Math.min(boxW / tokenImage.width, boxH / tokenImage.height);
      const drawWidth = Math.max(1, Math.floor(tokenImage.width * ratio));
      const drawHeight = Math.max(1, Math.floor(tokenImage.height * ratio));
      const drawX = cellX + (cellW - drawWidth) / 2;
      const drawY = cellY + 28 + (boxH - drawHeight) / 2;
      drawImageXObject(commands, imageName, drawX, drawY, drawWidth, drawHeight);
      images.push({
        name: imageName,
        width: tokenImage.width,
        height: tokenImage.height,
        bitsPerComponent: tokenImage.bitsPerComponent,
        colorSpace: tokenImage.colorSpace,
        filter: tokenImage.filter,
        data: tokenImage.data,
        smask: tokenImage.smask,
      });
    }
  });

  return { stream: commands.join("\n"), images };
}


// Jeu des familles : groupes de 4 cartes (hint = nom de famille si present,
// sinon familles auto "Famille 1", "Famille 2"...). Meme moteur image+mot.
type FamilyGroup = {
  name: string;
  members: PrintableItem[];
};

function buildFamilyGroups(items: PrintableItem[]): FamilyGroup[] {
  const withHint = items.filter((item) => (item.hint ?? "").trim().length > 0);
  if (withHint.length >= Math.max(4, Math.floor(items.length * 0.5))) {
    const byHint = new Map<string, PrintableItem[]>();
    for (const item of items) {
      const key = (item.hint ?? "").trim() || "Famille libre";
      const list = byHint.get(key) ?? [];
      list.push(item);
      byHint.set(key, list);
    }
    return Array.from(byHint.entries()).map(([name, members]) => ({ name, members }));
  }

  const groups: FamilyGroup[] = [];
  const chunks = chunkItems(items, 4);
  chunks.forEach((chunk, index) => {
    groups.push({ name: `Famille ${index + 1}`, members: chunk });
  });
  return groups;
}

function buildFamillesPageStream(
  pack: PrintablePack,
  familyCards: Array<{ familyName: string; member: PrintableItem; memberIndex: number; familySize: number }>,
  pageNumber: number,
  totalPages: number,
  pageInFamilles: number,
  totalFamillePages: number,
  cardImages: Array<LoadedPdfImage | null>,
): PdfPageStream {
  const commands = createPageBase(
    pack,
    pageNumber,
    totalPages,
    "Jeu des familles",
    `Planche ${pageInFamilles}/${Math.max(1, totalFamillePages)} · 4 cartes par famille, à découper.`,
  );
  const images: PdfImageResource[] = [];
  const contentX = BODY_X + 12;
  const contentWidth = BODY_WIDTH - 24;

  if (familyCards.length === 0) {
    fillRect(commands, contentX, 360, contentWidth, 220, COLOR_WHITE);
    strokeRect(commands, contentX, 360, contentWidth, 220, 0.72, COLOR_VIOLET);
    drawCornerTriangles(commands, contentX, 360, contentWidth, 220, COLOR_GOLD);
    commands.push(`${COLOR_VIOLET[0]} ${COLOR_VIOLET[1]} ${COLOR_VIOLET[2]} rg`);
    commands.push(textCommand("F2", 16, contentX + 24, 498, "Pas assez de mots pour une famille."));
    commands.push(`${COLOR_TEXT_SOFT[0]} ${COLOR_TEXT_SOFT[1]} ${COLOR_TEXT_SOFT[2]} rg`);
    commands.push(textCommand("F3", 11.3, contentX + 24, 472, "Ajoute au moins 4 items (indice = nom de famille)."));
    return { stream: commands.join("\n"), images };
  }

  const columns = 4;
  const rows = 2;
  const gapX = 10;
  const gapY = 12;
  const cardW = (contentWidth - gapX * (columns - 1)) / columns;
  const cardH = 268;
  const gridTopY = 690;

  familyCards.slice(0, columns * rows).forEach((entry, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const cardX = contentX + column * (cardW + gapX);
    const cardY = gridTopY - row * (cardH + gapY) - cardH;

    fillRect(commands, cardX, cardY, cardW, cardH, COLOR_WHITE);
    strokeRect(commands, cardX, cardY, cardW, cardH, 0.9, COLOR_VIOLET);
    drawCornerTriangles(commands, cardX, cardY, cardW, cardH, COLOR_GOLD);

    // Bandeau famille
    fillRect(commands, cardX + 1, cardY + cardH - 34, cardW - 2, 33, [0.96, 0.93, 0.99]);
    strokeLine(commands, cardX + 6, cardY + cardH - 34, cardX + cardW - 6, cardY + cardH - 34, 0.45, COLOR_VIOLET);
    const familyLabel = truncateText(entry.familyName, 18);
    const familyX = centeredTextX(familyLabel, 8.5, cardX + 4, cardW - 8);
    commands.push(`${COLOR_VIOLET[0]} ${COLOR_VIOLET[1]} ${COLOR_VIOLET[2]} rg`);
    commands.push(textCommand("F2", 8.5, familyX, cardY + cardH - 14, familyLabel));
    commands.push(`${COLOR_TEXT_SOFT[0]} ${COLOR_TEXT_SOFT[1]} ${COLOR_TEXT_SOFT[2]} rg`);
    commands.push(
      textCommand(
        "F1",
        7.5,
        cardX + 6,
        cardY + cardH - 28,
        `${entry.memberIndex}/${entry.familySize}`,
      ),
    );

    const cellImage = cardImages[index] ?? null;
    const imageBoxTop = cardY + cardH - 42;
    const imageBoxBottom = cardY + 42;
    const boxH = Math.max(40, imageBoxTop - imageBoxBottom);
    const boxW = cardW - 16;
    if (cellImage) {
      const imageName = `IM_FAM_${pageInFamilles}_${index + 1}`;
      const ratio = Math.min(boxW / cellImage.width, boxH / cellImage.height);
      const drawWidth = Math.max(1, Math.floor(cellImage.width * ratio));
      const drawHeight = Math.max(1, Math.floor(cellImage.height * ratio));
      const drawX = cardX + (cardW - drawWidth) / 2;
      const drawY = imageBoxBottom + (boxH - drawHeight) / 2;
      drawImageXObject(commands, imageName, drawX, drawY, drawWidth, drawHeight);
      images.push({
        name: imageName,
        width: cellImage.width,
        height: cellImage.height,
        bitsPerComponent: cellImage.bitsPerComponent,
        colorSpace: cellImage.colorSpace,
        filter: cellImage.filter,
        data: cellImage.data,
        smask: cellImage.smask,
      });
    } else {
      // Placeholder texte (packs prêts sans illustrations)
      strokeRect(commands, cardX + 10, imageBoxBottom + 8, boxW - 4, boxH - 16, 0.55, COLOR_GOLD, [3, 2]);
      const placeholder = truncateText(entry.member.label, 12);
      const phX = centeredTextX(placeholder, 11, cardX + 8, cardW - 16);
      commands.push(`${COLOR_TEXT_SOFT[0]} ${COLOR_TEXT_SOFT[1]} ${COLOR_TEXT_SOFT[2]} rg`);
      commands.push(textCommand("F3", 11, phX, imageBoxBottom + boxH / 2, placeholder));
    }

    strokeLine(commands, cardX + 8, cardY + 34, cardX + cardW - 8, cardY + 34, 0.45, COLOR_VIOLET);
    const labelText = truncateText(entry.member.label, 16);
    const labelX = centeredTextX(labelText, 11, cardX + 4, cardW - 8);
    commands.push(`${COLOR_TEXT_MAIN[0]} ${COLOR_TEXT_MAIN[1]} ${COLOR_TEXT_MAIN[2]} rg`);
    commands.push(textCommand("F2", 11, labelX, cardY + 14, labelText));
  });

  // Mini regle en bas de premiere planche si place. Always short footer tip
  commands.push(`${COLOR_TEXT_SOFT[0]} ${COLOR_TEXT_SOFT[1]} ${COLOR_TEXT_SOFT[2]} rg`);
  commands.push(
    textCommand(
      "F1",
      8.2,
      contentX,
      70,
      "Rituel : rassemble les 4 cartes d'une meme famille. Indice = nom de famille sur chaque carte.",
    ),
  );

  return { stream: commands.join("\n"), images };
}

function buildPdfBuffer(pages: PdfPageStream[]) {
  const objectBodies = new Map<number, Buffer>();
  const toLatin1 = (value: string) => Buffer.from(value, "latin1");

  const createStreamObject = (streamData: Buffer, dictionaryEntries: string) => {
    const head = toLatin1(`<< ${dictionaryEntries} /Length ${streamData.length} >>\nstream\n`);
    const tail = toLatin1("\nendstream");
    return Buffer.concat([head, streamData, tail]);
  };

  objectBodies.set(1, toLatin1("<< /Type /Catalog /Pages 2 0 R >>"));
  objectBodies.set(
    3,
    toLatin1("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"),
  );
  objectBodies.set(
    4,
    toLatin1("<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>"),
  );
  objectBodies.set(
    5,
    toLatin1("<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic /Encoding /WinAnsiEncoding >>"),
  );
  objectBodies.set(6, toLatin1("<< /Type /ExtGState /ca 0.25 /CA 0.25 >>"));

  let nextObjectId = 7;
  const pageObjectIds: number[] = [];

  pages.forEach((page) => {
    const imageRefs: Array<{ name: string; objectId: number }> = [];

    page.images.forEach((image) => {
      let smaskObjectId: number | null = null;
      if (image.smask && image.smask.length > 0) {
        smaskObjectId = nextObjectId;
        nextObjectId += 1;
        const smaskDictionary = `/Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`;
        objectBodies.set(smaskObjectId, createStreamObject(image.smask, smaskDictionary));
      }

      const imageObjectId = nextObjectId;
      nextObjectId += 1;

      const smaskEntry = smaskObjectId ? ` /SMask ${smaskObjectId} 0 R` : "";
      const imageDictionary = `/Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /${image.colorSpace} /BitsPerComponent ${image.bitsPerComponent} /Filter /${image.filter}${smaskEntry}`;
      objectBodies.set(imageObjectId, createStreamObject(image.data, imageDictionary));
      imageRefs.push({ name: image.name, objectId: imageObjectId });
    });

    const contentObjectId = nextObjectId;
    nextObjectId += 1;
    objectBodies.set(contentObjectId, createStreamObject(toLatin1(page.stream), ""));

    const pageObjectId = nextObjectId;
    nextObjectId += 1;
    const xObjectSection =
      imageRefs.length > 0
        ? ` /XObject << ${imageRefs.map((entry) => `/${entry.name} ${entry.objectId} 0 R`).join(" ")} >>`
        : "";
    const pageDictionary =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> /ExtGState << /GS_FADE 6 0 R >>${xObjectSection} >> ` +
      `/Contents ${contentObjectId} 0 R >>`;
    objectBodies.set(pageObjectId, toLatin1(pageDictionary));
    pageObjectIds.push(pageObjectId);
  });

  objectBodies.set(
    2,
    toLatin1(`<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`),
  );

  const sortedObjectIds = Array.from(objectBodies.keys()).sort((a, b) => a - b);
  const offsets: number[] = [];
  const chunks: Buffer[] = [toLatin1("%PDF-1.4\n")];
  let byteCursor = Buffer.byteLength("%PDF-1.4\n", "latin1");

  sortedObjectIds.forEach((objectId) => {
    offsets[objectId] = byteCursor;
    const head = toLatin1(`${objectId} 0 obj\n`);
    const body = objectBodies.get(objectId) ?? Buffer.alloc(0);
    const tail = toLatin1("\nendobj\n");
    chunks.push(head, body, tail);
    byteCursor += head.length + body.length + tail.length;
  });

  const maxObjectId = sortedObjectIds[sortedObjectIds.length - 1] ?? 0;
  const xrefOffset = byteCursor;
  const xrefLines: string[] = [`xref\n0 ${maxObjectId + 1}\n`, "0000000000 65535 f \n"];

  for (let objectId = 1; objectId <= maxObjectId; objectId += 1) {
    const offset = offsets[objectId] ?? 0;
    xrefLines.push(`${offset.toString().padStart(10, "0")} 00000 n \n`);
  }

  xrefLines.push(`trailer\n<< /Size ${maxObjectId + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);
  chunks.push(toLatin1(xrefLines.join("")));

  return Buffer.concat(chunks);
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ packId: string }> },
) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canAccessTeacherPacks(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 });
  }

  const userId = parseIdToBigInt(session.sub);
  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const parsedQuery = querySchema.safeParse({
    template: request.nextUrl.searchParams.get("template") ?? "kit",
    parts: request.nextUrl.searchParams.get("parts") ?? undefined,
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });

  if (!parsedQuery.success) {
    return NextResponse.json(
      { error: "Paramètres invalides.", details: parsedQuery.error.flatten() },
      { status: 400 },
    );
  }

  const { packId: rawPackId } = await context.params;
  const packId = parseIdToBigInt(rawPackId);

  if (!packId) {
    return NextResponse.json({ error: "Identifiant pack invalide." }, { status: 400 });
  }

  const pack = await prisma.lexiconPack.findUnique({
    where: { id: packId },
    select: {
      id: true,
      slug: true,
      title: true,
      level: true,
      subject: true,
      theme: true,
      status: true,
      isReadyMade: true,
      createdBy: true,
      items: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          label: true,
          phonetic: true,
          hint: true,
          sortOrder: true,
          assets: {
            orderBy: [{ createdAt: "desc" }],
            take: 8,
            select: {
              imageUrl: true,
              status: true,
            },
          },
        },
      },
    },
  });

  if (!pack) {
    return NextResponse.json({ error: "Pack introuvable." }, { status: 404 });
  }

  const canPrint =
    canManagePack(session.role, pack.createdBy, userId) ||
    (pack.isReadyMade && pack.status === "published");
  if (!canPrint) {
    return NextResponse.json({ error: "Action non autorisée sur ce pack." }, { status: 403 });
  }

  const limit = parsedQuery.data.limit ?? 48;
  const printableItems = pack.items.slice(0, limit).map((item) => {
    const selectedAsset = item.assets.find((asset) => asset.status === "approved") ?? null;

    return {
      id: item.id,
      label: item.label,
      phonetic: item.phonetic,
      hint: item.hint,
      sortOrder: item.sortOrder,
      imageUrl: selectedAsset?.imageUrl ?? null,
    };
  });

  const packForPrint: PrintablePack = {
    id: pack.id,
    slug: pack.slug,
    title: pack.title,
    level: pack.level,
    subject: pack.subject,
    theme: pack.theme,
    status: pack.status,
    createdBy: pack.createdBy,
    items: printableItems,
  };

  const cardChunks = chunkItems(packForPrint.items, 6);
  const effectiveCardChunks = cardChunks.length === 0 ? [[]] : cardChunks;
  const requestedParts = parsedQuery.data.parts
    ? new Set(
        parsedQuery.data.parts
          .split(",")
          .map((part) => part.trim())
          .filter(Boolean),
      )
    : null;

  const includeCards = requestedParts
    ? requestedParts.has("cards")
    : parsedQuery.data.template === "kit" || parsedQuery.data.template === "cards";
  const includeMemory = requestedParts
    ? requestedParts.has("memory")
    : parsedQuery.data.template === "kit" || parsedQuery.data.template === "memory";
  const includeLoto = requestedParts
    ? requestedParts.has("loto")
    : parsedQuery.data.template === "loto";
  const includeFamilles = requestedParts
    ? requestedParts.has("familles")
    : parsedQuery.data.template === "familles";
  const includeRelier = requestedParts
    ? requestedParts.has("relier")
    : parsedQuery.data.template === "kit" || parsedQuery.data.template === "cards";

  const lotoBoardChunks = chunkItems(packForPrint.items, 6);
  const effectiveLotoBoards = lotoBoardChunks.length === 0 ? [[]] : lotoBoardChunks;
  const lotoTokenChunks = chunkItems(packForPrint.items, 12);
  const effectiveLotoTokens = lotoTokenChunks.length === 0 ? [[]] : lotoTokenChunks;

  const familyGroups = buildFamilyGroups(packForPrint.items);
  const familleCardsFlat = familyGroups.flatMap((group) =>
    group.members.map((member, memberIndex) => ({
      familyName: group.name,
      member,
      memberIndex: memberIndex + 1,
      familySize: group.members.length,
    })),
  );
  const familleChunks = chunkItems(familleCardsFlat, 8);
  const effectiveFamilleChunks = familleChunks.length === 0 ? [[]] : familleChunks;

  const totalPages =
    (includeCards ? effectiveCardChunks.length : 0) +
    (includeMemory ? 1 : 0) +
    (includeLoto ? effectiveLotoBoards.length + effectiveLotoTokens.length : 0) +
    (includeFamilles ? effectiveFamilleChunks.length : 0) +
    (includeRelier ? relierPageCount(packForPrint.items.length) : 0);

  if (totalPages === 0) {
    return NextResponse.json({ error: "Aucune page à générer pour ce template." }, { status: 400 });
  }

  const pageStreams: PdfPageStream[] = [];
  let pageCursor = 1;

  if (includeCards) {
    for (let index = 0; index < effectiveCardChunks.length; index += 1) {
      const chunk = effectiveCardChunks[index];
      const cardImages = await Promise.all(
        chunk.map((item) => loadPrintableImageAsset(item.imageUrl)),
      );
      pageStreams.push(
        buildCardsPageStream(
          packForPrint,
          chunk,
          pageCursor,
          totalPages,
          index + 1,
          effectiveCardChunks.length,
          cardImages,
        ),
      );
      pageCursor += 1;
    }
  }

  if (includeMemory) {
    const memoryPairItems = packForPrint.items.slice(0, 6);
    const pairImages = await Promise.all(
      memoryPairItems.map((item) => loadPrintableImageAsset(item.imageUrl)),
    );
    pageStreams.push(buildMemoryPageStream(packForPrint, packForPrint.items, pageCursor, totalPages, pairImages));
    pageCursor += 1;
  }

  if (includeLoto) {
    for (let index = 0; index < effectiveLotoBoards.length; index += 1) {
      const chunk = effectiveLotoBoards[index];
      const cellImages = await Promise.all(
        chunk.map((item) => loadPrintableImageAsset(item.imageUrl)),
      );
      pageStreams.push(
        buildLotoBoardStream(
          packForPrint,
          chunk,
          pageCursor,
          totalPages,
          index + 1,
          effectiveLotoBoards.length,
          cellImages,
        ),
      );
      pageCursor += 1;
    }
    for (let index = 0; index < effectiveLotoTokens.length; index += 1) {
      const chunk = effectiveLotoTokens[index];
      const tokenImages = await Promise.all(
        chunk.map((item) => loadPrintableImageAsset(item.imageUrl)),
      );
      pageStreams.push(
        buildLotoTokensStream(
          packForPrint,
          chunk,
          pageCursor,
          totalPages,
          index + 1,
          effectiveLotoTokens.length,
          tokenImages,
        ),
      );
      pageCursor += 1;
    }
  }

  if (includeFamilles) {
    for (let index = 0; index < effectiveFamilleChunks.length; index += 1) {
      const chunk = effectiveFamilleChunks[index];
      const cardImages = await Promise.all(
        chunk.map((entry) => loadPrintableImageAsset(entry.member.imageUrl)),
      );
      pageStreams.push(
        buildFamillesPageStream(
          packForPrint,
          chunk,
          pageCursor,
          totalPages,
          index + 1,
          effectiveFamilleChunks.length,
          cardImages,
        ),
      );
      pageCursor += 1;
    }
  }

  if (includeRelier) {
    const relierImages = await Promise.all(
      packForPrint.items.map((item) => loadPrintableImageAsset(item.imageUrl)),
    );
    const heading: RelierHeading = {
      title: packForPrint.title,
      level: packForPrint.level,
      subject: packForPrint.subject,
      themeLabel: resourceThemeLabel(packForPrint.theme),
      statusLabel: packStatusLabel(packForPrint.status),
    };
    const relierSeed = Number(packForPrint.id % 100000n) || 1;
    pageStreams.push(
      ...buildRelierPages({
        heading,
        items: packForPrint.items.map((item, index) => ({
          id: item.id.toString(),
          label: item.label,
          image: relierImages[index],
        })),
        seed: relierSeed,
        pageStart: pageCursor,
        totalPages,
      }),
    );
    pageCursor += relierPageCount(packForPrint.items.length);
  }

  const pdfBuffer = buildPdfBuffer(pageStreams);
  const stamp = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
  const safeSlug = safeFileSlug(packForPrint.slug || packForPrint.title);
  const templateLabel = requestedParts
    ? [
        includeCards ? "cartes" : null,
        includeMemory ? "memory" : null,
        includeLoto ? "loto" : null,
        includeFamilles ? "familles" : null,
        includeRelier ? "relier" : null,
      ]
        .filter(Boolean)
        .join("-") || "pack"
    : parsedQuery.data.template;
  const fileName = `usakoschool_pack_${safeSlug}_${templateLabel}_${stamp}.pdf`;

  return new NextResponse(pdfBuffer, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename=\"${fileName}\"`,
      "Cache-Control": "no-store",
    },
  });
}
