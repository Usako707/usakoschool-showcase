import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";

import { DRAWINGS, drawingEdge, findDrawing } from "@/lib/coloriages/drawings";
import { generateMysterySheet, drawingsForLevel } from "@/lib/coloriages/generate";
import { promptKindsForLevel } from "@/lib/coloriages/levels";
import { buildMysteryPdf } from "@/lib/coloriages/pdf";
import type {
  LevelId as ColoringLevelId,
  MysteryDrawing,
  PromptKind,
} from "@/lib/coloriages/types";
import { createRng, shuffle } from "@/lib/fiches/rng";
import { getMathLevel } from "@/lib/gommettes/levels";
import { atelierFicheEntitlements } from "@/lib/fiches/access";
import { generateMathSheet } from "@/lib/gommettes/generate";
import { buildMathPdf } from "@/lib/gommettes/pdf";
import { getMathTemplate } from "@/lib/gommettes/templates";
import type { CustomMathChoices } from "@/lib/gommettes/custom";
import type { LevelId } from "@/lib/gommettes/types";
import { generateVocabSheet } from "@/lib/vocabulaire/generate";
import { buildVocabPdf } from "@/lib/vocabulaire/pdf";
import { getBankWord, getVocabTheme } from "@/lib/vocabulaire/themes";
import type { ScriptId, VocabWord } from "@/lib/vocabulaire/types";

import type { PackConfig } from "@/lib/packs/etsy/config";
import { buildLetterSheets, LETTER_PICTURES, type PictureWord } from "@/lib/packs/etsy/letter-pack";
import { buildNoelSheets } from "@/lib/packs/etsy/noel-pack";
import { buildHiverSheets, HIVER_ASSETS } from "@/lib/packs/etsy/hiver-pack";
import {
  buildNouvelAnSheets,
  NOUVEL_AN_ASSETS,
  NOUVEL_AN_COVER,
} from "@/lib/packs/etsy/nouvel-an-chinois-pack";
import { buildNumberSheets } from "@/lib/packs/etsy/number-pack";
import { buildPsExtraSheets } from "@/lib/packs/etsy/ps-sheets";

export type ActivityGroup =
  | "vocab"
  | "gommettes"
  | "dominos"
  | "tableaux"
  | "coloriage"
  | "atelier"
  | "lettres"
  | "nombres"
  | "graphisme";

export type Activity = {
  label: string;
  group: ActivityGroup;
  priority: number;
  student: Uint8Array;
  answer: Uint8Array;
};

const GROUP_LABEL: Record<ActivityGroup, string> = {
  vocab: "Fiches de vocabulaire : relier, écrire ou étiquettes",
  gommettes: "Compter et coller les gommettes",
  dominos: "Dominos, association et jeu à découper",
  tableaux: "Tableaux de multiplication",
  coloriage: "Coloriages magiques",
  atelier: "Grand, petit, classer, ombres et labyrinthe",
  lettres: "Lettres : tracer, relier, alphabet et gommettes",
  nombres: "Nombres jusqu'à 10 : compter, tracer et suites",
  graphisme: "Graphisme : guirlandes, flocons et rubans",
};

const DRAWING_THEME: Record<string, MysteryDrawing["theme"] | "fruits"> = {
  animaux: "animaux",
  vehicules: "vehicules",
  meteo: "meteo",
  legumes: "fruits",
};

export function checklistFor(
  groups: ActivityGroup[],
  numberMax = 10,
  levelId?: LevelId,
  focus?: PackConfig["focus"],
): string[] {
  const lines = ["Couverture et sommaire"];
  const seen = new Set<ActivityGroup>();
  for (const group of groups) {
    if (seen.has(group)) continue;
    seen.add(group);
    lines.push(labelForGroup(group, numberMax, levelId, focus));
  }
  lines.push("Corrigés de toutes les fiches");
  lines.push("Conditions d'utilisation");
  lines.push("PDF A4 prêt à imprimer");
  return lines;
}

