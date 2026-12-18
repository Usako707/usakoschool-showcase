import type { jsPDF } from "jspdf";

import { atelierFicheEntitlements } from "@/lib/fiches/access";
import { containRect, readDataImageSize } from "@/lib/fiches/image-fit";
import { INK, type PdfText } from "@/lib/fiches/pdf-kit";
import type { LevelId } from "@/lib/gommettes/types";
import {
  colorPage,
  countPage,
  dominoPage,
  linkPage,
  unalignAnswers,
  type CountWord,
  type NumberTone,
} from "@/lib/packs/etsy/number-pack";
import { drawSchoolGlyph, drawWriteLines, paintPracticeRow } from "@/lib/packs/etsy/trace-font";
import { drawPhoto, openPackSheet, sheetPair, type SheetVariant } from "@/lib/packs/etsy/worksheet";
import { generateVocabSheet } from "@/lib/vocabulaire/generate";
import { buildVocabPdf } from "@/lib/vocabulaire/pdf";

/**
 * Pack « Nouvel An chinois » (février 2027, année de la Chèvre), en deux
 * versions : moyenne section (nombres jusqu'à 5) et grande section (jusqu'à 10).
 * Les consignes des fiches élèves s'adressent à l'adulte, pour ce pack seulement.
 */

export type NouvelAnSheet = {
  label: string;
  group: "nombres" | "graphisme" | "vocab" | "lettres" | "coloriage" | "atelier";
  student: Uint8Array;
  answer: Uint8Array;
};

const DIR = "/assets/packs/nouvel-an-chinois";
export const NOUVEL_AN_ASSETS = {
  lanterne: DIR + "/lanterne.png",
  lanterneVide: DIR + "/lanterne-vide.png",
  lanterneGommettes: DIR + "/lanterne-gommettes.png",
  dragon: DIR + "/dragon.png",
  dragonTete: DIR + "/dragon-tete.png",
  dragonQueue: DIR + "/dragon-queue.png",
  chevre: DIR + "/chevre.png",
  enveloppe: DIR + "/enveloppe.png",
  lion: DIR + "/lion.png",
  lionProfil: DIR + "/lion-profil.png",
  danseursLion: DIR + "/danseurs-lion.png",
  ravioli: DIR + "/ravioli.png",
  panierVapeur: DIR + "/panier-vapeur.png",
  petard: DIR + "/petard.png",
  guirlandePetards: DIR + "/guirlande-petards.png",
  baguettes: DIR + "/baguettes.png",
  eventail: DIR + "/eventail.png",
  tambour: DIR + "/tambour.png",
  mandarine: DIR + "/mandarine.png",
  feuArtifice: DIR + "/feu-artifice.png",
  motifNoeud: DIR + "/motif-noeud.png",
  motifPompon: DIR + "/motif-pompon.png",
  motifFleur: DIR + "/motif-fleur.png",
  traitLanterne: DIR + "/trait-lanterne.png",
  traitPetard: DIR + "/trait-petard.png",
  traitEnveloppe: DIR + "/trait-enveloppe.png",
  traitChevre: DIR + "/trait-chevre.png",
  traitLion: DIR + "/trait-lion.png",
  couverture: DIR + "/couverture.png",
} as const;

// Identifiants des mots du thème de vocabulaire « nouvel-an-chinois ».
// Les mots s'affichent en capitales sans accent sur les fiches.
const WORD: Record<string, { id: string; caps: string }> = {
  lanterne: { id: "nouvel-an-chinois-lanterne", caps: "LANTERNE" },
  dragon: { id: "nouvel-an-chinois-dragon", caps: "DRAGON" },
  chevre: { id: "nouvel-an-chinois-chevre", caps: "CHEVRE" },
  enveloppe: { id: "nouvel-an-chinois-enveloppe", caps: "ENVELOPPE" },
  lion: { id: "nouvel-an-chinois-lion", caps: "LION" },
  ravioli: { id: "nouvel-an-chinois-ravioli", caps: "RAVIOLI" },
  petard: { id: "nouvel-an-chinois-petard", caps: "PETARD" },
  baguettes: { id: "nouvel-an-chinois-baguettes", caps: "BAGUETTES" },
  eventail: { id: "nouvel-an-chinois-eventail", caps: "EVENTAIL" },
  tambour: { id: "nouvel-an-chinois-tambour", caps: "TAMBOUR" },
  mandarine: { id: "nouvel-an-chinois-mandarine", caps: "MANDARINE" },
  feu: { id: "nouvel-an-chinois-feu", caps: "FEU" },
};

const TRACE: [number, number, number] = [150, 156, 172];
const FILL: [number, number, number] = [255, 214, 140];
const BOTTOM = 268;

type Pt = [number, number];

function footer(levelLabel: string): string {
  return "Usako School · " + levelLabel;
}

function levelLabelOf(levelId: LevelId): string {
  return levelId === "MS" ? "Moyenne section" : "Grande section";
}

// ---------- tracés ----------

function strokeOpen(pdf: jsPDF, points: Pt[], variant: SheetVariant, startDot = true) {
  if (points.length < 2) return;
  const [start, ...rest] = points;
  const relative: Pt[] = [];
  let px = start[0];
  let py = start[1];
  for (const [x, y] of rest) {
    relative.push([x - px, y - py]);
    px = x;
    py = y;
  }
  pdf.setDrawColor(...(variant === "corrige" ? INK : TRACE));
  pdf.setLineWidth(variant === "corrige" ? 1.2 : 1.05);
  if (variant === "corrige") {
    pdf.lines(relative, start[0], start[1], [1, 1], "S", false);
  } else {
    // Pointillés dessinés à la main : le motif du PDF laisse parfois un petit
    // tiret isolé en fin de tracé. Ici, les tirets sont répartis pour que le
    // tracé commence et finisse par un tiret entier, exactement au bout du chemin.
    drawFittedDashes(pdf, points);
    pdf.setLineCap("butt");
  }
  if (startDot) {
    pdf.setFillColor(...INK);
    pdf.circle(start[0], start[1], 1.3, "F");
  }
}

