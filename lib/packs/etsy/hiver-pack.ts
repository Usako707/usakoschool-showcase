import type { jsPDF } from "jspdf";

import { drawingFromPixelSecret } from "@/lib/coloriages/pixel-secret";
import { generateMysterySheet } from "@/lib/coloriages/generate";
import { buildMysteryPdf } from "@/lib/coloriages/pdf";
import { createRng, shuffle } from "@/lib/coloriages/rng";
import { INK } from "@/lib/fiches/pdf-kit";
import {
  colorPage,
  countPage,
  linkPage,
  unalignAnswers,
  type CountWord,
  type NumberTone,
} from "@/lib/packs/etsy/number-pack";
import { drawPhoto, openPackSheet, sheetPair, type SheetVariant } from "@/lib/packs/etsy/worksheet";
import type { VocabWord } from "@/lib/vocabulaire/types";
import type { LevelId } from "@/lib/gommettes/types";

export type HiverSheet = {
  label: string;
  group: "nombres" | "graphisme" | "atelier" | "coloriage";
  student: Uint8Array;
  answer: Uint8Array;
};

const TRACE: [number, number, number] = [150, 156, 172];
const CARD: [number, number, number] = [150, 168, 198];

// Illustrations du pack (générées puis retouchées, fond blanc).
export const HIVER_ASSETS = {
  bonhomme: "/assets/packs/hiver/bonhomme.png",
  bonnet: "/assets/packs/hiver/bonnet.png",
  moufle: "/assets/packs/hiver/moufle.png",
  bonhommeTrait: "/assets/packs/hiver/bonhomme-trait.png",
  bonhommeSimpleTrait: "/assets/packs/hiver/bonhomme-simple-trait.png",
  flocon: "/assets/packs/hiver/flocon.png",
  floconViolet: "/assets/packs/hiver/flocon-violet.png",
  floconTrait: "/assets/packs/hiver/flocon-trait.png",
  sapin: "/assets/packs/hiver/sapin.png",
  emotionJoie: "/assets/packs/hiver/emotion-joie.png",
  emotionTristesse: "/assets/packs/hiver/emotion-tristesse.png",
  emotionColere: "/assets/packs/hiver/emotion-colere.png",
  emotionSurprise: "/assets/packs/hiver/emotion-surprise.png",
  teteSansBouche: "/assets/packs/hiver/tete-sans-bouche.png",
  enfantJoie: "/assets/packs/hiver/enfant-joie.png",
  enfantTristesse: "/assets/packs/hiver/enfant-tristesse.png",
  enfantColere: "/assets/packs/hiver/enfant-colere.png",
  enfantSurprise: "/assets/packs/hiver/enfant-surprise.png",
} as const;

const TRACE_TIP: [number, number, number] = [92, 98, 120];

// Deux couleurs au moins, même en petite section : branches bleues, coeur et
// pointes violets.
const FLOCON = [
  "................",
  ".......kk.......",
  "......bbbb......",
  ".......bb.......",
  "...k...bb...k...",
  "...bb.bbbb.bb...",
  "....bbkkkkbb....",
  ".kbbbbkkkkbbbbk.",
  "....bbkkkkbb....",
  "...bb.bbbb.bb...",
  "...k...bb...k...",
  ".......bb.......",
  "......bbbb......",
  ".......kk.......",
  "................",
  "................",
];

// Chapeau et boutons noirs, corps bleu clair, écharpe rouge, nez orange.
const BONHOMME = [
  "................",
  ".....kkkkkk.....",
  ".....kkkkkk.....",
  ".....kkkkkk.....",
  "...kkkkkkkkkk...",
  ".....bbbbbb.....",
  "....bbkbbkbb....",
  "....bbbbbbbb....",
  "....bbbbbooo....",
  "....bbbbbbbb....",
  ".....bbbbbb.....",
  "....ssssssss....",
  "....ssssssss....",
  "...bbbbbbbsbb...",
  "..bbbbbbbbsbbb..",
  "..bbbbbkbbsbbb..",
  "..bbbbbbbbbbbb..",
  "..bbbbbkbbbbbb..",
  "..bbbbbbbbbbbb..",
  "..bbbbbkbbbbbb..",
  "...bbbbbbbbbb...",
  "....bbbbbbbb....",
  "................",
];

const COLOR_INDEX: Record<string, number> = {
  ".": 1,
  b: 2,
  k: 3,
  o: 4,
  s: 5,
};

type EmotionId = "joie" | "tristesse" | "colere" | "peur" | "surprise";

const EMOTIONS: Array<{ id: EmotionId; label: string }> = [
  { id: "joie", label: "joie" },
  { id: "tristesse", label: "tristesse" },
  { id: "colere", label: "colere" },
  { id: "peur", label: "peur" },
  { id: "surprise", label: "surprise" },
];

function footer(levelLabel: string): string {
  return `Usako School · ${levelLabel}`;
}

function levelMax(levelId: LevelId): number {
  if (levelId === "PS") return 3;
  if (levelId === "MS") return 5;
  return 10;
}

function levelLabelOf(levelId: LevelId): string {
  if (levelId === "PS") return "Petite section";
  if (levelId === "MS") return "Moyenne section";
  return "Grande section";
}

function counted(word: CountWord, counts: number[]): Array<{ count: number; word: CountWord }> {
  return counts.map((count) => ({ count, word }));
}

function strokeOpen(
  pdf: jsPDF,
  points: Array<[number, number]>,
  variant: SheetVariant,
  strong = false,
  clean = false,
) {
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
  // strong : petits V des flocons, plus foncés et plus épais pour bien se voir.
  // clean : pointillés réguliers, un seul ton, sans point de départ (GS).
  pdf.setDrawColor(...(variant === "corrige" ? INK : strong || clean ? TRACE_TIP : TRACE));
  pdf.setLineWidth(variant === "corrige" ? 1.2 : clean ? 1.15 : strong ? 1.35 : 1.05);
  pdf.setLineDashPattern(
    variant === "corrige" ? [] : clean ? [1.5, 1.5] : strong ? [1.6, 1.6] : [1.2, 2.4],
    0,
  );
  pdf.lines(relative, start[0], start[1], [1, 1], "S", false);
  pdf.setLineDashPattern([], 0);
  if (clean) return;
  pdf.setFillColor(...INK);
  pdf.circle(start[0], start[1], 1.15, "F");
}

// Chaque tracé part du point noir. Les branches vont du centre vers le bout,
// les petits V se tracent d'un seul geste.
type FlakeStroke = { points: Array<[number, number]>; tip: boolean };