function labelForGroup(
  group: ActivityGroup,
  numberMax: number,
  levelId?: LevelId,
  focus?: PackConfig["focus"],
): string {
  if (focus === "noel" && group === "nombres") {
    return "Compter jusqu'à 10 : boules, cadeaux, relier et colorier";
  }
  if (focus === "noel" && group === "vocab") {
    return "Images de Noël à relier, écrire ou coller";
  }
  if (focus === "noel" && group === "lettres") {
    return "Lettres des mots de Noël à tracer et à retrouver";
  }
  if (focus === "nouvel-an-chinois") {
    const upTo = numberMax <= 5 ? 5 : 10;
    if (group === "nombres") {
      return "Compter jusqu'à " + upTo + " : lanternes, raviolis, enveloppes, pétards et chèvres";
    }
    if (group === "graphisme") return "Graphisme : lanternes, dragon, écailles, feu d'artifice et danse du lion";
    if (group === "vocab") return "Mots de la fête à relier, coller ou écrire";
    if (group === "lettres") return "Tracer, trouver la première lettre et écrire";
    if (group === "atelier") {
      return levelId === "MS"
        ? "Lanterne à décorer, gommettes et suites logiques"
        : "Lanterne à décorer et suites logiques";
    }
    if (group === "coloriage") return "Coloriages au trait : la chèvre et le lion";
  }
  if (focus === "hiver" && group === "nombres") {
    return "Compter les flocons et la neige";
  }
  if (focus === "hiver" && group === "graphisme") {
    return "Graphisme : branches de flocon à repasser";
  }
  if (focus === "hiver" && group === "atelier") {
    return "Formes du bonhomme et émotions sans lecture";
  }
  if (group === "nombres" && numberMax <= 5) {
    return "Nombres jusqu'à 5 : compter, tracer et suites";
  }
  if (levelId === "PS" && group === "vocab") {
    return "Fiches de vocabulaire : relier l'image au mot et étiquettes";
  }
  if (levelId === "PS" && group === "dominos") return "Jeu à découper";
  return GROUP_LABEL[group];
}

function asBytes(buffer: ArrayBuffer): Uint8Array {
  return new Uint8Array(buffer);
}