function drawFittedDashes(pdf: jsPDF, points: Pt[]) {
  const dash = 1.2;
  const gap = 2.4;
  const cum: number[] = [0];
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1] as Pt;
    const b = points[i] as Pt;
    cum.push((cum[i - 1] as number) + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum[cum.length - 1] as number;
  if (total <= dash) {
    pdf.lines(
      points.slice(1).map((p, i) => [p[0] - (points[i] as Pt)[0], p[1] - (points[i] as Pt)[1]]),
      (points[0] as Pt)[0],
      (points[0] as Pt)[1],
      [1, 1],
      "S",
      false,
    );
    return;
  }
  // n tirets et n - 1 espaces : n * dash + (n - 1) * gap = total.
  const n = Math.max(2, Math.round((total + gap) / (dash + gap)));
  const fittedGap = (total - n * dash) / (n - 1);
  const at = (dist: number): Pt => {
    let i = 1;
    while (i < cum.length - 1 && (cum[i] as number) < dist) i += 1;
    const a = points[i - 1] as Pt;
    const b = points[i] as Pt;
    const segLen = (cum[i] as number) - (cum[i - 1] as number);
    const t = segLen > 0 ? (dist - (cum[i - 1] as number)) / segLen : 0;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  pdf.setLineCap("butt");
  for (let k = 0; k < n; k += 1) {
    const from = k * (dash + fittedGap);
    const to = Math.min(total, from + dash);
    // Points du chemin compris entre from et to, pour suivre les virages.
    const piece: Pt[] = [at(from)];
    for (let i = 0; i < points.length; i += 1) {
      const d = cum[i] as number;
      if (d > from + 1e-6 && d < to - 1e-6) piece.push(points[i] as Pt);
    }
    piece.push(k === n - 1 ? (points[points.length - 1] as Pt) : at(to));
    const rel = piece.slice(1).map((p, i) => [p[0] - (piece[i] as Pt)[0], p[1] - (piece[i] as Pt)[1]]);
    if (rel.length > 0) pdf.lines(rel, (piece[0] as Pt)[0], (piece[0] as Pt)[1], [1, 1], "S", false);
  }
}

function wave(x: number, y: number, width: number, amplitude: number, cycles: number): Pt[] {
  const points: Pt[] = [];
  const steps = Math.max(10, Math.round(width / 1.5));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    points.push([x + t * width, y + Math.sin(t * cycles * Math.PI * 2) * amplitude]);
  }
  return points;
}

function zigzag(x: number, y: number, width: number, amplitude: number, teeth: number): Pt[] {
  const points: Pt[] = [[x, y]];
  const step = width / teeth;
  for (let i = 0; i < teeth; i += 1) {
    points.push([x + step * i + step / 2, y + (i % 2 === 0 ? -amplitude : amplitude)]);
    points.push([x + step * (i + 1), y]);
  }
  return points;
}

// Ponts : bosses arrondies posées sur la ligne. Les creux entre deux ponts sont
// arrondis aussi (pas de pointe vers le bas à la jonction).
function arches(x: number, y: number, width: number, count: number): Pt[] {
  const points: Pt[] = [];
  const step = width / count;
  const height = (step / 2) * 1.1;
  const steps = count * 40;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const s = Math.sin(Math.PI * count * t);
    const bump = s * s;
    points.push([x + t * width, y - height * bump]);
  }
  return points;
}

// Boucles attachées (cycloïde allongée), comme une rangée d'écailles bouclées :
// le trait monte, fait une boucle en haut, puis redescend sur la ligne.
function loops(x: number, y: number, width: number, count: number, height: number): Pt[] {
  const points: Pt[] = [];
  const a = width / (count * Math.PI * 2);
  const r = a * 2.6;
  const total = count * Math.PI * 2;
  const steps = count * 36;
  for (let i = 0; i <= steps; i += 1) {
    const t = (i / steps) * total;
    points.push([x + a * t + r * Math.sin(t), y - (height / 2) * (1 - Math.cos(t))]);
  }
  return points;
}

function spiral(cx: number, cy: number, radius: number, turns: number): Pt[] {
  const points: Pt[] = [];
  const steps = Math.round(turns * 36);
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const angle = t * turns * Math.PI * 2;
    points.push([cx + Math.cos(angle) * radius * t, cy + Math.sin(angle) * radius * t]);
  }
  return points;
}

function star(cx: number, cy: number, r: number): Pt[] {
  const points: Pt[] = [];
  for (let i = 0; i <= 10; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 === 0 ? r : r * 0.45;
    points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]);
  }
  return points;
}

// Image posée au centre d'une case, sans déformation. Renvoie le rectangle réel.
function photoRect(
  data: string | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
): { x: number; y: number; w: number; h: number } {
  const size = data ? readDataImageSize(data) : null;
  if (!size) return { x, y, w, h };
  return containRect({ x: x + 0.8, y: y + 0.8, w: w - 1.6, h: h - 1.6 }, size);
}

function dashedRect(pdf: jsPDF, x: number, y: number, w: number, h: number, radius = 2) {
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.45);
  pdf.setLineDashPattern([1.6, 1.6], 0);
  pdf.roundedRect(x, y, w, h, radius, radius, "S");
  pdf.setLineDashPattern([], 0);
}

function solidRect(pdf: jsPDF, x: number, y: number, w: number, h: number, fill = false) {
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.5);
  if (fill) {
    pdf.setFillColor(...FILL);
    pdf.roundedRect(x, y, w, h, 2, 2, "FD");
  } else {
    pdf.roundedRect(x, y, w, h, 2, 2, "S");
  }
}

function scissors(pdf: jsPDF, text: PdfText, x: number, y: number) {
  text.set("regular");
  text.size(9);
  text.color(INK);
  text.draw("À découper", x, y, { baseline: "middle" });
}

// ---------- fiches de graphisme ----------