function snowflakeArms(
  cx: number,
  cy: number,
  radius: number,
  mode: "droits" | "croix" | "etoiles",
): FlakeStroke[] {
  const arms: FlakeStroke[] = [];
  // V large (angle ouvert) : ses branches s'écartent vite de la branche
  // principale, les pointillés ne se mélangent pas.
  const vee = (at: number, angle: number, size: number, open: number) => {
    const x = cx + Math.cos(angle) * radius * at;
    const y = cy + Math.sin(angle) * radius * at;
    const b = radius * size;
    arms.push({
      tip: true,
      points: [
        [x + Math.cos(angle + open) * b, y + Math.sin(angle + open) * b],
        [x, y],
        [x + Math.cos(angle - open) * b, y + Math.sin(angle - open) * b],
      ],
    });
  };
  for (let index = 0; index < 6; index += 1) {
    const angle = -Math.PI / 2 + (index / 6) * Math.PI * 2;
    arms.push({
      tip: false,
      points: [
        [cx, cy],
        [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius],
      ],
    });
    if (mode === "etoiles") {
      vee(0.64, angle, 0.34, 0.8);
      vee(0.3, angle, 0.24, 0.9);
    } else {
      vee(0.56, angle, 0.42, 0.8);
    }
  }
  return arms;
}

function traceFlake(
  pdf: jsPDF,
  cx: number,
  cy: number,
  radius: number,
  mode: "droits" | "croix" | "etoiles",
  variant: SheetVariant,
  small = false,
) {
  if (small && mode !== "etoiles") {
    // Petits flocons PS / MS : pointillés réguliers, un seul point au centre.
    for (const stroke of snowflakeArms(cx, cy, radius, mode)) {
      strokeOpen(pdf, stroke.points, variant, stroke.tip, true);
    }
    pdf.setFillColor(...INK);
    pdf.circle(cx, cy, 1.15, "F");
    return;
  }
  if (mode === "etoiles") {
    // GS : flocon détaillé (deux V par branche, hexagone au centre) mais
    // tracé en pointillés réguliers, avec un seul point de départ au centre,
    // pour que la forme reste lisible même en petit.
    for (const stroke of snowflakeArms(cx, cy, radius, mode)) {
      strokeOpen(pdf, stroke.points, variant, stroke.tip, true);
    }
    const hex: Array<[number, number]> = [];
    for (let index = 0; index <= 6; index += 1) {
      const angle = -Math.PI / 2 + Math.PI / 6 + (index / 6) * Math.PI * 2;
      hex.push([cx + Math.cos(angle) * radius * 0.17, cy + Math.sin(angle) * radius * 0.17]);
    }
    strokeOpen(pdf, hex, variant, false, true);
    pdf.setFillColor(...INK);
    pdf.circle(cx, cy, 1.15, "F");
    return;
  }
  for (const stroke of snowflakeArms(cx, cy, radius, mode)) {
    strokeOpen(pdf, stroke.points, variant, stroke.tip);
  }
}