async function loadDataUrl(root: string, publicPath: string): Promise<string | null> {
  const relative = publicPath.replace(/^\//, "");
  const file = path.join(root, "public", relative);
  if (!existsSync(file)) return null;
  try {
    const buffer = await sharp(file)
      .resize({ width: 640, height: 640, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 72, mozjpeg: true })
      .toBuffer();
    return `data:image/jpeg;base64,${buffer.toString("base64")}`;
  } catch {
    return `data:image/png;base64,${readFileSync(file).toString("base64")}`;
  }
}

// Pack Nouvel An chinois : recadrage sur le dessin (canal alpha) en pleine
// résolution, puis réduction. Les traits gardent leur transparence pour que le
// remplissage du corrigé reste visible derrière.
async function loadNouvelAnImage(
  root: string,
  publicPath: string,
  keepAlpha: boolean,
): Promise<string | null> {
  const file = path.join(root, "public", publicPath.replace(/^\//, ""));
  if (!existsSync(file)) return null;
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((data[(y * width + x) * channels + 3] ?? 0) <= 16) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  let image = sharp(file);
  if (maxX >= minX && maxY >= minY) {
    image = image.extract({ left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 });
  }
  image = image.resize({ width: 800, height: 800, fit: "inside", withoutEnlargement: true });
  if (keepAlpha) {
    const buffer = await image.png({ compressionLevel: 9 }).toBuffer();
    return "data:image/png;base64," + buffer.toString("base64");
  }
  const buffer = await image.flatten({ background: "#ffffff" }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  return "data:image/jpeg;base64," + buffer.toString("base64");
}

// PNG qui garde sa transparence (illustrations du pack hiver).
async function loadPngDataUrl(root: string, publicPath: string): Promise<string | null> {
  const file = path.join(root, "public", publicPath.replace(/^\//, ""));
  if (!existsSync(file)) return null;
  try {
    const buffer = await sharp(file)
      .resize({ width: 480, height: 480, fit: "inside", withoutEnlargement: true })
      .png({ compressionLevel: 9, palette: true })
      .toBuffer();
    return `data:image/png;base64,${buffer.toString("base64")}`;
  } catch {
    return `data:image/png;base64,${readFileSync(file).toString("base64")}`;
  }
}

// Enlève le blanc autour du dessin pour que l'objet, pas le cadre 16:9, occupe la case.
async function trimDataUrl(dataUrl: string): Promise<string> {
  const marker = ";base64,";
  const start = dataUrl.indexOf(marker);
  if (start < 0) return dataUrl;
  const input = Buffer.from(dataUrl.slice(start + marker.length), "base64");
  try {
    const { data, info } = await sharp(input)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const { width, height, channels } = info;
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const index = (y * width + x) * channels;
        const red = data[index] ?? 255;
        const green = data[index + 1] ?? 255;
        const blue = data[index + 2] ?? 255;
        const alpha = data[index + 3] ?? 255;
        if (alpha < 16 || (red >= 248 && green >= 248 && blue >= 248)) continue;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
    if (maxX < minX || maxY < minY) return dataUrl;
    const pad = 8;
    const left = Math.max(0, minX - pad);
    const top = Math.max(0, minY - pad);
    const right = Math.min(width - 1, maxX + pad);
    const bottom = Math.min(height - 1, maxY + pad);
    const cropW = right - left + 1;
    const cropH = bottom - top + 1;
    if (cropW > width * 0.94 && cropH > height * 0.94) return dataUrl;
    const out = await sharp(input)
      .extract({ left, top, width: cropW, height: cropH })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 76, mozjpeg: true })
      .toBuffer();
    return `data:image/jpeg;base64,${out.toString("base64")}`;
  } catch {
    return dataUrl;
  }
}

export function wordsForPack(config: PackConfig): VocabWord[] {
  const theme = getVocabTheme(config.themeId);
  const listed =
    config.wordIds && config.wordIds.length > 0
      ? config.wordIds.map((id) => {
          const word = theme.words.find((item) => item.id === id);
          if (!word) {
            throw new Error(`Le mot ${id} n'est pas dans le thème ${config.themeId}.`);
          }
          return word;
        })
      : [...theme.words];
  const allow =
    config.allowWordIds && config.allowWordIds.length > 0 ? new Set(config.allowWordIds) : null;
  const block = new Set(config.blockWordIds ?? []);
  const unique: VocabWord[] = [];
  const seen = new Set<string>();
  for (const word of listed) {
    if (allow && !allow.has(word.id)) continue;
    if (block.has(word.id)) continue;
    if (seen.has(word.id)) continue;
    seen.add(word.id);
    unique.push(word);
  }
  if (unique.length < 2) {
    throw new Error("Le thème du pack doit garder au moins deux mots.");
  }
  return unique;
}

function drawingsByTheme(config: PackConfig): MysteryDrawing[] {
  const offered = drawingsForLevel(DRAWINGS, config.levelId as ColoringLevelId);
  const wanted = DRAWING_THEME[config.themeId];
  const themed = wanted ? offered.filter((item) => item.theme === wanted) : [];
  if (themed.length > 0) return themed;
  if (offered.length > 0) return offered;
  return [...DRAWINGS];
}

function resolveDrawings(config: PackConfig, warnings: string[]): MysteryDrawing[] {
  if (config.drawingIds && config.drawingIds.length > 0) {
    const found: MysteryDrawing[] = [];
    for (const id of config.drawingIds) {
      const drawing = findDrawing(id);
      if (!drawing) {
        warnings.push(`Dessin absent du catalogue: ${id}`);
        continue;
      }
      found.push(drawing);
    }
    if (found.length > 0) return found;
  }
  return drawingsByTheme(config);
}

function vocabSheet(
  config: PackConfig,
  templateId: string,
  script: ScriptId,
  words: VocabWord[],
  themeLabel: string,
  seed: number,
  images: Record<string, string>,
  variant: "eleve" | "corrige",
): Uint8Array {
  const sheet = generateVocabSheet({
    templateId,
    themeId: config.themeId,
    script,
    seed,
    words: words.map((word) => ({ id: word.id, label: word.label })),
    // Pack généré par l'admin : tous les modèles sont autorisés.
    entitlements: atelierFicheEntitlements(true),
  });
  sheet.themeTitle = themeLabel;
  return asBytes(buildVocabPdf(sheet, variant, images));
}

function addVocab(
  activities: Activity[],
  input: {
    config: PackConfig;
    templateId: string;
    script: ScriptId;
    words: VocabWord[];
    themeLabel: string;
    seed: number;
    images: Record<string, string>;
    label: string;
    priority: number;
  },
) {
  activities.push({
    label: input.label,
    group: "vocab",
    priority: input.priority,
    student: vocabSheet(
      input.config,
      input.templateId,
      input.script,
      input.words,
      input.themeLabel,
      input.seed,
      input.images,
      "eleve",
    ),
    answer: vocabSheet(
      input.config,
      input.templateId,
      input.script,
      input.words,
      input.themeLabel,
      input.seed,
      input.images,
      "corrige",
    ),
  });
}

function countChoices(
  levelId: LevelId,
  words: VocabWord[],
  unique: boolean,
  shift = 0,
  reverse = false,
): CustomMathChoices {
  const level = getMathLevel(levelId);
  const span = level.countMax - level.countMin + 1;
  const items = [];
  if (unique) {
    for (let step = 0; step < span; step += 1) {
      const count = reverse ? level.countMax - step : level.countMin + step;
      items.push({ count, imageId: words[(step + shift) % words.length]?.id ?? null });
    }
  } else {
    for (let index = 0; index < 6; index += 1) {
      const step = reverse ? span - 1 - (index % span) : index % span;
      items.push({
        count: level.countMin + step,
        imageId: words[(index + shift) % words.length]?.id ?? null,
      });
    }
  }
  // En PS la quantité affichée ne dépend que de l'ordre des cases.
  // On le mélange pour que deux séries ne montrent pas les mêmes dés.
  if (levelId === "PS") {
    return {
      kind: "counts",
      items: shuffle(items, createRng(80 + shift * 13 + (reverse ? 7 : 1))),
    };
  }
  return { kind: "counts", items };
}

function pairChoices(
  levelId: LevelId,
  words: VocabWord[],
  unique: boolean,
  shift = 0,
): CustomMathChoices {
  const level = getMathLevel(levelId);
  const items: Extract<CustomMathChoices, { kind: "pairs" }>["items"] = [];
  const sums = new Set<number>();
  let index = 0;
  // En PS, un total au-dessus de 5 ne peut pas devenir une constellation de dé.
  const sumMax = levelId === "PS" ? Math.min(5, level.addMax * 2) : level.addMax * 2;
  for (let left = level.addMin; left <= level.addMax; left += 1) {
    for (let right = level.addMax; right >= level.addMin; right -= 1) {
      const sum = left + right;
      if (sum > sumMax) continue;
      if (unique && sums.has(sum)) continue;
      sums.add(sum);
      items.push({
        left,
        right,
        leftImageId: words[(index + shift) % words.length]?.id ?? null,
        rightImageId: words[(index + shift + 3) % words.length]?.id ?? null,
      });
      index += 1;
      if (items.length >= 6) {
        return { kind: "pairs", items };
      }
    }
  }
  if (items.length === 0) {
    throw new Error("Aucun domino possible pour ce niveau.");
  }
  return { kind: "pairs", items };
}

function arrayChoices(levelId: LevelId, words: VocabWord[]): CustomMathChoices {
  const level = getMathLevel(levelId);
  const items: Extract<CustomMathChoices, { kind: "arrays" }>["items"] = [];
  let index = 0;
  for (const rows of level.tables) {
    for (let cols = 2; cols <= Math.min(level.colsMax, 5); cols += 1) {
      items.push({
        rows,
        cols,
        imageId: words[index % words.length]?.id ?? null,
      });
      index += 1;
      if (items.length >= 6) return { kind: "arrays", items };
    }
  }
  return { kind: "arrays", items };
}

const trimmedCache = new Map<string, string>();

async function trimmedImageMap(images: Record<string, string>): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [url, data] of Object.entries(images)) {
    let next = trimmedCache.get(data);
    if (!next) {
      next = await trimDataUrl(data);
      trimmedCache.set(data, next);
    }
    out[url] = next;
  }
  return out;
}

async function addMath(
  activities: Activity[],
  input: {
    templateId: string;
    levelId: LevelId;
    seed: number;
    choices: CustomMathChoices;
    images: Record<string, string>;
    label: string;
    group: ActivityGroup;
    priority: number;
  },
) {
  const template = getMathTemplate(input.templateId);
  if (!template.levels.includes(input.levelId)) return;
  const notation = input.levelId === "PS" ? "points" : "digits";
  const fillsPicture =
    input.templateId === "compter-gommettes" ||
    input.templateId === "coller-gommettes" ||
    input.templateId === "jeu-decoupage" ||
    (notation === "digits" &&
      (input.templateId === "dominos-somme" || input.templateId === "dominos-associer"));
  const images = fillsPicture ? await trimmedImageMap(input.images) : input.images;
  const make = (variant: "eleve" | "corrige") => {
    const sheet = generateMathSheet({
      templateId: input.templateId,
      levelId: input.levelId,
      seed: input.seed,
      custom: input.choices,
      // Pack généré par l'admin : tous les modèles sont autorisés.
      entitlements: atelierFicheEntitlements(true),
    });
    return asBytes(buildMathPdf(sheet, variant, images, { notation }));
  };
  activities.push({
    label: input.label,
    group: input.group,
    priority: input.priority,
    student: make("eleve"),
    answer: make("corrige"),
  });
}

function packPrompt(levelId: LevelId): PromptKind {
  const allowed = new Set(promptKindsForLevel(levelId as ColoringLevelId).map((item) => item.id));
  const preferred: PromptKind =
    levelId === "PS"
      ? "symbol"
      : levelId === "MS" || levelId === "GS"
        ? "number"
        : levelId === "CP"
          ? "addition"
          : "multiplication";
  if (allowed.has(preferred)) return preferred;
  return "number";
}

function packSimplify(levelId: LevelId): "off" | "regions" {
  if (levelId === "MS" || levelId === "GS") return "regions";
  return "off";
}

function tryColoring(
  drawing: MysteryDrawing,
  levelId: LevelId,
  kind: PromptKind,
  seed: number,
): { student: Uint8Array; answer: Uint8Array } | null {
  try {
    const sheet = generateMysterySheet({
      drawing,
      levelId: levelId as ColoringLevelId,
      promptKind: kind,
      seed,
      simplify: packSimplify(levelId),
      cellSize: "l",
    });
    return {
      student: asBytes(buildMysteryPdf(drawing, sheet, "eleve")),
      answer: asBytes(buildMysteryPdf(drawing, sheet, "corrige")),
    };
  } catch {
    return null;
  }
}

const STUDENT_PAGES = 20;

const VOCAB_SPECS: ReadonlyArray<{
  templateId: string;
  script: ScriptId;
  start: number;
  label: string;
}> = [
  { templateId: "relier-image-mot", script: "script", start: 0, label: "Relier, script" },
  { templateId: "relier-image-mot", script: "capitales", start: 4, label: "Relier, capitales" },
  { templateId: "ecrire-le-mot", script: "script", start: 2, label: "Écrire, script" },
  { templateId: "ecrire-le-mot", script: "capitales", start: 5, label: "Écrire, capitales" },
  { templateId: "etiquettes-a-decouper", script: "script", start: 1, label: "Étiquettes, script" },
  {
    templateId: "etiquettes-a-decouper",
    script: "capitales",
    start: 3,
    label: "Étiquettes, capitales",
  },
];

type MathSpec = {
  templateId: string;
  label: string;
  group: ActivityGroup;
  shift: number;
  reverse?: boolean;
  unique?: boolean;
};

const MATH_SPECS: readonly MathSpec[] = [
  { templateId: "compter-gommettes", label: "Compter, série 1", group: "gommettes", shift: 0 },
  {
    templateId: "compter-gommettes",
    label: "Compter, série 2",
    group: "gommettes",
    shift: 3,
    reverse: true,
  },
  { templateId: "coller-gommettes", label: "Coller, série 1", group: "gommettes", shift: 1 },
  {
    templateId: "coller-gommettes",
    label: "Coller, série 2",
    group: "gommettes",
    shift: 4,
    reverse: true,
  },
  { templateId: "dominos-somme", label: "Dominos", group: "dominos", shift: 0 },
  {
    templateId: "dominos-associer",
    label: "Associer le résultat",
    group: "dominos",
    shift: 2,
    unique: true,
  },
  {
    templateId: "jeu-decoupage",
    label: "Jeu à découper",
    group: "dominos",
    shift: 1,
    unique: true,
  },
];

const FILLER_MATH: readonly MathSpec[] = [
  { templateId: "compter-gommettes", label: "Compter, série 3", group: "gommettes", shift: 2 },
  {
    templateId: "coller-gommettes",
    label: "Coller, série 3",
    group: "gommettes",
    shift: 5,
    reverse: true,
  },
  { templateId: "dominos-somme", label: "Dominos, autre série", group: "dominos", shift: 3 },
  {
    templateId: "dominos-associer",
    label: "Associer, autre série",
    group: "dominos",
    shift: 4,
    unique: true,
  },
  {
    templateId: "jeu-decoupage",
    label: "Découpage, autre série",
    group: "dominos",
    shift: 3,
    unique: true,
  },
];

const FILLER_VOCAB: ReadonlyArray<{
  templateId: string;
  script: ScriptId;
  start: number;
  label: string;
}> = [
  { templateId: "relier-image-mot", script: "script", start: 3, label: "Relier, autre série" },
  { templateId: "ecrire-le-mot", script: "capitales", start: 1, label: "Écrire, autre série" },
];

function wordWindow(words: VocabWord[], start: number): VocabWord[] {
  const size = Math.min(4, words.length);
  const picked: VocabWord[] = [];
  for (let step = 0; step < words.length && picked.length < size; step += 1) {
    const word = words[(start + step) % words.length];
    if (word && !picked.some((item) => item.id === word.id)) picked.push(word);
  }
  return picked;
}

function mathChoices(spec: MathSpec, levelId: LevelId, words: VocabWord[]): CustomMathChoices {
  const early = levelId === "PS" || levelId === "MS";
  if (spec.templateId === "dominos-somme" || spec.templateId === "dominos-associer") {
    return pairChoices(levelId, words, spec.unique ?? false, spec.shift);
  }
  if (spec.templateId === "jeu-decoupage") {
    return early
      ? countChoices(levelId, words, true, spec.shift, spec.reverse ?? false)
      : pairChoices(levelId, words, true, spec.shift);
  }
  if (spec.templateId === "tableaux-multiplication") {
    return arrayChoices(levelId, words);
  }
  return countChoices(levelId, words, false, spec.shift, spec.reverse ?? false);
}

function initialLetter(label: string): string {
  const plain = label
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/^[^a-zA-Z]+/, "");
  return (plain[0] ?? "").toLocaleUpperCase("fr-FR");
}

async function prepareLetterPack(
  config: PackConfig,
  root: string,
): Promise<{ activities: Activity[]; images: string[]; themeLabel: string; warnings: string[] }> {
  const warnings: string[] = [];
  const pictures: PictureWord[] = [];
  const images: Record<string, string> = {};
  for (const item of LETTER_PICTURES) {
    const word = getBankWord(item.id);
    if (!word) throw new Error(`Mot introuvable pour la lettre ${item.letter}: ${item.id}`);
    if (initialLetter(word.label) !== item.letter) {
      throw new Error(`L'image ${item.id} ne commence pas par ${item.letter}.`);
    }
    const data = await loadDataUrl(root, word.imageUrl);
    if (!data) throw new Error(`Image absente: ${word.imageUrl}`);
    images[word.imageUrl] = await trimDataUrl(data);
    pictures.push({ letter: item.letter, label: word.label, imageUrl: word.imageUrl });
  }
  const built = buildLetterSheets(pictures, images, config.seed);
  return {
    activities: built.map((item) => ({
      label: item.label,
      group: item.group,
      priority: 1,
      student: item.student,
      answer: item.answer,
    })),
    images: Object.values(images).slice(0, 6),
    themeLabel: config.themeLabel ?? "Lettres et alphabet",
    warnings,
  };
}

async function prepareNumberPack(
  config: PackConfig,
  root: string,
): Promise<{ activities: Activity[]; images: string[]; themeLabel: string; warnings: string[] }> {
  const warnings: string[] = [];
  const words = wordsForPack(config);
  const images: Record<string, string> = {};
  for (const word of words) {
    const data = await loadDataUrl(root, word.imageUrl);
    if (!data) {
      warnings.push(`Image absente: ${word.imageUrl}`);
      continue;
    }
    images[word.imageUrl] = await trimDataUrl(data);
  }
  if (Object.keys(images).length < 2) {
    throw new Error("Aucune image du thème n'a été trouvée dans public/assets.");
  }
  const usable = words.filter((word) => images[word.imageUrl]);
  const built = buildNumberSheets(
    usable.map((word) => ({ label: word.label, imageUrl: word.imageUrl })),
    images,
    config.seed,
    {
      max: config.numberMax ?? 10,
      levelLabel: config.subtitle ?? "Moyenne section",
    },
  );
  return {
    activities: built.map((item) => ({
      label: item.label,
      group: item.group,
      priority: 1,
      student: item.student,
      answer: item.answer,
    })),
    images: Object.values(images).slice(0, 6),
    themeLabel: config.themeLabel ?? "Nombres jusqu'à 10",
    warnings,
  };
}

const NOEL_COVER = [
  "/assets/packs/noel/sapin.png",
  "/assets/packs/noel/cadeau.png",
  "/assets/packs/noel/boule.png",
  "/assets/packs/noel/lutin.png",
  "/assets/packs/noel/renne.png",
  "/assets/packs/noel/pere-noel.png",
];

async function prepareNoelPack(
  config: PackConfig,
  root: string,
): Promise<{ activities: Activity[]; images: string[]; themeLabel: string; warnings: string[] }> {
  const warnings: string[] = [];
  const words = wordsForPack(config);
  const images: Record<string, string> = {};
  const urls = [...words.map((word) => word.imageUrl), ...NOEL_COVER];
  for (const url of urls) {
    if (images[url]) continue;
    const data = await loadDataUrl(root, url);
    if (!data) {
      warnings.push(`Image absente: ${url}`);
      continue;
    }
    images[url] = await trimDataUrl(data);
  }
  const usable = words.filter((word) => images[word.imageUrl]);
  if (usable.length < 8) {
    throw new Error("Aucune image du thème n'a été trouvée dans public/assets.");
  }
  const built = buildNoelSheets(usable, images, config.seed, config.subtitle ?? "MS-GS");
  return {
    activities: built.map((item) => ({
      label: item.label,
      group: item.group,
      priority: 1,
      student: item.student,
      answer: item.answer,
    })),
    images: NOEL_COVER.map((url) => images[url]).filter((item): item is string => Boolean(item)),
    themeLabel: config.themeLabel ?? "Noël",
    warnings,
  };
}


// Couverture : des images bien visibles sur fond blanc (plus de paysage de
// neige blanc sur blanc, ni de tas de neige ou de feuille givrée).
const HIVER_COVER = [
  HIVER_ASSETS.flocon,
  HIVER_ASSETS.bonhomme,
  HIVER_ASSETS.bonnet,
  HIVER_ASSETS.floconViolet,
  HIVER_ASSETS.moufle,
  HIVER_ASSETS.sapin,
];

// Dessins qui gardent leur transparence (fond jaune du corrigé visible).
const HIVER_TRANSPARENT = new Set<string>([
  HIVER_ASSETS.bonhommeSimpleTrait,
  HIVER_ASSETS.floconTrait,
  HIVER_ASSETS.emotionJoie,
  HIVER_ASSETS.emotionTristesse,
  HIVER_ASSETS.emotionColere,
  HIVER_ASSETS.emotionSurprise,
]);

// Illustrations utilisées dans les fiches, en plus de la couverture.
const HIVER_PAGES = [
  HIVER_ASSETS.bonhommeTrait,
  HIVER_ASSETS.bonhommeSimpleTrait,
  HIVER_ASSETS.floconTrait,
  HIVER_ASSETS.emotionJoie,
  HIVER_ASSETS.emotionTristesse,
  HIVER_ASSETS.emotionColere,
  HIVER_ASSETS.emotionSurprise,
  HIVER_ASSETS.teteSansBouche,
  HIVER_ASSETS.enfantJoie,
  HIVER_ASSETS.enfantTristesse,
  HIVER_ASSETS.enfantColere,
  HIVER_ASSETS.enfantSurprise,
];

async function prepareHiverPack(
  config: PackConfig,
  root: string,
): Promise<{ activities: Activity[]; images: string[]; themeLabel: string; warnings: string[] }> {
  const warnings: string[] = [];
  const words = wordsForPack(config);
  const images: Record<string, string> = {};
  const urls = [...words.map((word) => word.imageUrl), ...HIVER_COVER, ...HIVER_PAGES];
  for (const url of urls) {
    if (images[url]) continue;
    const own = url.startsWith("/assets/packs/hiver/");
    const data = HIVER_TRANSPARENT.has(url)
      ? await loadPngDataUrl(root, url)
      : await loadDataUrl(root, url);
    if (!data) {
      warnings.push(`Image absente: ${url}`);
      continue;
    }
    // Les illustrations du pack hiver sont déjà recadrées et centrées.
    images[url] = own ? data : await trimDataUrl(data);
  }
  const usable = words.filter((word) => images[word.imageUrl]);
  if (usable.length < 2) {
    throw new Error("Aucune image du thème n'a été trouvée dans public/assets.");
  }
  const built = buildHiverSheets(usable, images, config.seed, config.levelId);
  return {
    activities: built.map((item) => ({
      label: item.label,
      group: item.group,
      priority: 1,
      student: item.student,
      answer: item.answer,
    })),
    images: HIVER_COVER.map((url) => images[url]).filter((item): item is string => Boolean(item)),
    themeLabel: config.themeLabel ?? "Flocons et bonhomme de neige",
    warnings,
  };
}

async function prepareNouvelAnPack(
  config: PackConfig,
  root: string,
): Promise<{ activities: Activity[]; images: string[]; themeLabel: string; warnings: string[] }> {
  if (config.levelId !== "MS" && config.levelId !== "GS") {
    throw new Error("Le pack Nouvel An chinois existe en MS et en GS.");
  }
  const warnings: string[] = [];
  const images: Record<string, string> = {};
  const urls = [
    ...wordsForPack(config).map((word) => word.imageUrl),
    ...Object.values(NOUVEL_AN_ASSETS),
  ];
  for (const url of urls) {
    if (images[url]) continue;
    const keepAlpha = /\/(trait-[a-z-]+|lanterne-vide)\.png$/.test(url);
    const data = await loadNouvelAnImage(root, url, keepAlpha);
    if (!data) {
      warnings.push("Image absente: " + url);
      continue;
    }
    images[url] = data;
  }
  const missing = Object.values(NOUVEL_AN_ASSETS).filter((url) => !images[url]);
  if (missing.length > 0) throw new Error("Images manquantes : " + missing.join(", "));
  const built = buildNouvelAnSheets(images, config.seed, config.levelId);
  return {
    activities: built.map((item) => ({
      label: item.label,
      group: item.group,
      priority: 1,
      student: item.student,
      answer: item.answer,
    })),
    images: NOUVEL_AN_COVER.map((url) => images[url]).filter((item): item is string => Boolean(item)),
    themeLabel: config.themeLabel ?? "Nouvel An chinois",
    warnings,
  };
}

export async function prepareActivities(
  config: PackConfig,
  root: string,
): Promise<{ activities: Activity[]; images: string[]; themeLabel: string; warnings: string[] }> {
  if (config.focus === "lettres") return prepareLetterPack(config, root);
  if (config.focus === "nombres") return prepareNumberPack(config, root);
  if (config.focus === "noel") return prepareNoelPack(config, root);
  if (config.focus === "hiver") return prepareHiverPack(config, root);
  if (config.focus === "nouvel-an-chinois") return prepareNouvelAnPack(config, root);
  const theme = getVocabTheme(config.themeId);
  const themeLabel = config.themeLabel ?? theme.title;
  const words = wordsForPack(config);
  const warnings: string[] = [];
  const images: Record<string, string> = {};
  for (const word of words) {
    const data = await loadDataUrl(root, word.imageUrl);
    if (!data) {
      warnings.push(`Image absente: ${word.imageUrl}`);
      continue;
    }
    images[word.imageUrl] = data;
  }
  if (Object.keys(images).length === 0) {
    throw new Error("Aucune image du thème n'a été trouvée dans public/assets.");
  }

  const activities: Activity[] = [];
  const levelId = config.levelId;
  const ps = levelId === "PS";
  // En PS : pas d'écriture, pas d'addition. D'autres ateliers complètent les 20 fiches.
  const vocabSpecs = ps
    ? VOCAB_SPECS.filter((spec) => spec.templateId !== "ecrire-le-mot")
    : VOCAB_SPECS;
  const mathSpecs = ps
    ? MATH_SPECS.filter(
        (spec) => spec.templateId !== "dominos-somme" && spec.templateId !== "dominos-associer",
      )
    : MATH_SPECS;
  const fillerMath = ps
    ? FILLER_MATH.filter(
        (spec) => spec.templateId !== "dominos-somme" && spec.templateId !== "dominos-associer",
      )
    : FILLER_MATH;
  const fillerVocab = ps
    ? FILLER_VOCAB.filter((spec) => spec.templateId !== "ecrire-le-mot")
    : FILLER_VOCAB;
  vocabSpecs.forEach((spec, index) => {
    const picked = wordWindow(words, spec.start);
    if (picked.length < 2) return;
    addVocab(activities, {
      config,
      templateId: spec.templateId,
      script: spec.script,
      words: picked,
      themeLabel,
      seed: config.seed + index,
      images,
      label: spec.label,
      priority: 1,
    });
  });

  const addMathSpec = async (spec: MathSpec, seed: number) => {
    await addMath(activities, {
      templateId: spec.templateId,
      levelId,
      seed,
      choices: mathChoices(spec, levelId, words),
      images,
      label: spec.label,
      group: spec.group,
      priority: 1,
    });
  };
  for (let index = 0; index < mathSpecs.length; index += 1) {
    const spec = mathSpecs[index];
    if (spec) await addMathSpec(spec, config.seed + 10 + index);
  }
  if (getMathLevel(levelId).tables.length > 0 && activities.length < STUDENT_PAGES) {
    await addMath(activities, {
      templateId: "tableaux-multiplication",
      levelId,
      seed: config.seed + 30,
      choices: arrayChoices(levelId, words),
      images,
      label: "Tableaux de multiplication",
      group: "tableaux",
      priority: 1,
    });
  }

  const drawings = resolveDrawings(config, warnings).filter((drawing) => {
    if (levelId !== "PS") return true;
    return drawingEdge(drawing) <= 10;
  });
  const colorLimit = levelId === "PS" ? 1 : drawings.length;
  const kind = packPrompt(levelId);
  for (
    let index = 0;
    index < drawings.length && index < colorLimit && activities.length < STUDENT_PAGES;
    index += 1
  ) {
    const drawing = drawings[index];
    if (!drawing) continue;
    const built = tryColoring(drawing, levelId, kind, config.seed + 40 + index);
    if (!built) {
      warnings.push(`Coloriage ignoré: ${drawing.id}`);
      continue;
    }
    activities.push({
      label: `Coloriage, ${drawing.title}`,
      group: "coloriage",
      priority: 1,
      student: built.student,
      answer: built.answer,
    });
  }

  if (ps && activities.length < STUDENT_PAGES) {
    const usable = words.filter((word) => images[word.imageUrl]);
    const extras = await buildPsExtraSheets(usable, images, config.seed + 90);
    for (const extraSheet of extras) {
      if (activities.length >= STUDENT_PAGES) break;
      activities.push({
        label: extraSheet.label,
        group: "atelier",
        priority: 1,
        student: extraSheet.student,
        answer: extraSheet.answer,
      });
    }
  }

  let extra = 0;
  while (activities.length < STUDENT_PAGES && extra < fillerMath.length + fillerVocab.length) {
    if (extra < fillerMath.length) {
      const spec = fillerMath[extra];
      extra += 1;
      if (!spec) break;
      await addMathSpec(spec, config.seed + 60 + extra);
      continue;
    }
    const spec = fillerVocab[extra - fillerMath.length];
    extra += 1;
    if (!spec) break;
    const picked = wordWindow(words, spec.start);
    if (picked.length < 2) continue;
    addVocab(activities, {
      config,
      templateId: spec.templateId,
      script: spec.script,
      words: picked,
      themeLabel,
      seed: config.seed + 80 + extra,
      images,
      label: spec.label,
      priority: 1,
    });
  }
  if (activities.length !== STUDENT_PAGES) {
    throw new Error(
      `Le pack prépare ${activities.length} fiches. Il en faut ${STUDENT_PAGES}, sans page en double.`,
    );
  }

  return {
    activities,
    images: Object.values(images).slice(0, 6),
    themeLabel,
    warnings,
  };
}