function gesturePage(
  label: string,
  title: string,
  levelLabel: string,
  studentLine: string,
  paint: (pdf: jsPDF, text: PdfText, variant: SheetVariant, top: number) => void,
): NouvelAnSheet {
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      title,
      levelLabel,
      variant === "corrige" ? "Le trait continu montre le geste attendu." : studentLine,
    );
    paint(pdf, text, variant, top);
  }, footer(levelLabel));
  return { label, group: "graphisme", ...pair };
}

function lanternCordsPage(levelId: LevelId, images: Record<string, string>): NouvelAnSheet {
  const levelLabel = levelLabelOf(levelId);
  return gesturePage(
    "Les lanternes suspendues",
    "Les lanternes suspendues",
    levelLabel,
    "Montrez à l'enfant le point de départ, puis demandez-lui de descendre le long de chaque cordon en suivant les pointillés, jusqu'à la lanterne.",
    (pdf, _text, variant, top) => {
      const count = levelId === "MS" ? 5 : 7;
      const lanternW = levelId === "MS" ? 26 : 20;
      const lanternH = lanternW * 1.7;
      const ropeY = top + 6;
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(1.1);
      pdf.line(14, ropeY, 196, ropeY);
      const step = 182 / count;
      const lengths =
        levelId === "MS"
          ? [1, 1, 1, 1, 1]
          : [0.55, 0.85, 0.65, 1, 0.6, 0.9, 0.7];
      const maxLen = BOTTOM - lanternH - ropeY - 2;
      for (let i = 0; i < count; i += 1) {
        const x = 14 + step * i + step / 2;
        const end = ropeY + maxLen * (lengths[i] ?? 1);
        strokeOpen(pdf, [[x, ropeY], [x, end]], variant);
        drawPhoto(pdf, images[NOUVEL_AN_ASSETS.lanterne], x - lanternW / 2, end, lanternW, lanternH);
      }
    },
  );
}

function dragonWavePage(levelId: LevelId, images: Record<string, string>): NouvelAnSheet {
  const levelLabel = levelLabelOf(levelId);
  return gesturePage(
    "Le dragon qui ondule",
    "Le dragon qui ondule",
    levelLabel,
    "Demandez à l'enfant de suivre le corps du dragon sur les pointillés, de la tête jusqu'à la queue, sans lever le crayon.",
    (pdf, _text, variant, top) => {
      const rows = levelId === "MS" ? 4 : 5;
      const band = (BOTTOM - top) / rows;
      const amplitude = levelId === "MS" ? Math.min(10, band * 0.22) : Math.min(7, band * 0.2);
      const cycles = levelId === "MS" ? 2 : 3.5;
      const headW = Math.min(34, band * 0.95);
      const tailW = Math.min(20, band * 0.6);
      for (let row = 0; row < rows; row += 1) {
        const y = top + band * row + band / 2;
        drawPhoto(pdf, images[NOUVEL_AN_ASSETS.dragonTete], 12, y - headW / 2, headW, headW);
        const x0 = 12 + headW;
        const x1 = 196 - tailW;
        strokeOpen(pdf, wave(x0, y, x1 - x0, amplitude, cycles), variant);
        drawPhoto(pdf, images[NOUVEL_AN_ASSETS.dragonQueue], x1, y - tailW * 1.2, tailW, tailW * 1.6);
      }
    },
  );
}

function dragonScalesPage(levelId: LevelId, images: Record<string, string>): NouvelAnSheet {
  const levelLabel = levelLabelOf(levelId);
  const studentLine =
    levelId === "MS"
      ? "Demandez à l'enfant de repasser les ponts des écailles sur les pointillés, de gauche à droite."
      : "Demandez à l'enfant de repasser les boucles, puis les spirales des écailles, sur les pointillés.";
  return gesturePage(
    "Les écailles du dragon",
    "Les écailles du dragon",
    levelLabel,
    studentLine,
    (pdf, _text, variant, top) => {
      const pictureH = 30;
      drawPhoto(pdf, images[NOUVEL_AN_ASSETS.dragon], 70, top, 70, pictureH);
      const areaTop = top + pictureH + 4;
      if (levelId === "MS") {
        const rows = 5;
        const band = (BOTTOM - areaTop) / rows;
        for (let row = 0; row < rows; row += 1) {
          const y = areaTop + band * row + band * 0.72;
          strokeOpen(pdf, arches(18, y, 174, 6), variant);
        }
        return;
      }
      const rows = 5;
      const band = (BOTTOM - areaTop) / rows;
      for (let row = 0; row < 3; row += 1) {
        const y = areaTop + band * row + band * 0.75;
        strokeOpen(pdf, loops(18, y, 170, 7, Math.min(16, band * 0.6)), variant);
      }
      for (let row = 3; row < 5; row += 1) {
        const y = areaTop + band * row + band / 2;
        const radius = Math.min(11, band * 0.4);
        for (let i = 0; i < 6; i += 1) {
          strokeOpen(pdf, spiral(30 + i * 30, y, radius, 2.25), variant);
        }
      }
    },
  );
}