// Courbe lisse (Catmull-Rom) qui passe par tous les points.
function smoothPath(points: Array<[number, number]>, steps = 10): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[Math.max(0, index - 1)]!;
    const p1 = points[index]!;
    const p2 = points[index + 1]!;
    const p3 = points[Math.min(points.length - 1, index + 2)]!;
    for (let step = 0; step < steps; step += 1) {
      const t = step / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const at = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([at(p0[0], p1[0], p2[0], p3[0]), at(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(points[points.length - 1]!);
  return out;
}

// Contour de moufle (pouce à gauche), dans une boîte de 100 x 128.
const MOUFLE_OUTLINE: Array<[number, number]> = [
  [24, 100],
  [22, 84],
  [12, 66],
  [5, 50],
  [8, 38],
  [18, 35],
  [27, 44],
  [31, 52],
  [31, 32],
  [37, 13],
  [53, 4],
  [69, 10],
  [77, 28],
  [79, 58],
  [77, 84],
  [78, 100],
];

function moufleTracing(
  pdf: jsPDF,
  variant: SheetVariant,
  x: number,
  y: number,
  scale: number,
  levelId: LevelId,
) {
  const at = ([px, py]: [number, number]): [number, number] => [x + px * scale, y + py * scale];
  strokeOpen(pdf, smoothPath(MOUFLE_OUTLINE.map(at)), variant);
  // Revers : un rectangle à repasser.
  const cuff: Array<[number, number]> = [
    [16, 100],
    [86, 100],
    [86, 124],
    [16, 124],
    [16, 100],
  ];
  strokeOpen(pdf, cuff.map(at), variant);
  if (levelId === "PS") return;
  traceFlake(pdf, x + 54 * scale, y + 56 * scale, 16 * scale, "droits", variant);
  if (levelId === "GS") {
    // Zigzag sur le revers.
    const zig: Array<[number, number]> = [];
    for (let index = 0; index <= 10; index += 1) {
      zig.push(at([20 + index * 6.2, index % 2 === 0 ? 118 : 106]));
    }
    strokeOpen(pdf, zig, variant);
  }
}

function gesturePage(
  label: string,
  title: string,
  levelLabel: string,
  studentLine: string,
  paint: (pdf: jsPDF, variant: SheetVariant, top: number) => void,
): HiverSheet {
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

function drawCircleOutline(pdf: jsPDF, cx: number, cy: number, r: number, variant: SheetVariant) {
  pdf.setDrawColor(...(variant === "corrige" ? INK : TRACE));
  pdf.setLineWidth(variant === "corrige" ? 1.1 : 0.9);
  pdf.setLineDashPattern(variant === "corrige" ? [] : [1.2, 2.2], 0);
  pdf.circle(cx, cy, r, "S");
  pdf.setLineDashPattern([], 0);
}

function drawSquareOutline(pdf: jsPDF, x: number, y: number, size: number, variant: SheetVariant) {
  pdf.setDrawColor(...(variant === "corrige" ? INK : TRACE));
  pdf.setLineWidth(variant === "corrige" ? 1.1 : 0.9);
  pdf.setLineDashPattern(variant === "corrige" ? [] : [1.2, 2.2], 0);
  pdf.rect(x, y, size, size, "S");
  pdf.setLineDashPattern([], 0);
}

function drawTriangleOutline(
  pdf: jsPDF,
  cx: number,
  top: number,
  size: number,
  variant: SheetVariant,
) {
  const points: Array<[number, number]> = [
    [cx, top],
    [cx + size / 2, top + size],
    [cx - size / 2, top + size],
    [cx, top],
  ];
  strokeOpen(pdf, points, variant);
}

function drawSnowmanBase(pdf: jsPDF, cx: number, baseY: number, scale: number) {
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.85);
  pdf.circle(cx, baseY - 18 * scale, 16 * scale, "S");
  pdf.circle(cx, baseY - 42 * scale, 12 * scale, "S");
  pdf.circle(cx, baseY - 60 * scale, 8 * scale, "S");
}

function drawEmotionFace(
  pdf: jsPDF,
  cx: number,
  cy: number,
  radius: number,
  emotion: EmotionId,
  filled: boolean,
  hat = false,
) {
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.9);
  pdf.setFillColor(255, 255, 255);
  pdf.circle(cx, cy, radius, filled ? "FD" : "S");
  if (hat) {
    // Petit chapeau noir : la tête se lit tout de suite comme un bonhomme.
    pdf.setFillColor(...INK);
    pdf.rect(cx - radius * 0.9, cy - radius * 0.98, radius * 1.8, radius * 0.16, "F");
    pdf.rect(cx - radius * 0.55, cy - radius * 1.62, radius * 1.1, radius * 0.66, "F");
  }

  const eyeY = cy - radius * 0.18;
  const eyeX = radius * 0.32;
  pdf.setFillColor(...INK);
  if (emotion === "joie") {
    pdf.circle(cx - eyeX, eyeY, radius * 0.08, "F");
    pdf.circle(cx + eyeX, eyeY, radius * 0.08, "F");
    pdf.setLineWidth(0.85);
    pdf.lines(
      [
        [radius * 0.45, radius * 0.15],
        [radius * 0.45, -radius * 0.05],
      ],
      cx - radius * 0.45,
      cy + radius * 0.2,
      [1, 1],
      "S",
      false,
    );
  } else if (emotion === "tristesse") {
    pdf.circle(cx - eyeX, eyeY, radius * 0.08, "F");
    pdf.circle(cx + eyeX, eyeY, radius * 0.08, "F");
    pdf.setLineWidth(0.85);
    pdf.lines(
      [
        [radius * 0.45, -radius * 0.12],
        [radius * 0.45, radius * 0.08],
      ],
      cx - radius * 0.45,
      cy + radius * 0.35,
      [1, 1],
      "S",
      false,
    );
  } else if (emotion === "colere") {
    pdf.setLineWidth(1);
    pdf.line(cx - eyeX - 3, eyeY - 4, cx - eyeX + 3, eyeY - 1);
    pdf.line(cx + eyeX + 3, eyeY - 4, cx + eyeX - 3, eyeY - 1);
    pdf.circle(cx - eyeX, eyeY, radius * 0.08, "F");
    pdf.circle(cx + eyeX, eyeY, radius * 0.08, "F");
    pdf.line(cx - radius * 0.35, cy + radius * 0.28, cx + radius * 0.35, cy + radius * 0.28);
  } else if (emotion === "peur") {
    pdf.circle(cx - eyeX, eyeY, radius * 0.12, "S");
    pdf.circle(cx + eyeX, eyeY, radius * 0.12, "S");
    pdf.circle(cx - eyeX, eyeY, radius * 0.05, "F");
    pdf.circle(cx + eyeX, eyeY, radius * 0.05, "F");
    pdf.ellipse(cx, cy + radius * 0.32, radius * 0.14, radius * 0.18, "S");
  } else {
    pdf.circle(cx - eyeX, eyeY, radius * 0.12, "S");
    pdf.circle(cx + eyeX, eyeY, radius * 0.12, "S");
    pdf.circle(cx - eyeX, eyeY, radius * 0.05, "F");
    pdf.circle(cx + eyeX, eyeY, radius * 0.05, "F");
    pdf.ellipse(cx, cy + radius * 0.3, radius * 0.22, radius * 0.16, "S");
  }

  // Nez carotte
  pdf.setFillColor(240, 140, 60);
  pdf.triangle(cx, cy, cx + radius * 0.42, cy + 1, cx, cy + 3, "F");
}

const EMOTION_IMAGE: Partial<Record<EmotionId, string>> = {
  joie: HIVER_ASSETS.emotionJoie,
  tristesse: HIVER_ASSETS.emotionTristesse,
  colere: HIVER_ASSETS.emotionColere,
  surprise: HIVER_ASSETS.emotionSurprise,
};

// Visage de bonhomme : illustration générée si elle est chargée, sinon dessin
// vectoriel. size = côté du carré occupé (chapeau compris).
function drawEmotion(
  pdf: jsPDF,
  images: Record<string, string>,
  cx: number,
  cy: number,
  size: number,
  emotion: EmotionId,
) {
  const url = EMOTION_IMAGE[emotion];
  const data = url ? images[url] : undefined;
  if (data) {
    drawPhoto(pdf, data, cx - size / 2, cy - size / 2, size, size);
    return;
  }
  const radius = size * 0.36;
  drawEmotionFace(pdf, cx, cy + radius * 0.3, radius, emotion, true, true);
}

function shapesCompletePage(levelLabel: string, levelId: LevelId): HiverSheet {
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "Formes",
      levelLabel,
      variant === "corrige"
        ? "Le rond de la tête, le carré du chapeau et le triangle du nez sont repassés."
        : "Repasse les formes du bonhomme : le rond de la tête, le carré du chapeau, le triangle du nez.",
    );
    // Rappel des trois formes, chacune avec sa place sur le bonhomme.
    const legendY = top + 12;
    const legend: Array<{ x: number; label: string; paint: (x: number) => void }> = [
      { x: 40, label: "rond", paint: (x) => drawCircleOutline(pdf, x, legendY, 7, "corrige") },
      { x: 105, label: "carré", paint: (x) => drawSquareOutline(pdf, x - 7, legendY - 7, 14, "corrige") },
      {
        x: 170,
        label: "triangle",
        paint: (x) => drawTriangleOutline(pdf, x, legendY - 7, 14, "corrige"),
      },
    ];
    for (const item of legend) {
      item.paint(item.x);
      text.set("bold");
      text.size(11);
      text.color(INK);
      text.draw(item.label, item.x, legendY + 13, { align: "center", baseline: "middle" });
    }
    const cx = 105;
    const baseY = 264;
    // Corps : une grosse boule déjà dessinée, avec boutons et bras.
    const bodyR = 42;
    const headR = 27;
    const bodyY = baseY - bodyR;
    const headY = bodyY - bodyR - headR + 2;
    pdf.setDrawColor(...INK);
    pdf.setLineWidth(0.9);
    pdf.circle(cx, bodyY, bodyR, "S");
    pdf.setFillColor(...INK);
    for (const dy of [-18, -4, 10]) pdf.circle(cx, bodyY + dy, 2.2, "F");
    pdf.setLineWidth(1.3);
    pdf.line(cx - bodyR + 4, bodyY - 16, cx - bodyR - 22, bodyY - 34);
    pdf.line(cx + bodyR - 4, bodyY - 16, cx + bodyR + 22, bodyY - 34);
    // A repasser : la tête (rond), le chapeau (carré posé sur la tête), le nez (triangle).
    drawCircleOutline(pdf, cx, headY, headR, variant);
    const hat = 30;
    const brimY = headY - headR + 2;
    drawSquareOutline(pdf, cx - hat / 2, brimY - hat, hat, variant);
    // Bord du chapeau, déjà dessiné, pour que le carré se lise comme un chapeau.
    pdf.setDrawColor(...INK);
    pdf.setLineWidth(1.6);
    pdf.line(cx - hat / 2 - 8, brimY, cx + hat / 2 + 8, brimY);
    // Yeux et sourire déjà dessinés.
    pdf.setFillColor(...INK);
    pdf.circle(cx - 9, headY - 9, 2, "F");
    pdf.circle(cx + 9, headY - 9, 2, "F");
    for (const dx of [-10, -5, 0, 5, 10]) pdf.circle(cx + dx, headY + 15 - Math.abs(dx) * 0.25, 1, "F");
    // Nez : grand triangle pointé vers la droite, comme une carotte.
    strokeOpen(
      pdf,
      [
        [cx - 1, headY - 2],
        [cx + 21, headY + 3],
        [cx - 1, headY + 8],
        [cx - 1, headY - 2],
      ],
      variant,
    );
  }, footer(levelLabel));
  return { label: "Formes, le bonhomme", group: "atelier", ...pair };
}

// Réponse du corrigé : une case colorée derrière la bonne réponse, avec de la
// marge, qui ne touche jamais le dessin.
function answerBox(pdf: jsPDF, cx: number, cy: number, w: number, h: number) {
  pdf.setLineDashPattern([], 0);
  pdf.setFillColor(255, 228, 160);
  pdf.setDrawColor(214, 150, 40);
  pdf.setLineWidth(0.9);
  pdf.roundedRect(cx - w / 2, cy - h / 2, w, h, 3, 3, "FD");
}

type SnowPart = "tete" | "chapeau" | "nez" | "bouton";

const PART_COLOR: Record<SnowPart, [number, number, number]> = {
  tete: [191, 224, 255],
  chapeau: [70, 70, 78],
  nez: [242, 140, 40],
  bouton: [226, 61, 61],
};

// Petit bonhomme pictogramme : la partie demandée est en couleur et en trait
// épais, le reste en gris clair. Aucun mot à lire.
function drawSnowmanPicto(pdf: jsPDF, cx: number, baseY: number, s: number, highlight: SnowPart) {
  const bodyR = 11 * s;
  const headR = 7.5 * s;
  const bodyY = baseY - bodyR;
  const headY = bodyY - bodyR - headR + 1 * s;
  const hat = 9 * s;
  const brimY = headY - headR + 0.8 * s;
  const style = (part: SnowPart) => {
    const on = part === highlight;
    pdf.setDrawColor(...(on ? INK : TRACE));
    pdf.setLineWidth(on ? 1.1 : 0.5);
    pdf.setFillColor(...PART_COLOR[part]);
    return on ? "FD" : "S";
  };
  pdf.setLineDashPattern([], 0);
  pdf.setDrawColor(...TRACE);
  pdf.setLineWidth(0.5);
  pdf.circle(cx, bodyY, bodyR, "S");
  pdf.circle(cx, headY, headR, style("tete"));
  pdf.rect(cx - hat / 2, brimY - hat, hat, hat, style("chapeau"));
  pdf.setDrawColor(...TRACE);
  pdf.setLineWidth(0.6);
  pdf.line(cx - hat / 2 - 2.5 * s, brimY, cx + hat / 2 + 2.5 * s, brimY);
  pdf.triangle(cx + 0.5 * s, headY - 1.2 * s, cx + 7 * s, headY + 0.6 * s, cx + 0.5 * s, headY + 2.4 * s, style("nez"));
  const buttonMode = style("bouton");
  for (const dy of [-4, 1.5]) pdf.circle(cx, bodyY + dy * s, 1.6 * s, buttonMode);
  pdf.setFillColor(...INK);
  pdf.circle(cx - 2.6 * s, headY - 2.6 * s, 0.6 * s, "F");
  pdf.circle(cx + 2.6 * s, headY - 2.6 * s, 0.6 * s, "F");
}

function shapesMatchPage(levelLabel: string, seed: number): HiverSheet {
  const rng = createRng(seed);
  const items = shuffle(
    [
      { shape: "rond" as const, part: "tete" as const },
      { shape: "carre" as const, part: "chapeau" as const },
      { shape: "triangle" as const, part: "nez" as const },
      { shape: "rond" as const, part: "bouton" as const },
    ],
    rng,
  );
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "Associe les formes",
      levelLabel,
      variant === "corrige"
        ? "La bonne forme est sur fond jaune."
        : "Regarde la partie en couleur du bonhomme. Entoure la forme qui lui ressemble.",
    );
    const rowH = (266 - top - 8 - 3 * 5) / 4;
    items.forEach((item, index) => {
      const y = top + 8 + index * (rowH + 5);
      const cy = y + rowH / 2;
      pdf.setDrawColor(...CARD);
      pdf.setLineWidth(0.6);
      pdf.roundedRect(14, y, 182, rowH, 3, 3, "S");
      drawSnowmanPicto(pdf, 42, y + rowH - 3, Math.min(1.25, (rowH - 7) / 48), item.part);
      // Flèche : de la partie en couleur vers les formes.
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.8);
      pdf.line(64, cy, 78, cy);
      pdf.setFillColor(...INK);
      pdf.triangle(80, cy, 76, cy - 2.4, 76, cy + 2.4, "F");
      const choices = shuffle(["rond", "carre", "triangle"] as const, createRng(seed + index + 3));
      choices.forEach((choice, choiceIndex) => {
        const cx = 106 + choiceIndex * 34;
        if (variant === "corrige" && choice === item.shape) {
          answerBox(pdf, cx, cy, 30, Math.min(30, rowH - 6));
        }
        if (choice === "rond") drawCircleOutline(pdf, cx, cy, 10, "corrige");
        if (choice === "carre") drawSquareOutline(pdf, cx - 10, cy - 10, 20, "corrige");
        if (choice === "triangle") drawTriangleOutline(pdf, cx, cy - 10, 20, "corrige");
      });
    });
  }, footer(levelLabel));
  return { label: "Formes, associer", group: "atelier", ...pair };
}

type CutPiece = {
  part: "corps" | "tete" | "chapeau" | "nez" | "bouton" | "echarpe";
  color: [number, number, number];
};

const PIECE_COLOR: Record<CutPiece["part"], [number, number, number]> = {
  corps: [191, 224, 255],
  tete: [191, 224, 255],
  chapeau: [70, 70, 78],
  nez: [242, 140, 40],
  bouton: [226, 61, 61],
  echarpe: [226, 61, 61],
};