function fireworksPage(levelId: LevelId): NouvelAnSheet {
  const levelLabel = levelLabelOf(levelId);
  return gesturePage(
    "Le feu d'artifice",
    "Le feu d'artifice",
    levelLabel,
    "Demandez à l'enfant de tracer chaque rayon en partant du point du centre, en suivant les pointillés.",
    (pdf, _text, variant, top) => {
      const band = (BOTTOM - top) / 2;
      const radius = Math.min(38, band * 0.4);
      const centers: Pt[] = [
        [58, top + band * 0.5],
        [152, top + band * 0.5],
        [58, top + band * 1.5],
        [152, top + band * 1.5],
      ];
      const rays = levelId === "MS" ? 8 : 10;
      for (const [cx, cy] of centers) {
        for (let i = 0; i < rays; i += 1) {
          const angle = -Math.PI / 2 + (i / rays) * Math.PI * 2;
          const inner = 3;
          const start: Pt = [cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner];
          const end: Pt = [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
          if (levelId === "GS" && i % 2 === 1) {
            const points: Pt[] = [];
            for (let k = 0; k <= 16; k += 1) {
              const t = k / 16;
              const bend = Math.sin(t * Math.PI) * radius * 0.18;
              points.push([
                start[0] + (end[0] - start[0]) * t - Math.sin(angle) * bend,
                start[1] + (end[1] - start[1]) * t + Math.cos(angle) * bend,
              ]);
            }
            strokeOpen(pdf, points, variant, false);
          } else {
            strokeOpen(pdf, [start, end], variant, false);
          }
          if (levelId === "GS") {
            const sx = cx + Math.cos(angle) * (radius + 4);
            const sy = cy + Math.sin(angle) * (radius + 4);
            strokeOpen(pdf, star(sx, sy, 2.6), variant, false);
          }
        }
        pdf.setFillColor(...INK);
        pdf.circle(cx, cy, 1.6, "F");
      }
    },
  );
}

function lionDancePage(levelId: LevelId, images: Record<string, string>): NouvelAnSheet {
  const levelLabel = levelLabelOf(levelId);
  const studentLine =
    levelId === "MS"
      ? "Montrez à l'enfant le point de départ près du lion, puis demandez-lui de suivre le chemin en zigzag sur les pointillés jusqu'au tambour."
      : "Montrez à l'enfant le point de départ près du lion, puis demandez-lui de suivre le chemin en zigzag sur les pointillés jusqu'au tambour.";
  return gesturePage(
    "La danse du lion",
    "La danse du lion",
    levelLabel,
    studentLine,
    (pdf, _text, variant, top) => {
      const rows = 4;
      const band = (BOTTOM - top) / rows;
      const pic = Math.min(30, band * 0.75);
      for (let row = 0; row < rows; row += 1) {
        const y = top + band * row + band / 2;
        drawPhoto(pdf, images[NOUVEL_AN_ASSETS.lionProfil], 12, y - pic / 2, pic, pic);
        drawPhoto(pdf, images[NOUVEL_AN_ASSETS.tambour], 196 - pic, y - pic / 2, pic, pic);
        const x0 = 14 + pic;
        const x1 = 194 - pic;
        if (levelId === "MS") {
          strokeOpen(pdf, zigzag(x0, y, x1 - x0, Math.min(11, band * 0.26), 5), variant);
        } else {
          strokeOpen(pdf, zigzag(x0, y, x1 - x0, Math.min(8, band * 0.2), 9), variant);
        }
      }
    },
  );
}

// ---------- vocabulaire ----------

function vocabPage(
  keys: string[],
  templateId: "relier-image-mot" | "etiquettes-a-decouper" | "ecrire-le-mot",
  label: string,
  studentLine: string,
  images: Record<string, string>,
  seed: number,
  group: NouvelAnSheet["group"] = "vocab",
): NouvelAnSheet {
  const words = keys.map((key) => {
    const word = WORD[key];
    if (!word) throw new Error("Mot inconnu: " + key);
    return { id: word.id, label: word.caps };
  });
  const sheet = generateVocabSheet({
    templateId,
    themeId: "nouvel-an-chinois",
    script: "capitales",
    seed,
    words,
    entitlements: atelierFicheEntitlements(true),
  });
  sheet.themeTitle = "Nouvel An chinois";
  if (sheet.mode === "relier") {
    const byId = new Map(sheet.labels.map((item) => [item.cardId, item]));
    const placed = unalignAnswers(
      sheet.labels.map((item) => item.cardId),
      sheet.cards.map((card) => card.id),
    );
    sheet.labels = placed.map((id) => {
      const item = byId.get(id);
      if (!item) throw new Error("Étiquette manquante.");
      return item;
    });
  }
  for (const card of sheet.cards) {
    if (!/^[A-Z]+$/.test(card.formatted)) {
      throw new Error("Mot affiché avec un accent: " + card.formatted);
    }
  }
  return {
    label,
    group,
    student: new Uint8Array(buildVocabPdf(sheet, "eleve", images, {}, studentLine, 44)),
    answer: new Uint8Array(buildVocabPdf(sheet, "corrige", images, {}, undefined, 44)),
  };
}

// ---------- lettres ----------

function traceWordBlock(
  pdf: jsPDF,
  text: PdfText,
  word: string,
  top: number,
  variant: SheetVariant,
): number {
  const letters = word.split("");
  const mode = variant === "corrige" ? "ink" : "trace";
  // Grand modèle avec les flèches.
  const bigSlot = Math.min(186 / letters.length, 26);
  const bigH = Math.min(30, (bigSlot - 3) * 1.2);
  let x0 = 105 - (bigSlot * letters.length) / 2;
  pdf.setDrawColor(214, 218, 228);
  pdf.setLineWidth(0.25);
  pdf.setLineDashPattern([], 0);
  for (const gy of [top + 1 + bigH * 0.1, top + 1 + bigH * 0.5, top + 1 + bigH * 0.9]) {
    pdf.line(x0, gy, x0 + bigSlot * letters.length, gy);
  }
  letters.forEach((char, index) => {
    drawSchoolGlyph(
      pdf,
      text,
      char,
      { x: x0 + index * bigSlot + 1.5, y: top + 1, w: bigSlot - 3, h: bigH },
      mode,
      variant === "corrige" ? "none" : "arrows",
    );
  });
  // Deux lignes du mot en pointillés, plus petit.
  let y = top + bigH + 6;
  const smallSlot = Math.min(186 / letters.length, 15);
  const smallH = 15;
  x0 = 105 - (smallSlot * letters.length) / 2;
  for (let row = 0; row < 2; row += 1) {
    letters.forEach((char, index) => {
      drawSchoolGlyph(
        pdf,
        text,
        char,
        { x: x0 + index * smallSlot + 1, y, w: smallSlot - 2, h: smallH },
        mode,
        index === 0 && variant === "eleve" ? "dot" : "none",
      );
    });
    y += smallH + 5;
  }
  // Ligne d'écriture.
  const baseline = y + 16;
  drawWriteLines(pdf, 20, baseline, 170);
  if (variant === "corrige") {
    const sampleSlot = 15;
    const sx = 105 - (sampleSlot * letters.length) / 2;
    letters.forEach((char, index) => {
      drawSchoolGlyph(
        pdf,
        text,
        char,
        { x: sx + index * sampleSlot + 0.8, y: baseline - 13.5, w: sampleSlot - 1.6, h: 14 },
        "ink",
        "none",
      );
    });
  }
  return baseline + 4;
}

function tracePage(levelId: LevelId): NouvelAnSheet {
  const levelLabel = levelLabelOf(levelId);
  const gs = levelId === "GS";
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      gs ? "Tracer les mots" : "Tracer les chiffres",
      levelLabel,
      variant === "corrige"
        ? gs
          ? "Modèle : les mots sont repassés, puis écrits sur la ligne."
          : "Modèle : les chiffres sont repassés, puis écrits sur la ligne."
        : gs
          ? "Montrez à l'enfant les flèches du grand mot, puis demandez-lui de repasser les lettres sur les pointillés et d'écrire le mot sur la ligne."
          : "Montrez à l'enfant la flèche, puis demandez-lui de repasser chaque chiffre entre les pointillés et de l'écrire sur la ligne.",
    );
    if (gs) {
      let y = top + 2;
      for (const word of ["LANTERNE", "DRAGON"]) {
        const end = traceWordBlock(pdf, text, word, y, variant);
        y = end + 12;
      }
      return;
    }
    const rows = [["1", "2", "3"], ["4", "5"]];
    const rowH = (272 - top) / rows.length;
    rows.forEach((row, index) => {
      paintPracticeRow(pdf, text, row, 12, top + index * rowH, 186, rowH - 2, variant);
    });
  }, footer(levelLabel));
  return {
    label: gs ? "Tracer LANTERNE et DRAGON" : "Tracer les chiffres de 1 à 5",
    group: "lettres",
    ...pair,
  };
}

function firstLetterPage(levelId: LevelId, images: Record<string, string>): NouvelAnSheet {
  const levelLabel = levelLabelOf(levelId);
  const gs = levelId === "GS";
  const cards = [
    { url: NOUVEL_AN_ASSETS.lanterne, letter: "L", others: ["M", "T"] },
    { url: NOUVEL_AN_ASSETS.dragon, letter: "D", others: ["B", "P"] },
    { url: NOUVEL_AN_ASSETS.chevre, letter: "C", others: ["S", "O"] },
    { url: NOUVEL_AN_ASSETS.ravioli, letter: "R", others: ["N", "A"] },
  ].map((card, index) => {
    const choices = gs ? [card.letter, ...card.others] : [card.letter, card.others[0] ?? "A"];
    // Ordre fixe mais varié : la bonne lettre change de place d'une carte à l'autre.
    const shift = index % choices.length;
    return { ...card, choices: [...choices.slice(shift), ...choices.slice(0, shift)] };
  });
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "La première lettre",
      levelLabel,
      variant === "corrige"
        ? gs
          ? "La lettre entourée est la première lettre du mot, puis elle est écrite dans la case."
          : "La lettre coloriée est la première lettre du mot."
        : gs
          ? "Nommez l'image avec l'enfant, puis demandez-lui d'entourer la première lettre du mot et de l'écrire dans la case."
          : "Nommez l'image avec l'enfant, puis demandez-lui de colorier la première lettre du mot.",
    );
    const gapX = 6;
    const gapY = 5;
    const cardW = (182 - gapX) / 2;
    const cardH = (BOTTOM - top) / 2 - gapY / 2;
    cards.forEach((card, index) => {
      const x = 14 + (index % 2) * (cardW + gapX);
      const y = top + Math.floor(index / 2) * (cardH + gapY);
      pdf.setDrawColor(150, 168, 198);
      pdf.setLineWidth(0.7);
      pdf.roundedRect(x, y, cardW, cardH, 3, 3, "S");
      const picH = cardH * (gs ? 0.5 : 0.58);
      drawPhoto(pdf, images[card.url], x + 6, y + 4, cardW - 12, picH);
      const circleR = gs ? 8.5 : 10;
      const rowY = y + 4 + picH + circleR + 4;
      const spread = gs ? 24 : 30;
      const startX = x + cardW / 2 - ((card.choices.length - 1) * spread) / 2;
      card.choices.forEach((choice, k) => {
        const cx = startX + k * spread;
        const right = variant === "corrige" && choice === card.letter;
        pdf.setDrawColor(...INK);
        pdf.setLineWidth(right ? 1.1 : 0.55);
        if (right && !gs) {
          pdf.setFillColor(...FILL);
          pdf.circle(cx, rowY, circleR, "FD");
        } else {
          pdf.circle(cx, rowY, circleR, "S");
        }
        if (right && gs) {
          pdf.setLineWidth(1.2);
          pdf.ellipse(cx, rowY, circleR + 2.5, circleR + 2.5, "S");
        }
        text.set("bold");
        text.size(22);
        text.color(INK);
        text.draw(choice, cx, rowY, { align: "center", baseline: "middle" });
      });
      if (gs) {
        const boxW = 22;
        const boxH = 18;
        const bx = x + cardW / 2 - boxW / 2;
        const by = rowY + circleR + 5;
        pdf.setDrawColor(...INK);
        pdf.setLineWidth(0.55);
        pdf.roundedRect(bx, by, boxW, boxH, 2, 2, "S");
        if (variant === "corrige") {
          text.set("bold");
          text.size(22);
          text.color(INK);
          text.draw(card.letter, bx + boxW / 2, by + boxH / 2, {
            align: "center",
            baseline: "middle",
          });
        }
      }
    });
  }, footer(levelLabel));
  return { label: "La première lettre", group: "lettres", ...pair };
}

// ---------- découpage et ateliers ----------