function drawScissors(pdf: jsPDF, x: number, y: number) {
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.7);
  pdf.setLineDashPattern([], 0);
  pdf.circle(x, y - 2.6, 1.9, "S");
  pdf.circle(x, y + 2.6, 1.9, "S");
  pdf.line(x + 1.6, y - 1.6, x + 9, y + 1.8);
  pdf.line(x + 1.6, y + 1.6, x + 9, y - 1.8);
}

// Fiche découper-coller : le bonhomme en pointillés de couleur montre la place
// de chaque forme ; en bas, les mêmes formes, à la même taille, à découper.
function shapesBuildPage(levelLabel: string, levelId: LevelId): HiverSheet {
  const withButtons = levelId !== "PS";
  const withScarf = levelId === "GS";
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "Découpe et colle",
      levelLabel,
      variant === "corrige"
        ? "Chaque forme est collée à sa place, de la même couleur, dans l'ordre des numéros."
        : "Découpe les formes et colle-les sur le bonhomme, dans l'ordre : 1, 2, 3...",
    );
    // Ordre de collage : un numéro sur la place et le même sur la forme.
    const order: Record<CutPiece["part"], number> = {
      corps: 1,
      tete: 2,
      chapeau: 3,
      nez: 4,
      echarpe: 5,
      bouton: withScarf ? 6 : 5,
    };
    const badge = (n: number, x: number, y: number) => {
      pdf.setLineDashPattern([], 0);
      pdf.setFillColor(255, 255, 255);
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.6);
      pdf.circle(x, y, 3.7, "FD");
      text.set("bold");
      text.size(11);
      text.color(INK);
      text.draw(String(n), x, y + 0.2, { align: "center", baseline: "middle" });
    };
    // Repères imprimés sur les formes elles-mêmes : ils restent visibles une
    // fois la forme collée (yeux et place du nez sur la tête, boutons sur le corps).
    const headMarks = (x: number, y: number, done: boolean) => {
      pdf.setFillColor(...INK);
      pdf.circle(x - 6, y - 5, 1.6, "F");
      pdf.circle(x + 6, y - 5, 1.6, "F");
      if (done) return;
      const color = PIECE_COLOR.nez.map((v) => Math.max(0, v - 70)) as [number, number, number];
      pdf.setDrawColor(...color);
      pdf.setLineWidth(0.9);
      pdf.setLineDashPattern([1.4, 1.8], 0);
      pdf.triangle(x + 1, y + 1 - nose.h / 2, x + 1 + nose.w, y + 1, x + 1, y + 1 + nose.h / 2, "S");
      pdf.setLineDashPattern([], 0);
    };
    const bodyMarks = (x: number, y: number) => {
      if (!withButtons) return;
      const color = PIECE_COLOR.bouton.map((v) => Math.max(0, v - 70)) as [number, number, number];
      pdf.setDrawColor(...color);
      pdf.setLineWidth(0.8);
      pdf.setLineDashPattern([1.2, 1.4], 0);
      for (const dy of [-9, 5]) pdf.circle(x, y + dy, button, "S");
      pdf.setLineDashPattern([], 0);
    };
    const cx = 105;
    const bodyR = 27;
    const headR = 18;
    const hat = 24;
    const nose = { w: 15, h: 9 };
    const button = 4;
    const scarf = { w: 40, h: 8 };
    const stripTop = 204;
    const bodyY = stripTop - 10 - bodyR;
    const headY = bodyY - bodyR - headR + 2;
    const brimY = headY - headR + 1.5;
    const buttons = [bodyY - 9, bodyY + 5];
    const scarfY = bodyY - bodyR - 2;

    const shape = (
      part: CutPiece["part"],
      x: number,
      y: number,
      mode: "place" | "piece" | "colle",
    ) => {
      const color = PIECE_COLOR[part];
      pdf.setLineDashPattern(mode === "place" ? [1.4, 1.8] : [], 0);
      pdf.setDrawColor(...(mode === "place" ? color.map((v) => Math.max(0, v - 70)) as [number, number, number] : INK));
      pdf.setLineWidth(mode === "place" ? 0.9 : 0.8);
      pdf.setFillColor(...color);
      const paint = mode === "place" ? "S" : "FD";
      if (part === "corps") pdf.circle(x, y, bodyR, paint);
      if (part === "tete") pdf.circle(x, y, headR, paint);
      if (part === "bouton") pdf.circle(x, y, button, paint);
      if (part === "chapeau") pdf.rect(x - hat / 2, y - hat / 2, hat, hat, paint);
      if (part === "echarpe") pdf.roundedRect(x - scarf.w / 2, y - scarf.h / 2, scarf.w, scarf.h, 2, 2, paint);
      if (part === "nez") {
        pdf.triangle(x - nose.w / 2, y - nose.h / 2, x + nose.w / 2, y, x - nose.w / 2, y + nose.h / 2, paint);
      }
      pdf.setLineDashPattern([], 0);
    };

    const placed: Array<{ part: CutPiece["part"]; x: number; y: number }> = [
      { part: "corps", x: cx, y: bodyY },
      { part: "tete", x: cx, y: headY },
      { part: "chapeau", x: cx, y: brimY - hat / 2 },
      { part: "nez", x: cx + nose.w / 2 + 1, y: headY + 1 },
      ...(withButtons ? buttons.map((y) => ({ part: "bouton" as const, x: cx, y })) : []),
      ...(withScarf ? [{ part: "echarpe" as const, x: cx, y: scarfY }] : []),
    ];
    const mode = variant === "corrige" ? "colle" : "place";
    for (const item of placed) shape(item.part, item.x, item.y, mode);
    // Déjà dessinés : bord du chapeau, yeux, bras.
    pdf.setDrawColor(...INK);
    pdf.setLineWidth(1.4);
    pdf.line(cx - hat / 2 - 7, brimY, cx + hat / 2 + 7, brimY);
    pdf.setLineWidth(1.2);
    pdf.line(cx - bodyR + 3, bodyY - 10, cx - bodyR - 20, bodyY - 26);
    pdf.line(cx + bodyR - 3, bodyY - 10, cx + bodyR + 20, bodyY - 26);
    if (variant === "corrige") {
      // Corrigé : nez et boutons collés par-dessus la tête et le corps.
      headMarks(cx, headY, true);
      shape("nez", cx + nose.w / 2 + 1, headY + 1, "colle");
      if (withButtons) for (const y of buttons) shape("bouton", cx, y, "colle");
      return;
    }
    // Numéros sur le modèle.
    badge(order.corps, cx, bodyY + 17);
    badge(order.tete, cx - 8, headY + 8);
    badge(order.chapeau, cx, brimY - hat / 2);
    badge(order.nez, cx + headR + 7, headY + 1);
    if (withScarf) badge(order.echarpe, cx + scarf.w / 2 + 6, scarfY);
    if (withButtons) badge(order.bouton, cx - 11, bodyY - 2);
    // Bande à découper.
    pdf.setDrawColor(...INK);
    pdf.setLineWidth(0.5);
    pdf.setLineDashPattern([2.2, 1.8], 0);
    pdf.line(26, stripTop, 196, stripTop);
    pdf.setLineDashPattern([], 0);
    drawScissors(pdf, 14, stripTop);
    const rowY = stripTop + 8 + bodyR;
    const pieces: Array<{ part: CutPiece["part"]; x: number; y: number; cut: [number, number] }> = [
      { part: "corps", x: 14 + 3 + bodyR, y: rowY, cut: [bodyR * 2, bodyR * 2] },
      { part: "tete", x: 82 + headR, y: rowY - 4, cut: [headR * 2, headR * 2] },
      { part: "chapeau", x: 136 + hat / 2, y: rowY - 12, cut: [hat, hat] },
      { part: "nez", x: 170 + nose.w / 2, y: rowY - 12, cut: [nose.w, nose.h] },
      ...(withButtons
        ? [
            { part: "bouton" as const, x: 144, y: rowY + 17, cut: [button * 2, button * 2] as [number, number] },
            { part: "bouton" as const, x: 162, y: rowY + 17, cut: [button * 2, button * 2] as [number, number] },
          ]
        : []),
      ...(withScarf
        ? [{ part: "echarpe" as const, x: 100, y: rowY + 24, cut: [scarf.w, scarf.h] as [number, number] }]
        : []),
    ];
    if (withButtons) badge(order.bouton, 153, rowY + 17);
    for (const piece of pieces) {
      shape(piece.part, piece.x, piece.y, "piece");
      if (piece.part === "corps") {
        bodyMarks(piece.x, piece.y);
        badge(order.corps, piece.x, piece.y + 17);
      }
      if (piece.part === "tete") {
        headMarks(piece.x, piece.y, false);
        badge(order.tete, piece.x - 8, piece.y + 8);
      }
      if (piece.part === "chapeau") badge(order.chapeau, piece.x, piece.y);
      if (piece.part === "nez") badge(order.nez, piece.x + nose.w / 2 + 6, piece.y);
      if (piece.part === "echarpe") badge(order.echarpe, piece.x - scarf.w / 2 - 7, piece.y);
      // Trait de découpe en pointillés autour de la forme.
      pdf.setDrawColor(...TRACE);
      pdf.setLineWidth(0.4);
      pdf.setLineDashPattern([1.6, 1.4], 0);
      const m = 2.5;
      if (piece.part === "corps" || piece.part === "tete" || piece.part === "bouton") {
        pdf.circle(piece.x, piece.y, piece.cut[0] / 2 + m, "S");
      } else {
        pdf.rect(piece.x - piece.cut[0] / 2 - m, piece.y - piece.cut[1] / 2 - m, piece.cut[0] + m * 2, piece.cut[1] + m * 2, "S");
      }
      pdf.setLineDashPattern([], 0);
    }
  }, footer(levelLabel));
  return { label: "Formes, découper et coller", group: "atelier", ...pair };
}