function lanternDecorPage(levelId: LevelId, images: Record<string, string>): NouvelAnSheet {
  const levelLabel = levelLabelOf(levelId);
  const gs = levelId === "GS";
  const motifs = gs
    ? [
        NOUVEL_AN_ASSETS.motifNoeud,
        NOUVEL_AN_ASSETS.motifPompon,
        NOUVEL_AN_ASSETS.motifPompon,
        NOUVEL_AN_ASSETS.motifFleur,
        NOUVEL_AN_ASSETS.motifFleur,
      ]
    : [NOUVEL_AN_ASSETS.motifNoeud, NOUVEL_AN_ASSETS.motifPompon, NOUVEL_AN_ASSETS.motifFleur];
  // Places sur le corps de la lanterne, en fraction de l'image (x, y).
  const spots: Pt[] = gs
    ? [
        [0.3, 0.36],
        [0.7, 0.36],
        [0.5, 0.5],
        [0.3, 0.64],
        [0.7, 0.64],
      ]
    : [
        [0.5, 0.36],
        [0.3, 0.6],
        [0.7, 0.6],
      ];
  const piece = gs ? 21 : 26;
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "La lanterne à décorer",
      levelLabel,
      variant === "corrige"
        ? "Chaque motif est collé sur l'emplacement qui porte son numéro."
        : "Aidez l'enfant à découper les motifs, puis demandez-lui de les coller sur la lanterne, chacun sur l'emplacement qui porte le même numéro.",
    );
    const cutH = piece + 16;
    const boxTop = top;
    const boxH = BOTTOM - top - cutH - 6;
    const data = images[NOUVEL_AN_ASSETS.lanterneVide];
    const rect = photoRect(data, 30, boxTop, 150, boxH);
    drawPhoto(pdf, data, rect.x - 0.8, rect.y - 0.8, rect.w + 1.6, rect.h + 1.6);
    spots.forEach(([fx, fy], index) => {
      const cx = rect.x + rect.w * fx;
      const cy = rect.y + rect.h * fy;
      const x = cx - piece / 2;
      const y = cy - piece / 2;
      if (variant === "corrige") {
        drawPhoto(pdf, images[motifs[index] ?? ""], x, y, piece, piece);
      } else {
        dashedRect(pdf, x, y, piece, piece);
        text.set("bold");
        text.size(16);
        text.color(TRACE);
        text.draw(String(index + 1), cx, cy, { align: "center", baseline: "middle" });
      }
    });
    // Bande à découper.
    const bandY = BOTTOM - cutH;
    scissors(pdf, text, 14, bandY + 1);
    const gap = 8;
    const total = motifs.length * piece + (motifs.length - 1) * gap;
    const startX = 105 - total / 2;
    motifs.forEach((url, index) => {
      const x = startX + index * (piece + gap);
      const y = bandY + 7;
      dashedRect(pdf, x, y, piece, piece, 1);
      drawPhoto(pdf, images[url], x + 2, y + 2, piece - 4, piece - 4);
      text.set("bold");
      text.size(10);
      text.color(INK);
      text.draw(String(index + 1), x + piece / 2, y - 2.5, { align: "center", baseline: "middle" });
    });
  }, footer(levelLabel));
  return { label: "La lanterne à décorer", group: "atelier", ...pair };
}

function stickerLanternPage(images: Record<string, string>): NouvelAnSheet {
  const levelLabel = levelLabelOf("MS");
  const counts = [2, 4, 5];
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "Les gommettes sur les lanternes",
      levelLabel,
      variant === "corrige"
        ? "Chaque lanterne porte autant de gommettes que son chiffre."
        : "Donnez les gommettes à l'enfant et lisez-lui le chiffre de chaque lanterne, puis demandez-lui de coller autant de gommettes que le chiffre, un rond par gommette. Si vous n'avez pas de gommettes, l'enfant peut colorier les ronds à la place.",
    );
    const gap = 5;
    const cardH = (BOTTOM - top - gap * (counts.length - 1)) / counts.length;
    counts.forEach((count, index) => {
      const y = top + index * (cardH + gap);
      pdf.setDrawColor(150, 168, 198);
      pdf.setLineWidth(0.7);
      pdf.roundedRect(12, y, 186, cardH, 3, 3, "S");
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.8);
      pdf.circle(40, y + cardH / 2, 15, "S");
      text.set("bold");
      text.size(34);
      text.color(INK);
      text.draw(String(count), 40, y + cardH / 2, { align: "center", baseline: "middle" });
      drawPhoto(pdf, images[NOUVEL_AN_ASSETS.lanterneGommettes], 80, y + 3, 90, cardH - 6);
      if (variant === "corrige") {
        pdf.setFillColor(240, 140, 60);
        for (let k = 0; k < count; k += 1) {
          pdf.circle(66, y + 12 + k * ((cardH - 24) / 4), 2.6, "F");
        }
      }
    });
  }, footer(levelLabel));
  return { label: "Les gommettes sur les lanternes", group: "atelier", ...pair };
}

function garlandPage(levelId: LevelId, images: Record<string, string>): NouvelAnSheet {
  const levelLabel = levelLabelOf(levelId);
  const gs = levelId === "GS";
  const A = NOUVEL_AN_ASSETS;
  const rows: string[][] = gs
    ? [
        [A.lanterne, A.enveloppe, A.chevre, A.lanterne, A.enveloppe, A.chevre, A.lanterne, A.enveloppe, A.chevre],
        [A.mandarine, A.lanterne, A.tambour, A.mandarine, A.lanterne, A.tambour, A.mandarine, A.lanterne, A.tambour],
        [A.lanterne, A.lanterne, A.enveloppe, A.enveloppe, A.lanterne, A.lanterne, A.enveloppe, A.enveloppe, A.lanterne],
        [A.chevre, A.chevre, A.mandarine, A.mandarine, A.chevre, A.chevre, A.mandarine, A.mandarine, A.chevre],
      ]
    : [
        [A.lanterne, A.enveloppe, A.lanterne, A.enveloppe, A.lanterne, A.enveloppe],
        [A.chevre, A.lanterne, A.chevre, A.lanterne, A.chevre, A.lanterne],
        [A.enveloppe, A.mandarine, A.enveloppe, A.mandarine, A.enveloppe, A.mandarine],
      ];
  const empty = gs ? 3 : 2;
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      "La guirlande de la fête",
      levelLabel,
      variant === "corrige"
        ? "Les cases surlignées montrent les gommettes collées qui continuent la suite."
        : gs
          ? "Demandez à l'enfant de trouver le motif qui se répète sur chaque guirlande, puis aidez-le à découper les gommettes du bas et à coller dans les cases vides celles qui continuent la suite. Il y en a plus que nécessaire."
          : "Demandez à l'enfant d'observer comment les images se suivent sur la guirlande, puis aidez-le à découper les gommettes du bas et à coller dans chaque case vide celle qui continue la suite. Il y en a plus que nécessaire.",
    );
    const stripPiece = gs ? 15 : 20;
    // GS : les suites demandent plusieurs fois la même image, d'où deux rangées de gommettes.
    const stripRows = gs ? 2 : 1;
    const stripH = stripRows * (stripPiece + 3) + 8;
    const band = (BOTTOM - stripH - 4 - top) / rows.length;
    rows.forEach((row, r) => {
      const cells = row.length;
      const gap = 2;
      const cell = Math.min((182 - gap * (cells - 1)) / cells, band - 14);
      const total = cells * cell + gap * (cells - 1);
      const x0 = 105 - total / 2;
      const y = top + band * r + (band - cell) / 2 + 3;
      // La corde de la guirlande.
      pdf.setDrawColor(200, 60, 60);
      pdf.setLineWidth(0.9);
      const rope: Pt[] = [];
      for (let k = 0; k <= 40; k += 1) {
        const t = k / 40;
        rope.push([x0 - 4 + t * (total + 8), y - 3 + Math.sin(t * Math.PI) * 2.2]);
      }
      const rel: Pt[] = rope.slice(1).map((p, i) => [p[0] - (rope[i]?.[0] ?? 0), p[1] - (rope[i]?.[1] ?? 0)]);
      pdf.lines(rel, rope[0]?.[0] ?? 0, rope[0]?.[1] ?? 0, [1, 1], "S", false);
      row.forEach((url, k) => {
        const x = x0 + k * (cell + gap);
        const hidden = k >= cells - empty;
        if (hidden && variant === "eleve") {
          dashedRect(pdf, x, y, cell, cell);
          return;
        }
        solidRect(pdf, x, y, cell, cell, hidden);
        drawPhoto(pdf, images[url], x + 1, y + 1, cell - 2, cell - 2);
      });
    });
    // Bande de gommettes à découper : les images des suites, plus quelques autres.
    // Les images nécessaires (en nombre suffisant) plus quelques intrus.
    const strip: string[][] = gs
      ? [
          [A.chevre, A.lanterne, A.mandarine, A.tambour, A.enveloppe, A.dragon, A.petard, A.mandarine],
          [A.enveloppe, A.lanterne, A.chevre, A.mandarine, A.tambour, A.enveloppe, A.petard, A.dragon],
        ]
      : [[A.mandarine, A.lanterne, A.dragon, A.enveloppe, A.chevre, A.lanterne, A.petard, A.enveloppe]];
    const bandY = BOTTOM - stripH;
    pdf.setDrawColor(170, 176, 192);
    pdf.setLineWidth(0.4);
    pdf.setLineDashPattern([1.2, 1.6], 0);
    pdf.line(14, bandY - 2, 196, bandY - 2);
    pdf.setLineDashPattern([], 0);
    text.set("regular");
    text.size(9);
    text.color(INK);
    text.draw(
      variant === "corrige" ? "Gommettes à découper (la bande reste entière)" : "Gommettes à découper",
      14,
      bandY + 3,
      { baseline: "middle" },
    );
    const sgap = 5;
    strip.forEach((line, li) => {
      const stotal = line.length * stripPiece + (line.length - 1) * sgap;
      const sx0 = 105 - stotal / 2;
      line.forEach((url, k) => {
        const x = sx0 + k * (stripPiece + sgap);
        const y = bandY + 8 + li * (stripPiece + 3);
        dashedRect(pdf, x, y, stripPiece, stripPiece, 1.5);
        drawPhoto(pdf, images[url], x + 1.5, y + 1.5, stripPiece - 3, stripPiece - 3);
      });
    });
  }, footer(levelLabel));
  return { label: "La guirlande de la fête", group: "atelier", ...pair };
}

// ---------- coloriages au trait ----------

function lineColoringPage(
  trait: string,
  color: string,
  title: string,
  levelId: LevelId,
  images: Record<string, string>,
): NouvelAnSheet {
  const levelLabel = levelLabelOf(levelId);
  const pair = sheetPair((pdf, text, variant) => {
    const top = openPackSheet(
      pdf,
      text,
      title,
      levelLabel,
      variant === "corrige"
        ? "Exemple de coloriage : l'enfant peut choisir d'autres couleurs."
        : "Demandez à l'enfant de colorier le dessin en restant dans les contours, avec les couleurs de son choix.",
    );
    const data = variant === "corrige" ? images[color] : images[trait];
    const w = 182;
    const h = BOTTOM - top - 2;
    drawPhoto(pdf, data, 14, top + 1, w, h);
  }, footer(levelLabel));
  return { label: title, group: "coloriage", ...pair };
}

// ---------- assemblage ----------

function counted(word: CountWord, counts: number[]): Array<{ count: number; word: CountWord }> {
  return counts.map((count) => ({ count, word }));
}