const CHILD_IMAGE: Partial<Record<EmotionId, string>> = {
  joie: HIVER_ASSETS.enfantJoie,
  tristesse: HIVER_ASSETS.enfantTristesse,
  colere: HIVER_ASSETS.enfantColere,
  surprise: HIVER_ASSETS.enfantSurprise,
};

type EmotionLinkKind = "bonhomme" | "enfant";

function emotionLinkPage(
  levelLabel: string,
  seed: number,
  emotions: EmotionId[],
  images: Record<string, string>,
  kind: EmotionLinkKind = "bonhomme",
): HiverSheet {
  const withChildren =
    kind === "enfant" && emotions.every((emotion) => {
      const url = CHILD_IMAGE[emotion];
      return Boolean(url && images[url]);
    });
  const rng = createRng(seed);
  const leftOrder = shuffle(emotions, rng);
  const rightOrder = unalignAnswers(shuffle(leftOrder, rng), leftOrder);
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      withChildren ? "Émotions" : "Même émotion",
      levelLabel,
      withChildren
        ? variant === "corrige"
          ? "Chaque bonhomme est relié à l'enfant qui ressent la même émotion."
          : "Relie chaque bonhomme à l'enfant qui ressent la même émotion."
        : variant === "corrige"
          ? "Chaque bonhomme est relié au bonhomme qui a la même émotion."
          : "Relie les deux bonshommes qui ont la même émotion.",
    );
    // Même règle que les autres fiches "Relie" : cases identiques, alignées en
    // deux colonnes, points de départ et d'arrivée en face l'un de l'autre.
    const decoH = withChildren ? 0 : 58;
    const gap = 5;
    const area = 270 - top - decoH;
    const band = (area - (emotions.length - 1) * gap) / emotions.length;
    const boxW = withChildren ? 52 : 48;
    const leftX = 14;
    const rightX = 196 - boxW;
    const radius = Math.min(13, band * 0.32);
    const rows = leftOrder.map((emotion, index) => ({
      emotion,
      y: top + index * (band + gap),
      partner: rightOrder[index]!,
    }));
    for (const row of rows) {
      for (const [x, emotion] of [
        [leftX, row.emotion],
        [rightX, row.partner],
      ] as Array<[number, EmotionId]>) {
        pdf.setDrawColor(...CARD);
        pdf.setLineWidth(0.7);
        pdf.roundedRect(x, row.y, boxW, band, 3, 3, "S");
        const size = Math.min(boxW, band) - 4;
        const child = x === rightX && withChildren ? CHILD_IMAGE[emotion] : undefined;
        if (child && images[child]) {
          drawPhoto(pdf, images[child], x + boxW / 2 - size / 2, row.y + band / 2 - size / 2, size, size);
        } else {
          drawEmotion(pdf, images, x + boxW / 2, row.y + band / 2, size, emotion);
        }
      }
      pdf.setFillColor(...INK);
      pdf.circle(leftX + boxW + 4, row.y + band / 2, 1.3, "F");
      pdf.circle(rightX - 4, row.y + band / 2, 1.3, "F");
    }
    if (variant === "corrige") {
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.6);
      for (const row of rows) {
        const target = rows.find((other) => other.partner === row.emotion);
        if (!target) continue;
        pdf.line(leftX + boxW + 4, row.y + band / 2, rightX - 4, target.y + band / 2);
      }
    }
    if (withChildren) return;
    // Petit bonhomme à colorier quand la fiche est finie.
    const deco = images[HIVER_ASSETS.bonhommeTrait];
    const decoY = 270 - decoH + 4;
    if (deco) drawPhoto(pdf, deco, 132, decoY, 64, decoH - 6);
    text.set("bold");
    text.size(12);
    text.color(INK);
    text.draw("Fini ? Colorie le bonhomme.", 22, decoY + (decoH - 6) / 2, {
      align: "left",
      baseline: "middle",
    });
  }, footer(levelLabel));
  return {
    label: withChildren ? "Émotions, associer" : "Émotions, relier les bonshommes",
    group: "atelier",
    ...pair,
  };
}

// Bouche du corrigé, posée sur la tête sans bouche.
function drawMouth(pdf: jsPDF, cx: number, cy: number, w: number, emotion: EmotionId) {
  pdf.setDrawColor(...INK);
  pdf.setLineDashPattern([], 0);
  pdf.setLineWidth(Math.max(0.9, w * 0.07));
  const arc = (depth: number) => {
    const points: Array<[number, number]> = [];
    for (let i = 0; i <= 16; i += 1) {
      const t = i / 16;
      const x = cx - w / 2 + w * t;
      points.push([x, cy + depth * (1 - (2 * t - 1) ** 2)]);
    }
    const rel: Array<[number, number]> = [];
    for (let i = 1; i < points.length; i += 1) {
      rel.push([points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]]);
    }
    pdf.lines(rel, points[0]![0], points[0]![1], [1, 1], "S", false);
  };
  if (emotion === "joie") arc(w * 0.35);
  else if (emotion === "tristesse") arc(-w * 0.3);
  else if (emotion === "colere") arc(-w * 0.16);
  else pdf.ellipse(cx, cy, w * 0.18, w * 0.24, "S");
}

// Dessine la bouche : à gauche le modèle, à droite une tête sans bouche.
function emotionMouthPage(
  levelLabel: string,
  seed: number,
  emotions: EmotionId[],
  images: Record<string, string>,
): HiverSheet {
  const order = shuffle(emotions, createRng(seed));
  const blank = images[HIVER_ASSETS.teteSansBouche];
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "Dessine la bouche",
      levelLabel,
      variant === "corrige"
        ? "La bouche dessinée montre la même émotion que le modèle."
        : "Regarde le modèle. Dessine la même bouche au bonhomme.",
    );
    const gap = 5;
    const rowH = Math.min(58, (268 - top - 4 - (order.length - 1) * gap) / order.length);
    order.forEach((emotion, index) => {
      const y = top + 4 + index * (rowH + gap);
      const cy = y + rowH / 2;
      pdf.setDrawColor(...CARD);
      pdf.setLineWidth(0.6);
      pdf.roundedRect(14, y, 182, rowH, 3, 3, "S");
      drawEmotion(pdf, images, 50, cy, rowH - 10, emotion);
      // Flèche du modèle vers la tête à compléter.
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.9);
      pdf.line(84, cy, 110, cy);
      pdf.setFillColor(...INK);
      pdf.triangle(113, cy, 108.5, cy - 2.8, 108.5, cy + 2.8, "F");
      const size = rowH - 4;
      const x = 150 - size / 2;
      const yy = cy - size / 2;
      if (blank) {
        drawPhoto(pdf, blank, x, yy, size, size);
      } else {
        drawEmotionFace(pdf, 150, cy + size * 0.1, size * 0.36, "joie", true, true);
      }
      if (variant === "corrige") {
        // Position de la bouche mesurée sur l'illustration (0,5 ; 0,82).
        drawMouth(pdf, 150, yy + size * 0.8, size * 0.24, emotion);
      }
    });
  }, footer(levelLabel));
  return { label: "Émotions, dessiner la bouche", group: "atelier", ...pair };
}

function drawingFrom(
  id: string,
  title: string,
  rows: string[],
  palette: Record<string, string>,
  names: Record<string, string>,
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
    palette,
    names,
    access: "free",
  });
}

function coloringPage(
  rows: string[],
  id: string,
  title: string,
  levelLabel: string,
  levelId: LevelId,
  seed: number,
  palette: Record<string, string>,
  names: Record<string, string>,
): HiverSheet {
  const drawing = drawingFrom(id, title, rows, palette, names);
  const sheet = generateMysterySheet({
    drawing,
    levelId: levelId === "PS" ? "PS" : levelId === "MS" ? "MS" : "GS",
    promptKind: levelId === "PS" ? "symbol" : "number",
    seed,
    simplify: levelId === "PS" ? "off" : "regions",
    cellSize: levelId === "PS" ? "l" : "m",
  });
  return {
    label: `Coloriage, ${title}`,
    group: "coloriage",
    student: new Uint8Array(buildMysteryPdf(drawing, sheet, "eleve", levelLabel)),
    answer: new Uint8Array(buildMysteryPdf(drawing, sheet, "corrige", levelLabel)),
  };
}

function takeOne(words: VocabWord[], id: string): VocabWord {
  const found = words.find((word) => word.id === id);
  if (!found) throw new Error(`Mot manquant: ${id}`);
  return found;
}

function asCount(word: VocabWord): CountWord {
  return { label: word.label, imageUrl: word.imageUrl };
}

function graphMode(levelId: LevelId): "droits" | "croix" | "etoiles" {
  if (levelId === "PS") return "droits";
  if (levelId === "MS") return "croix";
  return "etoiles";
}

function graphTitle(levelId: LevelId): string {
  if (levelId === "PS") return "Flocons, traits droits";
  if (levelId === "MS") return "Flocons, croix";
  return "Flocons, étoiles";
}