export function buildNouvelAnSheets(
  images: Record<string, string>,
  seed: number,
  levelId: LevelId,
): NouvelAnSheet[] {
  if (levelId !== "MS" && levelId !== "GS") {
    throw new Error("Le pack Nouvel An chinois existe en MS et en GS.");
  }
  const gs = levelId === "GS";
  const levelLabel = levelLabelOf(levelId);
  const base: NumberTone = { levelLabel, max: gs ? 10 : 5 };
  const A = NOUVEL_AN_ASSETS;
  const lanterne: CountWord = { label: "lanterne", imageUrl: A.lanterne };
  const ravioli: CountWord = { label: "ravioli", imageUrl: A.ravioli };
  const enveloppe: CountWord = { label: "enveloppe", imageUrl: A.enveloppe };
  const petard: CountWord = { label: "pétard", imageUrl: A.traitPetard };
  const chevre: CountWord = { label: "chèvre", imageUrl: A.chevre };
  const quantity = (built: { label: string; student: Uint8Array; answer: Uint8Array }): NouvelAnSheet => ({
    ...built,
    group: "nombres",
  });

  const countTone = (what: string): NumberTone => ({
    ...base,
    instructions: {
      count:
        "Demandez à l'enfant de compter les " +
        what +
        " de chaque cadre, puis de colorier le rond du bon chiffre.",
      write:
        "Demandez à l'enfant de compter les " +
        what +
        " de chaque cadre, puis d'écrire le nombre dans la case.",
    },
  });

  const sheets: NouvelAnSheet[] = [
    // 1. Compter les lanternes
    quantity(
      countPage(
        counted(lanterne, gs ? [4, 7, 9] : [1, 3, 5]),
        images,
        "Compter les lanternes",
        seed + 1,
        countTone("lanternes"),
      ),
    ),
    // 2. Compter les raviolis
    quantity(
      dominoPage(
        gs ? [6, 7, 8, 10] : [2, 3, 4, 5],
        [ravioli],
        images,
        "Compter les raviolis",
        seed + 2,
        countTone("raviolis"),
        "Compte et écris",
        "compact",
      ),
    ),
    // 3. Relier les enveloppes au chiffre
    quantity(
      linkPage(
        gs ? [2, 4, 6, 8, 10] : [1, 2, 3, 4, 5],
        [enveloppe],
        images,
        "Relier les enveloppes au chiffre",
        seed + 3,
        {
          ...base,
          instructions: {
            link: "Demandez à l'enfant de relier chaque groupe d'enveloppes au bon chiffre par un trait.",
          },
        },
        true,
      ),
    ),
    // 4. Colorier les pétards
    quantity(
      colorPage(counted(petard, gs ? [5, 10] : [3, 5]), images, "Colorier les pétards", {
        ...base,
        instructions: {
          color:
            "Lisez le chiffre à l'enfant, puis demandez-lui de colorier autant de pétards que le chiffre. Les autres restent blancs.",
        },
      }),
    ),
    // 5 à 8. Graphisme
    lanternCordsPage(levelId, images),
    dragonWavePage(levelId, images),
    dragonScalesPage(levelId, images),
    fireworksPage(levelId),
    // 9 et 10. Relier l'image au mot
    vocabPage(
      gs ? ["lanterne", "enveloppe", "baguettes", "mandarine"] : ["lanterne", "dragon", "chevre", "lion"],
      "relier-image-mot",
      "Relier l'image au mot, série 1",
      "Demandez à l'enfant de relier chaque image au mot qui lui correspond.",
      images,
      seed + 9,
    ),
    vocabPage(
      gs ? ["feu", "petard", "eventail", "tambour"] : ["enveloppe", "ravioli", "petard", "tambour"],
      "relier-image-mot",
      "Relier l'image au mot, série 2",
      "Demandez à l'enfant de relier chaque image au mot qui lui correspond.",
      images,
      seed + 10,
    ),
    // 11. Étiquettes à découper
    vocabPage(
      gs ? ["dragon", "lion", "chevre", "mandarine"] : ["chevre", "ravioli", "eventail", "baguettes"],
      "etiquettes-a-decouper",
      "Découper et coller les étiquettes",
      "Aidez l'enfant à découper les étiquettes le long des pointillés, puis demandez-lui de coller le bon mot dans la case sous chaque image.",
      images,
      seed + 11,
    ),
    // 12. La lanterne à décorer
    lanternDecorPage(levelId, images),
    // 13. Tracer
    tracePage(levelId),
    // 14. La première lettre
    firstLetterPage(levelId, images),
    // 15 et 16. Coloriages au trait
    lineColoringPage(A.traitChevre, A.chevre, "Colorie la chèvre", levelId, images),
    lineColoringPage(A.traitLion, A.lion, "Colorie le lion", levelId, images),
    // 17. Compter les chèvres
    gs
      ? quantity(
          dominoPage(
            [5, 8, 10],
            [chevre],
            images,
            "Compter les chèvres",
            seed + 17,
            countTone("chèvres"),
            "Compte et écris",
            "compact",
          ),
        )
      : quantity(
          countPage(counted(chevre, [2, 4, 5]), images, "Compter les chèvres", seed + 17, countTone("chèvres")),
        ),
    // 18. La danse du lion
    lionDancePage(levelId, images),
    // 19. Gommettes (MS) ou écrire le mot (GS)
    gs
      ? vocabPage(
          ["chevre", "lion", "enveloppe", "tambour"],
          "ecrire-le-mot",
          "Écrire le mot sous l'image",
          "Demandez à l'enfant de regarder chaque image, puis d'écrire le mot en capitales sur la ligne.",
          images,
          seed + 19,
          "lettres",
        )
      : stickerLanternPage(images),
    // 20. La guirlande de la fête
    garlandPage(levelId, images),
  ];
  return sheets;
}

export const NOUVEL_AN_COVER = [
  NOUVEL_AN_ASSETS.lanterne,
  NOUVEL_AN_ASSETS.dragon,
  NOUVEL_AN_ASSETS.chevre,
  NOUVEL_AN_ASSETS.enveloppe,
  NOUVEL_AN_ASSETS.lion,
  NOUVEL_AN_ASSETS.feuArtifice,
];