export function buildHiverSheets(
  words: VocabWord[],
  images: Record<string, string>,
  seed: number,
  levelId: LevelId,
): HiverSheet[] {
  const max = levelMax(levelId);
  const levelLabel = levelLabelOf(levelId);
  // tone.max au moins 4 pour que les leurres de countPage ne bloquent pas en PS
  const tone: NumberTone = { levelLabel, max: Math.max(max, 4) };
  const flocon: CountWord = images[HIVER_ASSETS.flocon]
    ? { label: "flocon", imageUrl: HIVER_ASSETS.flocon }
    : asCount(takeOne(words, "noel-flocon"));
  // Fiches "Colorie" : dessins au trait, que l'enfant colorie vraiment.
  const floconTrait: CountWord = images[HIVER_ASSETS.floconTrait]
    ? { label: "flocon", imageUrl: HIVER_ASSETS.floconTrait }
    : flocon;
  // Le paysage de neige (blanc sur blanc) ne se voit pas une fois imprimé :
  // on compte des bonshommes de neige à la place.
  const neige: CountWord = images[HIVER_ASSETS.bonhomme]
    ? { label: "bonhomme de neige", imageUrl: HIVER_ASSETS.bonhomme }
    : asCount(takeOne(words, "noel-neige"));
  const bonhommeTrait: CountWord = images[HIVER_ASSETS.bonhommeSimpleTrait]
    ? { label: "bonhomme de neige", imageUrl: HIVER_ASSETS.bonhommeSimpleTrait }
    : neige;
  const mode = graphMode(levelId);
  const quantity = (built: {
    label: string;
    student: Uint8Array;
    answer: Uint8Array;
  }): HiverSheet => ({ ...built, group: "nombres" });

  const low = Array.from({ length: Math.min(3, max) }, (_, i) => i + 1);
  const mid =
    max <= 3
      ? [1, 2, 3]
      : max <= 5
        ? [3, 4, 5]
        : [4, 5, 6];
  const high =
    max <= 3
      ? [1, 2, 3]
      : max <= 5
        ? [1, 3, 5]
        : [7, 8, 10];
  const linkCounts =
    max <= 3 ? [1, 2, 3] : max <= 5 ? [1, 2, 3, 4, 5] : [2, 4, 6, 8, 10];
  const colorCounts =
    max <= 3
      ? counted(floconTrait, [2, 3])
      : max <= 5
        ? counted(floconTrait, [3, 5])
        : counted(floconTrait, [5, 10]);

  // Quatre émotions bien lisibles sur les illustrations : joie, tristesse,
  // colère, surprise (trois en petite section).
  const emotionPick: EmotionId[] =
    levelId === "PS"
      ? ["joie", "tristesse", "colere"]
      : ["joie", "tristesse", "colere", "surprise"];

  const floconPalette = {
    "1": "#FFFFFF",
    "2": "#6EC6FF",
    "3": "#8E6BD8",
  };
  const floconNames = {
    "1": "blanc",
    "2": "bleu",
    "3": "violet",
  };
  const bonhommePalette = {
    "1": "#FFFFFF",
    "2": "#BFE0FF",
    "3": "#2B2B2B",
    "4": "#F28C28",
    "5": "#E23D3D",
  };
  const bonhommeNames = {
    "1": "blanc",
    "2": "bleu",
    "3": "noir",
    "4": "orange",
    "5": "rouge",
  };
  // Moins de flocons, plus grands : les petits V restent lisibles.
  const strip =
    mode === "droits"
      ? { perRow: 3, rows: 3, radius: 22 }
      : mode === "etoiles"
        ? { perRow: 3, rows: 3, radius: 26 }
        : { perRow: 4, rows: 4, radius: 16 };

  return [
    quantity(
      countPage(counted(flocon, low), images, "Compter les flocons, série 1", seed + 1, tone),
    ),
    quantity(
      countPage(counted(flocon, mid), images, "Compter les flocons, série 2", seed + 2, tone),
    ),
    quantity(
      countPage(counted(neige, high), images, "Compter les bonshommes", seed + 3, tone),
    ),
    quantity(
      linkPage(linkCounts, [flocon], images, "Relier les flocons", seed + 4, tone, true),
    ),
    quantity(colorPage(colorCounts, images, "Colorier les flocons", tone)),
    quantity(
      linkPage(
        max <= 3 ? [1, 2, 3] : max <= 5 ? [2, 3, 5] : [3, 6, 9],
        [neige],
        images,
        "Relier les bonshommes",
        seed + 5,
        tone,
        true,
      ),
    ),
    gesturePage(
      graphTitle(levelId),
      "Flocons",
      levelLabel,
      "Repasse les branches du flocon sur les pointillés.",
      (pdf, variant, top) => {
        const band = (268 - top) / 2;
        const radius = Math.min(mode === "droits" ? 36 : 30, band * 0.36);
        const centers: Array<[number, number]> = [
          [58, top + band * 0.5],
          [152, top + band * 0.5],
          [58, top + band * 1.5],
          [152, top + band * 1.5],
        ];
        for (const [cx, cy] of centers) {
          traceFlake(pdf, cx, cy, radius, mode, variant);
        }
      },
    ),
    gesturePage(
      `${graphTitle(levelId)}, autre série`,
      "Encore des flocons",
      levelLabel,
      "Repasse encore les flocons, du centre vers le bout.",
      (pdf, variant, top) => {
        const centers: Array<[number, number]> = [
          [105, top + 40],
          [55, top + 110],
          [155, top + 110],
          [105, top + 180],
        ];
        for (const [cx, cy] of centers) {
          traceFlake(pdf, cx, cy, 28, mode, variant);
        }
      },
    ),
    gesturePage(
      "Graphisme, ligne de flocons",
      "Ligne de flocons",
      levelLabel,
      "Repasse chaque flocon en partant du point du centre.",
      (pdf, variant, top) => {
        const rows = strip.rows;
        const band = (268 - top) / rows;
        for (let row = 0; row < rows; row += 1) {
          const y = top + band * row + band / 2;
          const step = 180 / strip.perRow;
          for (let index = 0; index < strip.perRow; index += 1) {
            traceFlake(pdf, 15 + step / 2 + index * step, y, strip.radius, mode, variant, true);
          }
        }
      },
    ),
    shapesCompletePage(levelLabel, levelId),
    shapesMatchPage(levelLabel, seed + 11),
    shapesBuildPage(levelLabel, levelId),
    emotionLinkPage(levelLabel, seed + 12, emotionPick, images, "enfant"),
    emotionMouthPage(levelLabel, seed + 13, emotionPick, images),
    emotionLinkPage(levelLabel, seed + 14, emotionPick, images),
    gesturePage(
      "Graphisme, la moufle",
      "La moufle",
      levelLabel,
      levelId === "PS"
        ? "Repasse la moufle et son revers sur les pointillés."
        : "Repasse la moufle, son revers et son flocon sur les pointillés.",
      (pdf, variant, top) => {
        const scale = Math.min(1.55, (262 - top) / 128);
        moufleTracing(pdf, variant, 105 - 46 * scale, top + 4, scale, levelId);
      },
    ),
    coloringPage(
      FLOCON,
      "flocon-hiver",
      "Le flocon",
      levelLabel,
      levelId,
      seed + 16,
      floconPalette,
      floconNames,
    ),
    coloringPage(
      BONHOMME,
      "bonhomme-neige",
      "Le bonhomme de neige",
      levelLabel,
      levelId,
      seed + 17,
      bonhommePalette,
      bonhommeNames,
    ),
    quantity(
      countPage(
        counted(flocon, max <= 3 ? [1, 2, 3] : max <= 5 ? [2, 4, 5] : [5, 8, 10]),
        images,
        "Compter les flocons, série 3",
        seed + 18,
        tone,
      ),
    ),
    quantity(
      colorPage(
        max <= 3
          ? counted(bonhommeTrait, [1, 3])
          : max <= 5
            ? counted(bonhommeTrait, [2, 5])
            : counted(bonhommeTrait, [4, 8]),
        images,
        "Colorier les bonshommes",
        tone,
      ),
    ),
  ];
}
