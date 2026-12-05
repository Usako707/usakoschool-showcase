import { createRequire } from "node:module";
import path from "node:path";

import type { jsPDF } from "jspdf";

import { INK, MUTED, type PdfText } from "@/lib/fiches/pdf-kit";

const require = createRequire(import.meta.url);

type Rgb = [number, number, number];

const TRACE: Rgb = [150, 156, 172];
const GREEN: Rgb = [32, 148, 78];

type FontCommand = { command: string; args: number[] };

type FontGlyph = {
  bbox: { minX: number; minY: number; maxX: number; maxY: number };
  path: { commands: FontCommand[] };
};

type SchoolFont = {
  unitsPerEm: number;
  glyphForCodePoint(code: number): FontGlyph;
};

type Stroke = { x: number; y: number; dx: number; dy: number };

let schoolFont: SchoolFont | null = null;

function font(): SchoolFont {
  if (!schoolFont) {
    const fontkit = require("fontkit") as { openSync: (file: string) => SchoolFont };
    const file = path.join(process.cwd(), "public/fonts/Nunito-ExtraBold.ttf");
    schoolFont = fontkit.openSync(file);
  }
  return schoolFont;
}

function glyphFor(char: string): FontGlyph {
  const code = char.codePointAt(0);
  if (code === undefined) throw new Error(`Caractère vide: ${char}`);
  const glyph = font().glyphForCodePoint(code);
  if (!glyph.path.commands.length) throw new Error(`Glyphe vide: ${char}`);
  return glyph;
}

type Placement = {
  left: number;
  top: number;
  width: number;
  height: number;
  tx: (x: number) => number;
  ty: (y: number) => number;
};

function placement(
  glyph: FontGlyph,
  box: { x: number; y: number; w: number; h: number },
): Placement {
  const bounds = glyph.bbox;
  const glyphW = Math.max(1, bounds.maxX - bounds.minX);
  const glyphH = Math.max(1, bounds.maxY - bounds.minY);
  const scale = Math.min((box.w * 0.9) / glyphW, (box.h * 0.9) / glyphH);
  const width = glyphW * scale;
  const height = glyphH * scale;
  const left = box.x + (box.w - width) / 2;
  const top = box.y + (box.h - height) / 2;
  const originX = left - bounds.minX * scale;
  const originY = top + bounds.maxY * scale;
  return {
    left,
    top,
    width,
    height,
    tx: (x) => originX + x * scale,
    ty: (y) => originY - y * scale,
  };
}

function tracePath(pdf: jsPDF, glyph: FontGlyph, place: Placement, mode: "trace" | "ink") {
  const commands = glyph.path.commands;
  let startX = 0;
  let startY = 0;
  let currentX = 0;
  let currentY = 0;
  let open = false;

  const endContour = () => {
    if (!open) return;
    if (mode === "trace") pdf.stroke();
    open = false;
  };

  for (const command of commands) {
    const args = command.args;
    if (command.command === "moveTo") {
      endContour();
      currentX = place.tx(args[0] ?? 0);
      currentY = place.ty(args[1] ?? 0);
      startX = currentX;
      startY = currentY;
      pdf.moveTo(currentX, currentY);
      open = true;
      continue;
    }
    if (command.command === "lineTo") {
      currentX = place.tx(args[0] ?? 0);
      currentY = place.ty(args[1] ?? 0);
      pdf.lineTo(currentX, currentY);
      continue;
    }
    if (command.command === "quadraticCurveTo") {
      const qx = place.tx(args[0] ?? 0);
      const qy = place.ty(args[1] ?? 0);
      const x = place.tx(args[2] ?? 0);
      const y = place.ty(args[3] ?? 0);
      const c1x = currentX + (2 / 3) * (qx - currentX);
      const c1y = currentY + (2 / 3) * (qy - currentY);
      const c2x = x + (2 / 3) * (qx - x);
      const c2y = y + (2 / 3) * (qy - y);
      pdf.curveTo(c1x, c1y, c2x, c2y, x, y);
      currentX = x;
      currentY = y;
      continue;
    }
    if (command.command === "bezierCurveTo") {
      const x1 = place.tx(args[0] ?? 0);
      const y1 = place.ty(args[1] ?? 0);
      const x2 = place.tx(args[2] ?? 0);
      const y2 = place.ty(args[3] ?? 0);
      currentX = place.tx(args[4] ?? 0);
      currentY = place.ty(args[5] ?? 0);
      pdf.curveTo(x1, y1, x2, y2, currentX, currentY);
      continue;
    }
    if (command.command === "closePath") {
      pdf.lineTo(startX, startY);
      currentX = startX;
      currentY = startY;
    }
  }
  if (mode === "ink" && open) pdf.fill();
  else endContour();
}

type ArrowMetrics = {
  shaft: number;
  head: number;
  headHalf: number;
  line: number;
  numSize: number;
  numR: number;
  numBack: number;
};

type Cue = {
  sx: number;
  sy: number;
  ux: number;
  uy: number;
  px: number;
  py: number;
  along: number;
  num: number;
};

export type StrokeCue = {
  startX: number;
  startY: number;
  tipX: number;
  tipY: number;
  tailX: number;
  tailY: number;
  numberX: number;
  numberY: number;
  number: number;
};

function arrowMetrics(boxH: number): ArrowMetrics {
  const scale = Math.max(0.88, Math.min(1, boxH / 40));
  return {
    shaft: 4.2 * scale,
    head: 2.05 * scale,
    headHalf: 0.78 * scale,
    line: Math.max(0.26, 0.32 * scale),
    numSize: 8 * scale,
    // Rayon de collision un peu plus petit que le chiffre dessiné : le chiffre
    // reste dans l'axe, collé à la queue, sans être poussé sur le côté.
    numR: 1.15 * scale,
    numBack: 1.55 * scale,
  };
}

function cueGeometry(cue: Cue, metrics: ArrowMetrics) {
  const tailX = cue.sx + cue.ux * cue.along;
  const tailY = cue.sy + cue.uy * cue.along;
  const tipX = tailX + cue.ux * metrics.shaft;
  const tipY = tailY + cue.uy * metrics.shaft;
  // Numéro + flèche : un seul bloc. Le chiffre est juste derrière la queue,
  // dans le sens inverse de la flèche (au-dessus si elle descend, à gauche si elle va à droite).
  return {
    tipX,
    tipY,
    tailX,
    tailY,
    numberX: tailX - cue.ux * metrics.numBack,
    numberY: tailY - cue.uy * metrics.numBack,
  };
}

function cueCircles(cue: Cue, metrics: ArrowMetrics): Array<{ x: number; y: number; r: number }> {
  const geometry = cueGeometry(cue, metrics);
  const shaftR = metrics.line * 0.5 + 0.36;
  const circles = [0.12, 0.42].map((t) => ({
    x: geometry.tailX + cue.ux * metrics.shaft * t,
    y: geometry.tailY + cue.uy * metrics.shaft * t,
    r: shaftR,
  }));
  circles.push({
    x: geometry.tipX - cue.ux * metrics.head * 0.55,
    y: geometry.tipY - cue.uy * metrics.head * 0.55,
    r: metrics.headHalf * 0.62 + 0.12,
  });
  circles.push({
    x: geometry.tipX - cue.ux * metrics.head,
    y: geometry.tipY - cue.uy * metrics.head,
    r: metrics.headHalf + 0.1,
  });
  if (cue.num > 0) {
    circles.push({ x: geometry.numberX, y: geometry.numberY, r: metrics.numR });
  }
  return circles;
}

function cueOverlap(left: Cue, right: Cue, metrics: ArrowMetrics): number {
  const a = cueCircles(left, metrics);
  const b = cueCircles(right, metrics);
  let total = 0;
  for (const one of a) {
    for (const other of b) {
      const gap = one.r + other.r + 0.28 - Math.hypot(one.x - other.x, one.y - other.y);
      if (gap > 0) total += gap;
    }
  }
  return total;
}

function outsideBox(
  cue: Cue,
  metrics: ArrowMetrics,
  box: { x: number; y: number; w: number; h: number },
): number {
  const geometry = cueGeometry(cue, metrics);
  const points = [
    [geometry.tipX, geometry.tipY],
    [geometry.tailX, geometry.tailY],
    [geometry.numberX, geometry.numberY],
  ];
  const margin = 7;
  let total = 0;
  for (const [x, y] of points) {
    if (x === undefined || y === undefined) continue;
    total += Math.max(0, box.x - margin - x);
    total += Math.max(0, x - (box.x + box.w + margin));
    total += Math.max(0, box.y - margin - y);
    total += Math.max(0, y - (box.y + box.h + margin));
  }
  return total;
}

function placeCues(
  starts: Array<{ x: number; y: number; ux: number; uy: number; num: number }>,
  metrics: ArrowMetrics,
  box: { x: number; y: number; w: number; h: number },
): Cue[] {
  const alongs = [0, 0.4, 0.8, 1.2, 1.6, 2, 2.4, 2.8, 3.2, 3.6, 4];
  const cues: Cue[] = starts.map((start) => ({
    sx: start.x,
    sy: start.y,
    ux: start.ux,
    uy: start.uy,
    px: -start.uy,
    py: start.ux,
    along: 0,
    num: start.num,
  }));
  let bestCost = Number.POSITIVE_INFINITY;
  let bestAlongs = cues.map(() => 0);
  const search = (index: number, cost: number) => {
    if (cost >= bestCost) return;
    if (index === cues.length) {
      let overlap = 0;
      for (let left = 0; left < cues.length; left += 1) {
        for (let right = left + 1; right < cues.length; right += 1) {
          const one = cues[left];
          const other = cues[right];
          if (one && other) overlap += cueOverlap(one, other, metrics);
        }
      }
      const total = overlap * 120 + cost;
      if (total < bestCost) {
        bestCost = total;
        bestAlongs = cues.map((cue) => cue.along);
      }
      return;
    }
    const current = cues[index];
    if (!current) return;
    for (const along of alongs) {
      current.along = along;
      search(index + 1, cost + along * 1.6 + outsideBox(current, metrics, box) * 20);
    }
  };
  search(0, 0);
  cues.forEach((cue, index) => {
    cue.along = bestAlongs[index] ?? 0;
  });
  return cues;
}

function resolveCues(
  starts: Parameters<typeof placeCues>[0],
  box: { x: number; y: number; w: number; h: number },
): { cues: Cue[]; metrics: ArrowMetrics } {
  const metrics = arrowMetrics(box.h);
  return { cues: placeCues(starts, metrics, box), metrics };
}

function drawCue(pdf: jsPDF, text: PdfText, cue: Cue, metrics: ArrowMetrics) {
  const geometry = cueGeometry(cue, metrics);
  const baseX = geometry.tipX - cue.ux * metrics.head;
  const baseY = geometry.tipY - cue.uy * metrics.head;
  pdf.setDrawColor(...GREEN);
  pdf.setFillColor(...GREEN);
  pdf.setLineWidth(metrics.line);
  pdf.setLineCap("round");
  pdf.setLineDashPattern([], 0);
  pdf.line(geometry.tailX, geometry.tailY, baseX, baseY);
  pdf.lines(
    [
      [
        -cue.ux * metrics.head + cue.px * metrics.headHalf,
        -cue.uy * metrics.head + cue.py * metrics.headHalf,
      ],
      [-2 * cue.px * metrics.headHalf, -2 * cue.py * metrics.headHalf],
    ],
    geometry.tipX,
    geometry.tipY,
    [1, 1],
    "F",
    true,
  );
  if (cue.num <= 0) return;
  text.set("bold");
  text.size(metrics.numSize);
  text.color(GREEN);
  text.draw(String(cue.num), geometry.numberX, geometry.numberY, {
    align: "center",
    baseline: "middle",
  });
}

function glyphBox(char: string, box: { x: number; y: number; w: number; h: number }): Placement {
  const digit = char >= "0" && char <= "9";
  return digit ? framePlacement(box) : placement(glyphFor(char), box);
}

function strokeStarts(char: string, box: { x: number; y: number; w: number; h: number }) {
  const strokes = STROKES[char] ?? [];
  const place = glyphBox(char, box);
  // Le 8 est un seul trait, mais ses trois flèches de sens portent un numéro.
  const numbered = strokes.length > 1 || char === "8";
  return strokes.map((stroke, index) => {
    const vx = stroke.dx * place.width;
    const vy = stroke.dy * place.height;
    const length = Math.hypot(vx, vy) || 1;
    return {
      x: place.left + stroke.x * place.width,
      y: place.top + stroke.y * place.height,
      ux: vx / length,
      uy: vy / length,
      num: numbered ? index + 1 : 0,
    };
  });
}

function cueFromStroke(stroke: Stroke, place: Placement, num = 0): Cue {
  const vx = stroke.dx * place.width;
  const vy = stroke.dy * place.height;
  const length = Math.hypot(vx, vy) || 1;
  const ux = vx / length;
  const uy = vy / length;
  return {
    sx: place.left + stroke.x * place.width,
    sy: place.top + stroke.y * place.height,
    ux,
    uy,
    px: -uy,
    py: ux,
    along: 0,
    num,
  };
}

export function strokeCuesOverlap(
  char: string,
  box: { x: number; y: number; w: number; h: number },
): number {
  const strokes = STROKES[char] ?? [];
  if (strokes.length < 2 || box.h < 26) return 0;
  const resolved = resolveCues(strokeStarts(char, box), box);
  let worst = 0;
  resolved.cues.forEach((cue, index) => {
    resolved.cues.forEach((other, otherIndex) => {
      if (otherIndex <= index) return;
      worst = Math.max(worst, cueOverlap(cue, other, resolved.metrics));
    });
  });
  return worst;
}

export function layoutStrokeCues(
  char: string,
  box: { x: number; y: number; w: number; h: number },
): StrokeCue[] {
  const strokes = STROKES[char] ?? [];
  if (strokes.length === 0 || box.h < 26) return [];
  const resolved = resolveCues(strokeStarts(char, box), box);
  return resolved.cues.map((cue) => {
    const geometry = cueGeometry(cue, resolved.metrics);
    return {
      startX: cue.sx,
      startY: cue.sy,
      tipX: geometry.tipX,
      tipY: geometry.tipY,
      tailX: geometry.tailX,
      tailY: geometry.tailY,
      numberX: geometry.numberX,
      numberY: geometry.numberY,
      number: cue.num,
    };
  });
}

type Segment = { x1: number; y1: number; x2: number; y2: number; x3?: number; y3?: number };

// Boîte commune des chiffres Nunito (le 0). Tous les chiffres s'y calent :
// même ligne de tête, même ligne de base, même échelle.
const DIGIT_FRAME = { minX: 37, minY: -11, maxX: 563, maxY: 716 };
const FRAME_W = DIGIT_FRAME.maxX - DIGIT_FRAME.minX;
const FRAME_H = DIGIT_FRAME.maxY - DIGIT_FRAME.minY;
// Épaisseur du jambage du 0, pour que les traits ajoutés aient le même poids.
const DIGIT_STROKE = 149;
const TEN_GAP = 1.4;
// Le centre du trait est rentré d'un demi-trait : le bord de l'encre touche le cadre.
const INSET_Y = DIGIT_STROKE / 2 / FRAME_H;

// Traits ajoutés au glyphe Nunito. Coordonnées dans le cadre commun (y vers le bas).
const ADDED_SEGMENTS: Record<string, readonly Segment[]> = {
  // Barre du 7 : même contour creux pointillé que les autres chiffres,
  // du même poids que le jambage, sans sortir du cadre.
  "7": [{ x1: 0.3, y1: 0.5, x2: 0.78, y2: 0.5 }],
};

// Chiffres dont la forme Nunito ne suit pas le modèle de l'école.
// Le 1 : petit montant oblique, puis verticale, sans pied.
// Le 4 ouvert : oblique puis barre, et une verticale qui traverse la barre,
// le tout dans la même hauteur que les autres chiffres.
const REPLACED_SEGMENTS: Record<string, readonly Segment[]> = {
  "1": [
    { x1: 0.24, y1: 0.32, x2: 0.58, y2: INSET_Y },
    { x1: 0.58, y1: INSET_Y, x2: 0.58, y2: 1 - INSET_Y },
  ],
  "4": [
    // Diagonale depuis 85 % de la hauteur, juste à gauche de la verticale,
    // jusqu'à 60 % de la hauteur à gauche, puis barre qui dépasse un peu.
    { x1: 0.5, y1: 0.15, x2: 0.18, y2: 0.6, x3: 0.84, y3: 0.6 },
    { x1: 0.74, y1: INSET_Y, x2: 0.74, y2: 1 - INSET_Y },
  ],
};

function segmentPoints(segment: Segment): Array<{ x: number; y: number }> {
  const points = [
    { x: segment.x1, y: segment.y1 },
    { x: segment.x2, y: segment.y2 },
  ];
  if (segment.x3 !== undefined && segment.y3 !== undefined) {
    points.push({ x: segment.x3, y: segment.y3 });
  }
  return points;
}

function turn(from: number, to: number): number {
  let delta = to - from;
  while (delta <= -Math.PI) delta += Math.PI * 2;
  while (delta > Math.PI) delta -= Math.PI * 2;
  return delta;
}

function capArc(
  origin: [number, number],
  startAngle: number,
  sweep: number,
  radius: number,
): Array<[number, number]> {
  const steps = 10;
  const points: Array<[number, number]> = [];
  for (let step = 0; step <= steps; step += 1) {
    const angle = startAngle + (sweep * step) / steps;
    points.push([origin[0] + Math.cos(angle) * radius, origin[1] + Math.sin(angle) * radius]);
  }
  return points;
}

function sideArc(
  center: [number, number],
  fromNormal: [number, number],
  toNormal: [number, number],
  sign: number,
  half: number,
): Array<[number, number]> {
  const start = Math.atan2(sign * fromNormal[1], sign * fromNormal[0]);
  const end = Math.atan2(sign * toNormal[1], sign * toNormal[0]);
  return capArc(center, start, turn(start, end), half);
}

function lineHit(
  origin: [number, number],
  dir: [number, number],
  otherOrigin: [number, number],
  otherDir: [number, number],
): [number, number] | null {
  const den = dir[0] * otherDir[1] - dir[1] * otherDir[0];
  if (Math.abs(den) < 1e-9) return null;
  const dx = otherOrigin[0] - origin[0];
  const dy = otherOrigin[1] - origin[1];
  const t = (dx * otherDir[1] - dy * otherDir[0]) / den;
  return [origin[0] + dir[0] * t, origin[1] + dir[1] * t];
}

// Côté rentrant : les bords se rejoignent en onglet. Un arc de rayon
// « half » centré sur le sommet entrerait dans le trait.
function joinSide(
  center: [number, number],
  fromNormal: [number, number],
  toNormal: [number, number],
  dirFrom: [number, number],
  dirTo: [number, number],
  sign: number,
  half: number,
  concave: boolean,
): Array<[number, number]> {
  if (!concave) return sideArc(center, fromNormal, toNormal, sign, half);
  const start: [number, number] = [
    center[0] + sign * fromNormal[0] * half,
    center[1] + sign * fromNormal[1] * half,
  ];
  const end: [number, number] = [
    center[0] + sign * toNormal[0] * half,
    center[1] + sign * toNormal[1] * half,
  ];
  const hit = lineHit(start, dirFrom, end, dirTo);
  if (!hit) return [start, end];
  const vx = hit[0] - center[0];
  const vy = hit[1] - center[1];
  const reach = Math.hypot(vx, vy);
  const onSide = vx * sign * fromNormal[0] + vy * sign * fromNormal[1];
  if (onSide <= 0 || reach > half * 4 || reach < half * 0.15) return [start, end];
  return [start, hit];
}

function capToward(
  origin: [number, number],
  normal: [number, number],
  outward: [number, number],
  half: number,
  fromSign: number,
  toSign: number,
): Array<[number, number]> {
  const start = Math.atan2(fromSign * normal[1], fromSign * normal[0]);
  const end = Math.atan2(toSign * normal[1], toSign * normal[0]);
  let sweep = turn(start, end);
  const out = Math.atan2(outward[1], outward[0]);
  if (Math.abs(turn(start + sweep / 2, out)) > Math.PI / 2) {
    sweep = sweep > 0 ? sweep - Math.PI * 2 : sweep + Math.PI * 2;
  }
  return capArc(origin, start, sweep, half);
}

function channelPolygon(points: Array<[number, number]>, half: number): Array<[number, number]> {
  if (points.length < 2) return [];
  const dirs: Array<[number, number]> = [];
  const normals: Array<[number, number]> = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const current = points[index];
    const next = points[index + 1];
    if (!current || !next) continue;
    const dx = next[0] - current[0];
    const dy = next[1] - current[1];
    const length = Math.hypot(dx, dy) || 1;
    dirs.push([dx / length, dy / length]);
    normals.push([-dy / length, dx / length]);
  }
  const start = points[0];
  const end = points[points.length - 1];
  const startNormal = normals[0];
  const endNormal = normals[normals.length - 1];
  const second = points[1];
  const beforeEnd = points[points.length - 2];
  if (!start || !end || !startNormal || !endNormal || !second || !beforeEnd) return [];

  const left: Array<[number, number]> = [
    [start[0] + startNormal[0] * half, start[1] + startNormal[1] * half],
  ];
  const right: Array<[number, number]> = [
    [start[0] - startNormal[0] * half, start[1] - startNormal[1] * half],
  ];
  for (let vertex = 1; vertex < points.length - 1; vertex += 1) {
    const center = points[vertex];
    const fromNormal = normals[vertex - 1];
    const toNormal = normals[vertex];
    const dirFrom = dirs[vertex - 1];
    const dirTo = dirs[vertex];
    if (!center || !fromNormal || !toNormal || !dirFrom || !dirTo) continue;
    const turning = dirFrom[0] * dirTo[1] - dirFrom[1] * dirTo[0];
    left.push(
      ...joinSide(center, fromNormal, toNormal, dirFrom, dirTo, 1, half, turning > 1e-6).slice(1),
    );
    right.push(
      ...joinSide(center, fromNormal, toNormal, dirFrom, dirTo, -1, half, turning < -1e-6).slice(1),
    );
  }
  left.push([end[0] + endNormal[0] * half, end[1] + endNormal[1] * half]);
  right.push([end[0] - endNormal[0] * half, end[1] - endNormal[1] * half]);

  const startOut: [number, number] = [start[0] - second[0], start[1] - second[1]];
  const endOut: [number, number] = [end[0] - beforeEnd[0], end[1] - beforeEnd[1]];
  const startCap = capToward(start, startNormal, startOut, half, -1, 1);
  const endCap = capToward(end, endNormal, endOut, half, 1, -1);
  return [...startCap, ...left.slice(1), ...endCap.slice(1), ...right.slice(0, -1).reverse()];
}

type Pt = [number, number];
type ShapeKind = "solid" | "font";

type OutlineShape = { pts: Pt[]; kind: ShapeKind };

function pointInPoly(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let index = 0, prev = poly.length - 1; index < poly.length; prev = index, index += 1) {
    const current = poly[index];
    const previous = poly[prev];
    if (!current || !previous) continue;
    if (current[1] > p[1] === previous[1] > p[1]) continue;
    const x =
      previous[0] +
      ((p[1] - previous[1]) / (current[1] - previous[1])) * (current[0] - previous[0]);
    if (x > p[0]) inside = !inside;
  }
  return inside;
}

function dedupeRing(pts: Pt[]): Pt[] {
  const ring: Pt[] = [];
  for (const point of pts) {
    const last = ring[ring.length - 1];
    if (last && Math.hypot(last[0] - point[0], last[1] - point[1]) < 0.01) continue;
    ring.push(point);
  }
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (
    first &&
    last &&
    ring.length > 1 &&
    Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.01
  ) {
    ring.pop();
  }
  return ring;
}

function polygonArea(pts: Pt[]): number {
  let sum = 0;
  for (let index = 0; index < pts.length; index += 1) {
    const a = pts[index];
    const b = pts[(index + 1) % pts.length];
    if (!a || !b) continue;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

function paintScan(
  mask: Uint8Array,
  width: number,
  height: number,
  polys: Pt[][],
  originX: number,
  originY: number,
  scale: number,
  operation: "or" | "xor",
) {
  const scans: number[][] = Array.from({ length: height }, () => []);
  for (const poly of polys) {
    for (let index = 0; index < poly.length; index += 1) {
      const a = poly[index];
      const b = poly[(index + 1) % poly.length];
      if (!a || !b) continue;
      const y0 = (a[1] - originY) * scale;
      const y1 = (b[1] - originY) * scale;
      if (y0 === y1) continue;
      const x0 = (a[0] - originX) * scale;
      const x1 = (b[0] - originX) * scale;
      const [ay, by, ax, bx] = y0 < y1 ? [y0, y1, x0, x1] : [y1, y0, x1, x0];
      const from = Math.max(0, Math.ceil(ay));
      const to = Math.min(height - 1, Math.floor(by - 1e-9));
      for (let y = from; y <= to; y += 1) {
        const x = ax + ((y - ay) / (by - ay)) * (bx - ax);
        scans[y]?.push(x);
      }
    }
  }
  for (let y = 0; y < height; y += 1) {
    const row = scans[y];
    if (!row || row.length < 2) continue;
    row.sort((a, b) => a - b);
    for (let index = 0; index + 1 < row.length; index += 2) {
      const start = Math.max(0, Math.ceil(row[index] ?? 0));
      const end = Math.min(width - 1, Math.floor((row[index + 1] ?? 0) - 1e-9));
      for (let x = start; x <= end; x += 1) {
        const offset = y * width + x;
        if (operation === "xor") mask[offset] = mask[offset] ? 0 : 1;
        else mask[offset] = 1;
      }
    }
  }
}

function shapeCovers(point: Pt, shapes: OutlineShape[]): boolean {
  let fontHits = 0;
  for (const shape of shapes) {
    if (!pointInPoly(point, shape.pts)) continue;
    if (shape.kind === "solid") return true;
    fontHits += 1;
  }
  return fontHits % 2 === 1;
}

function marchContours(
  mask: Uint8Array,
  width: number,
  height: number,
  shapes: OutlineShape[],
  originX: number,
  originY: number,
  scale: number,
): Pt[][] {
  const segments: Array<[Pt, Pt]> = [];
  const mid = (x: number, y: number, edge: number): Pt => {
    if (edge === 0) return [x + 0.5, y];
    if (edge === 1) return [x + 1, y + 0.5];
    if (edge === 2) return [x + 0.5, y + 1];
    return [x, y + 0.5];
  };
  const push = (x: number, y: number, edges: number[]) => {
    for (let index = 0; index + 1 < edges.length; index += 2) {
      const a = edges[index];
      const b = edges[index + 1];
      if (a === undefined || b === undefined) continue;
      segments.push([mid(x, y, a), mid(x, y, b)]);
    }
  };
  for (let y = 0; y < height - 1; y += 1) {
    for (let x = 0; x < width - 1; x += 1) {
      const a = mask[y * width + x] ? 1 : 0;
      const b = mask[y * width + x + 1] ? 1 : 0;
      const c = mask[(y + 1) * width + x + 1] ? 1 : 0;
      const d = mask[(y + 1) * width + x] ? 1 : 0;
      const code = a | (b << 1) | (c << 2) | (d << 3);
      if (code === 0 || code === 15) continue;
      if (code === 5 || code === 10) {
        const center: Pt = [originX + (x + 1) / scale, originY + (y + 1) / scale];
        const joined = shapeCovers(center, shapes);
        if (code === 5) push(x, y, joined ? [0, 1, 3, 2] : [0, 3, 1, 2]);
        else push(x, y, joined ? [0, 3, 1, 2] : [0, 1, 2, 3]);
        continue;
      }
      const table: Record<number, number[]> = {
        1: [0, 3],
        2: [0, 1],
        3: [3, 1],
        4: [1, 2],
        6: [0, 2],
        7: [3, 2],
        8: [2, 3],
        9: [0, 2],
        11: [1, 2],
        12: [3, 1],
        13: [0, 1],
        14: [0, 3],
      };
      push(x, y, table[code] ?? []);
    }
  }
  const key = (point: Pt) => `${Math.round(point[0] * 2)}:${Math.round(point[1] * 2)}`;
  const at = new Map<string, Array<[Pt, Pt]>>();
  const add = (point: Pt, segment: [Pt, Pt]) => {
    const list = at.get(key(point)) ?? [];
    list.push(segment);
    at.set(key(point), list);
  };
  for (const segment of segments) {
    add(segment[0], segment);
    add(segment[1], segment);
  }
  const used = new Set<[Pt, Pt]>();
  const loops: Pt[][] = [];
  for (const segment of segments) {
    if (used.has(segment)) continue;
    used.add(segment);
    const loop: Pt[] = [segment[0]];
    let current = segment[1];
    let closed = false;
    for (let guard = 0; guard < segments.length + 2; guard += 1) {
      loop.push(current);
      if (key(current) === key(segment[0]) && loop.length > 2) {
        closed = true;
        break;
      }
      const next = (at.get(key(current)) ?? []).find((item) => !used.has(item));
      if (!next) break;
      used.add(next);
      current = key(next[0]) === key(current) ? next[1] : next[0];
    }
    if (closed && loop.length > 4) loops.push(loop);
  }
  return loops;
}

function simplifyRing(points: Pt[], epsilon: number): Pt[] {
  if (points.length < 4) return points;
  const closed =
    points[0] && points[points.length - 1]
      ? Math.hypot(
          points[0][0] - points[points.length - 1]![0],
          points[0][1] - points[points.length - 1]![1],
        ) < 1e-6
      : false;
  const open = closed ? points.slice(0, -1) : points.slice();
  const keep = new Array(open.length).fill(false);
  keep[0] = true;
  keep[open.length - 1] = true;
  const stack: Array<[number, number]> = [[0, open.length - 1]];
  while (stack.length) {
    const range = stack.pop();
    if (!range) break;
    const [from, to] = range;
    const start = open[from];
    const end = open[to];
    if (!start || !end) continue;
    let best = -1;
    let bestDist = 0;
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const len = Math.hypot(dx, dy) || 1;
    for (let index = from + 1; index < to; index += 1) {
      const point = open[index];
      if (!point) continue;
      const dist = Math.abs((point[0] - start[0]) * dy - (point[1] - start[1]) * dx) / len;
      if (dist > bestDist) {
        bestDist = dist;
        best = index;
      }
    }
    if (best >= 0 && bestDist > epsilon) {
      keep[best] = true;
      stack.push([from, best], [best, to]);
    }
  }
  const ring = open.filter((_, index) => keep[index]);
  return ring.length >= 3 ? ring : open;
}

// Contour de l'encre réunie. Le calcul géométrique des croisements laisse
// des bouts selon la taille ; la grille donne le même bord partout.
function rasterContours(shapes: OutlineShape[]): Pt[][] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const shape of shapes) {
    for (const point of shape.pts) {
      minX = Math.min(minX, point[0]);
      minY = Math.min(minY, point[1]);
      maxX = Math.max(maxX, point[0]);
      maxY = Math.max(maxY, point[1]);
    }
  }
  if (!Number.isFinite(minX)) return [];
  const pad = 0.8;
  const scale = 10;
  const originX = minX - pad;
  const originY = minY - pad;
  const width = Math.max(2, Math.ceil((maxX - minX + pad * 2) * scale));
  const height = Math.max(2, Math.ceil((maxY - minY + pad * 2) * scale));
  const mask = new Uint8Array(width * height);
  const fonts = shapes.filter((shape) => shape.kind === "font").map((shape) => shape.pts);
  const solids = shapes.filter((shape) => shape.kind === "solid").map((shape) => shape.pts);
  if (fonts.length) paintScan(mask, width, height, fonts, originX, originY, scale, "xor");
  for (const solid of solids) {
    paintScan(mask, width, height, [solid], originX, originY, scale, "or");
  }
  return marchContours(mask, width, height, shapes, originX, originY, scale)
    .map((loop) =>
      simplifyRing(
        loop.map((point) => [originX + point[0] / scale, originY + point[1] / scale] as Pt),
        0.12,
      ),
    )
    .filter((ring) => ring.length >= 3 && Math.abs(polygonArea(ring)) > 0.4);
}

function channelPolygons(place: Placement, segments: readonly Segment[]): Pt[][] {
  const half = (DIGIT_STROKE / 2 / FRAME_H) * place.height;
  return segments
    .map((segment) => {
      const mapped = segmentPoints(segment).map(
        (point) => [place.left + point.x * place.width, place.top + point.y * place.height] as Pt,
      );
      return channelPolygon(mapped, half);
    })
    .filter((polygon) => polygon.length >= 3);
}

function flattenCubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, out: Pt[], tol: number) {
  const dx = p3[0] - p0[0];
  const dy = p3[1] - p0[1];
  const len = Math.hypot(dx, dy) || 1;
  const d1 = Math.abs((p1[0] - p0[0]) * dy - (p1[1] - p0[1]) * dx) / len;
  const d2 = Math.abs((p2[0] - p0[0]) * dy - (p2[1] - p0[1]) * dx) / len;
  if (Math.max(d1, d2) <= tol) {
    out.push(p3);
    return;
  }
  const ab: Pt = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
  const bc: Pt = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
  const cd: Pt = [(p2[0] + p3[0]) / 2, (p2[1] + p3[1]) / 2];
  const abc: Pt = [(ab[0] + bc[0]) / 2, (ab[1] + bc[1]) / 2];
  const bcd: Pt = [(bc[0] + cd[0]) / 2, (bc[1] + cd[1]) / 2];
  const mid: Pt = [(abc[0] + bcd[0]) / 2, (abc[1] + bcd[1]) / 2];
  flattenCubic(p0, ab, abc, mid, out, tol);
  flattenCubic(mid, bcd, cd, p3, out, tol);
}

function flattenGlyph(glyph: FontGlyph, place: Placement): Pt[][] {
  const contours: Pt[][] = [];
  let current: Pt[] = [];
  let x = 0;
  let y = 0;
  let start: Pt = [0, 0];
  const tol = 0.06;
  const push = (point: Pt) => {
    const last = current[current.length - 1];
    if (last && Math.hypot(last[0] - point[0], last[1] - point[1]) < 0.01) return;
    current.push(point);
  };
  const close = () => {
    const ring = dedupeRing(current);
    if (ring.length >= 3) contours.push(ring);
    current = [];
  };
  for (const command of glyph.path.commands) {
    const args = command.args;
    if (command.command === "moveTo") {
      if (current.length) close();
      x = place.tx(args[0] ?? 0);
      y = place.ty(args[1] ?? 0);
      start = [x, y];
      current = [[x, y]];
      continue;
    }
    if (command.command === "lineTo") {
      x = place.tx(args[0] ?? 0);
      y = place.ty(args[1] ?? 0);
      push([x, y]);
      continue;
    }
    if (command.command === "quadraticCurveTo" || command.command === "bezierCurveTo") {
      const cubic =
        command.command === "quadraticCurveTo"
          ? {
              c1: [
                x + (2 / 3) * (place.tx(args[0] ?? 0) - x),
                y + (2 / 3) * (place.ty(args[1] ?? 0) - y),
              ] as Pt,
              c2: [
                place.tx(args[2] ?? 0) +
                  (2 / 3) * (place.tx(args[0] ?? 0) - place.tx(args[2] ?? 0)),
                place.ty(args[3] ?? 0) +
                  (2 / 3) * (place.ty(args[1] ?? 0) - place.ty(args[3] ?? 0)),
              ] as Pt,
              end: [place.tx(args[2] ?? 0), place.ty(args[3] ?? 0)] as Pt,
            }
          : {
              c1: [place.tx(args[0] ?? 0), place.ty(args[1] ?? 0)] as Pt,
              c2: [place.tx(args[2] ?? 0), place.ty(args[3] ?? 0)] as Pt,
              end: [place.tx(args[4] ?? 0), place.ty(args[5] ?? 0)] as Pt,
            };
      const extra: Pt[] = [];
      flattenCubic([x, y], cubic.c1, cubic.c2, cubic.end, extra, tol);
      for (const point of extra) push(point);
      x = cubic.end[0];
      y = cubic.end[1];
      continue;
    }
    if (command.command === "closePath") {
      push(start);
      close();
    }
  }
  if (current.length) close();
  return contours;
}

function outlineShapes(char: string, place: Placement): { shapes: OutlineShape[]; plain: boolean } {
  const replaced = REPLACED_SEGMENTS[char];
  const added = replaced ? [] : (ADDED_SEGMENTS[char] ?? []);
  if (!replaced && added.length === 0) {
    return {
      shapes: flattenGlyph(glyphFor(char), place).map((pts) => ({ pts, kind: "font" as const })),
      plain: true,
    };
  }
  const solids = channelPolygons(place, replaced ?? added).map((pts) => ({
    pts,
    kind: "solid" as const,
  }));
  const fonts = added.length
    ? flattenGlyph(glyphFor(char), place).map((pts) => ({ pts, kind: "font" as const }))
    : [];
  return { shapes: [...fonts, ...solids], plain: false };
}

function unitedContours(shapes: OutlineShape[]): Pt[][] {
  const united = rasterContours(shapes);
  return united.length ? united : shapes.map((shape) => shape.pts);
}

function paintContours(pdf: jsPDF, contours: Pt[][], mode: "trace" | "ink", boxH: number) {
  if (!contours.length) return;
  if (mode === "trace") {
    pdf.setDrawColor(...TRACE);
    pdf.setLineWidth(boxH > 28 ? 0.85 : 0.5);
    pdf.setLineCap("round");
    pdf.setLineJoin("round");
    pdf.setLineDashPattern(boxH > 28 ? [0.35, 2.5] : [0.25, 1.7], 0);
  } else {
    pdf.setFillColor(...INK);
    pdf.setLineDashPattern([], 0);
  }
  const draw = (contour: Pt[]) => {
    const start = contour[0];
    if (!start) return;
    pdf.moveTo(start[0], start[1]);
    for (let index = 1; index < contour.length; index += 1) {
      const point = contour[index];
      if (point) pdf.lineTo(point[0], point[1]);
    }
    pdf.close();
  };
  if (mode === "ink") {
    for (const contour of contours) draw(contour);
    pdf.fillEvenOdd();
  } else {
    for (const contour of contours) {
      draw(contour);
      pdf.stroke();
    }
  }
  pdf.setLineDashPattern([], 0);
}

function insideContours(p: Pt, contours: Pt[][]): boolean {
  let hits = 0;
  for (const contour of contours) if (pointInPoly(p, contour)) hits += 1;
  return hits % 2 === 1;
}

// Segments du contour dont les deux côtés sont dans l'encre : des pointillés intérieurs.
export function countInteriorEdges(
  char: string,
  box: { x: number; y: number; w: number; h: number },
): number {
  const digit = char.length === 1 && char >= "0" && char <= "9";
  const place = digit ? framePlacement(box) : placement(glyphFor(char), box);
  const { shapes, plain } = outlineShapes(char, place);
  const contours = plain ? shapes.map((shape) => shape.pts) : unitedContours(shapes);
  const margin = 0.15;
  let count = 0;
  for (const contour of contours) {
    for (let index = 0; index < contour.length; index += 1) {
      const a = contour[index];
      const b = contour[(index + 1) % contour.length];
      if (!a || !b) continue;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      if (len < 0.05) continue;
      const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const nx = -dy / len;
      const ny = dx / len;
      const buried = (probe: number) => {
        const left: Pt = [mid[0] + nx * probe, mid[1] + ny * probe];
        const right: Pt = [mid[0] - nx * probe, mid[1] - ny * probe];
        return insideContours(left, contours) && insideContours(right, contours);
      };
      // 0,05 mm écarte un simple coin serré. Un pointillé vraiment intérieur
      // a de l'encre des deux côtés même tout près du segment.
      if (buried(0.05) && buried(margin)) count += 1;
    }
  }
  return count;
}

function framePlacement(box: { x: number; y: number; w: number; h: number }): Placement {
  const scale = Math.min((box.w * 0.9) / FRAME_W, (box.h * 0.9) / FRAME_H);
  const width = FRAME_W * scale;
  const height = FRAME_H * scale;
  const left = box.x + (box.w - width) / 2;
  const top = box.y + (box.h - height) / 2;
  const originX = left - DIGIT_FRAME.minX * scale;
  const originY = top + DIGIT_FRAME.maxY * scale;
  return {
    left,
    top,
    width,
    height,
    tx: (x) => originX + x * scale,
    ty: (y) => originY - y * scale,
  };
}

export function digitGuideLines(box: { x: number; y: number; w: number; h: number }) {
  const place = framePlacement(box);
  return {
    top: place.top,
    mid: place.top + place.height / 2,
    base: place.top + place.height,
  };
}

// Sens des capitales d'imprimerie et des chiffres, dans la boîte du glyphe (y vers le bas).
// Un numéro par trait : descente, puis le trait suivant. Le M, le V et le W comptent chaque jambage.
// Le numéro se pose tout seul, dans l'axe, juste derrière la queue de la flèche.

// Le 8 se trace d'un seul geste : départ en haut à droite, boucle du haut
// dans le sens inverse des aiguilles, traversée en diagonale vers le bas
// à droite, puis boucle du bas dans le sens des aiguilles (le bas vers la gauche).
const GUIDE_ARROWS: Record<string, readonly (Stroke & { num: number })[]> = {
  "8": [
    { x: 0.46, y: 0.49, dx: 0.5, dy: 0.36, num: 2 },
    { x: 0.6, y: 0.9, dx: -0.55, dy: 0, num: 3 },
  ],
};

const STROKES: Record<string, readonly Stroke[]> = {
  A: [
    { x: 0.5, y: 0.04, dx: -0.4, dy: 0.92 },
    { x: 0.52, y: 0.05, dx: 0.4, dy: 0.9 },
    { x: 0.28, y: 0.69, dx: 0.55, dy: 0 },
  ],
  B: [
    { x: 0.22, y: 0.04, dx: 0, dy: 1 },
    { x: 0.26, y: 0.08, dx: 0.7, dy: 0 },
    { x: 0.26, y: 0.5, dx: 0.75, dy: 0.2 },
  ],
  C: [{ x: 0.76, y: 0.18, dx: -0.55, dy: -0.2 }],
  D: [
    { x: 0.2, y: 0.04, dx: 0, dy: 1 },
    { x: 0.24, y: 0.1, dx: 0.75, dy: 0 },
  ],
  E: [
    { x: 0.22, y: 0.06, dx: 0, dy: 1 },
    { x: 0.26, y: 0.1, dx: 0.7, dy: 0 },
    { x: 0.26, y: 0.5, dx: 0.58, dy: 0 },
    { x: 0.26, y: 0.9, dx: 0.7, dy: 0 },
  ],
  F: [
    { x: 0.24, y: 0.06, dx: 0, dy: 1 },
    { x: 0.28, y: 0.1, dx: 0.65, dy: 0 },
    { x: 0.28, y: 0.48, dx: 0.5, dy: 0 },
  ],
  G: [
    { x: 0.76, y: 0.18, dx: -0.55, dy: -0.2 },
    { x: 0.52, y: 0.55, dx: 0.4, dy: 0 },
  ],
  H: [
    { x: 0.12, y: 0.04, dx: 0, dy: 1 },
    { x: 0.8, y: 0.04, dx: 0, dy: 1 },
    { x: 0.22, y: 0.5, dx: 0.6, dy: 0 },
  ],
  I: [{ x: 0.5, y: 0.04, dx: 0, dy: 1 }],
  J: [{ x: 0.72, y: 0.06, dx: 0, dy: 0.85 }],
  K: [
    { x: 0.14, y: 0.04, dx: 0, dy: 1 },
    { x: 0.78, y: 0.08, dx: -0.5, dy: 0.42 },
    { x: 0.42, y: 0.48, dx: 0.45, dy: 0.48 },
  ],
  L: [
    { x: 0.16, y: 0.04, dx: 0, dy: 0.85 },
    { x: 0.32, y: 0.88, dx: 0.55, dy: 0 },
  ],
  M: [
    { x: 0.11, y: 0.06, dx: 0, dy: 0.9 },
    { x: 0.244, y: 0.258, dx: 0.3, dy: 0.58 },
    { x: 0.494, y: 0.73, dx: 0.28, dy: -0.55 },
    { x: 0.89, y: 0.06, dx: 0, dy: 0.9 },
  ],
  N: [
    { x: 0.13, y: 0.06, dx: 0, dy: 0.9 },
    { x: 0.24, y: 0.133, dx: 0.52, dy: 0.78 },
    { x: 0.86, y: 0.92, dx: 0, dy: -0.85 },
  ],
  O: [{ x: 0.7, y: 0.14, dx: -0.45, dy: -0.16 }],
  P: [
    { x: 0.14, y: 0.04, dx: 0, dy: 1 },
    { x: 0.3, y: 0.1, dx: 0.6, dy: 0 },
  ],
  Q: [
    { x: 0.68, y: 0.14, dx: -0.4, dy: -0.16 },
    { x: 0.58, y: 0.62, dx: 0.32, dy: 0.32 },
  ],
  R: [
    { x: 0.14, y: 0.04, dx: 0, dy: 1 },
    { x: 0.28, y: 0.1, dx: 0.6, dy: 0 },
    { x: 0.62, y: 0.58, dx: 0.34, dy: 0.44 },
  ],
  S: [{ x: 0.74, y: 0.16, dx: -0.5, dy: -0.14 }],
  T: [
    { x: 0.12, y: 0.1, dx: 0.76, dy: 0 },
    { x: 0.5, y: 0.12, dx: 0, dy: 0.84 },
  ],
  U: [{ x: 0.18, y: 0.06, dx: 0, dy: 0.7 }],
  V: [
    { x: 0.14, y: 0.08, dx: 0.36, dy: 0.84 },
    { x: 0.48, y: 0.9, dx: 0.38, dy: -0.8 },
  ],
  W: [
    { x: 0.08, y: 0.08, dx: 0.16, dy: 0.82 },
    { x: 0.26, y: 0.9, dx: 0.2, dy: -0.62 },
    { x: 0.487, y: 0.22, dx: 0.16, dy: 0.62 },
    { x: 0.68, y: 0.9, dx: 0.22, dy: -0.8 },
  ],
  X: [
    { x: 0.16, y: 0.08, dx: 0.68, dy: 0.84 },
    { x: 0.84, y: 0.08, dx: -0.68, dy: 0.84 },
  ],
  Y: [
    { x: 0.16, y: 0.08, dx: 0.34, dy: 0.4 },
    { x: 0.84, y: 0.08, dx: -0.34, dy: 0.4 },
    { x: 0.5, y: 0.48, dx: 0, dy: 0.48 },
  ],
  Z: [
    { x: 0.14, y: 0.1, dx: 0.72, dy: 0 },
    { x: 0.82, y: 0.16, dx: -0.64, dy: 0.7 },
    { x: 0.16, y: 0.9, dx: 0.68, dy: 0 },
  ],
  "0": [{ x: 0.68, y: 0.12, dx: -0.4, dy: -0.12 }],
  "1": [
    { x: 0.24, y: 0.32, dx: 0.34, dy: -0.22 },
    { x: 0.58, y: INSET_Y, dx: 0, dy: 0.8 },
  ],
  "2": [{ x: 0.3, y: 0.15, dx: 0.487, dy: -0.158 }],
  "3": [{ x: 0.254, y: 0.14, dx: 0.485, dy: -0.08 }],
  "4": [
    { x: 0.5, y: 0.15, dx: -0.32, dy: 0.45 },
    { x: 0.74, y: INSET_Y, dx: 0, dy: 0.78 },
  ],
  "5": [
    { x: 0.795, y: 0.114, dx: -0.502, dy: 0 },
    { x: 0.294, y: 0.133, dx: 0, dy: 0.355 },
    { x: 0.313, y: 0.468, dx: 0.482, dy: 0 },
  ],
  "6": [{ x: 0.75, y: 0.09, dx: -0.395, dy: 0.12 }],
  "7": [
    { x: 0.162, y: 0.113, dx: 0.693, dy: 0 },
    { x: 0.776, y: 0.153, dx: -0.495, dy: 0.786 },
    { x: 0.3, y: 0.5, dx: 0.48, dy: 0 },
  ],
  "8": [{ x: 0.64, y: 0.08, dx: -0.55, dy: 0 }],
  // Départ en haut à droite de la boucle, dans le sens inverse des aiguilles.
  "9": [{ x: 0.66, y: 0.08, dx: -0.4, dy: -0.04 }],
};

export function tracingStrokeCount(char: string): number {
  if (char === "10") return tracingStrokeCount("1") + tracingStrokeCount("0");
  return STROKES[char]?.length ?? 0;
}

export function drawSchoolGlyph(
  pdf: jsPDF,
  text: PdfText,
  char: string,
  box: { x: number; y: number; w: number; h: number },
  mode: "trace" | "ink",
  cues: "arrows" | "dot" | "none",
) {
  if (char === "10") {
    const width = (box.w - TEN_GAP) / 2;
    drawSchoolGlyph(pdf, text, "1", { ...box, w: width }, mode, cues);
    drawSchoolGlyph(pdf, text, "0", { ...box, x: box.x + width + TEN_GAP, w: width }, mode, cues);
    return;
  }
  const digit = char.length === 1 && char >= "0" && char <= "9";
  const replaced = REPLACED_SEGMENTS[char];
  const added = replaced ? [] : (ADDED_SEGMENTS[char] ?? []);
  const place = digit ? framePlacement(box) : placement(glyphFor(char), box);
  if (!replaced && added.length === 0) {
    if (mode === "trace") {
      pdf.setDrawColor(...TRACE);
      pdf.setLineWidth(box.h > 28 ? 0.85 : 0.5);
      pdf.setLineCap("round");
      pdf.setLineJoin("round");
      pdf.setLineDashPattern(box.h > 28 ? [0.35, 2.5] : [0.25, 1.7], 0);
    } else {
      pdf.setFillColor(...INK);
      pdf.setLineDashPattern([], 0);
    }
    tracePath(pdf, glyphFor(char), place, mode);
    pdf.setLineDashPattern([], 0);
  } else {
    const { shapes } = outlineShapes(char, place);
    paintContours(pdf, unitedContours(shapes), mode, box.h);
  }
  if (cues === "none") return;
  const strokes = STROKES[char] ?? [];
  const first = strokes[0];
  const showArrows = cues === "arrows" && box.h >= 26 && strokes.length > 0;
  if (first && !showArrows && (cues === "dot" || cues === "arrows")) {
    const x = place.left + first.x * place.width;
    const y = place.top + first.y * place.height;
    pdf.setFillColor(...GREEN);
    pdf.circle(x, y, 0.8, "F");
  }
  if (!showArrows) return;
  const resolved = resolveCues(strokeStarts(char, box), box);
  for (const cue of resolved.cues) drawCue(pdf, text, cue, resolved.metrics);
  for (const stroke of GUIDE_ARROWS[char] ?? []) {
    drawCue(pdf, text, cueFromStroke(stroke, place, stroke.num), resolved.metrics);
  }
}

export type PracticeLayout = {
  bands: number;
  copies: number;
  modelShare: number;
};

export function paintPracticeRow(
  pdf: jsPDF,
  text: PdfText,
  chars: string[],
  x: number,
  y: number,
  width: number,
  height: number,
  variant: "eleve" | "corrige",
  layout?: PracticeLayout,
) {
  const tall = height > 150;
  const bigH = layout ? height * layout.modelShare : tall ? height * 0.42 : height * 0.55;
  const practiceH = height - bigH;
  const bands = layout?.bands ?? (tall ? 2 : 1);
  const bandH = practiceH / bands;
  const numeric = chars.every((char) => char === "10" || (char >= "0" && char <= "9"));
  const slots = numeric
    ? chars.reduce((sum, char) => sum + (char === "10" ? 2 : 1), 0)
    : chars.length;
  const slotW = width / slots;
  const mode = variant === "corrige" ? "ink" : "trace";
  let used = 0;
  chars.forEach((char) => {
    const span = numeric && char === "10" ? 2 : 1;
    const colW = slotW * span;
    const cx = x + used * slotW;
    used += span;
    const pad = Math.min(7, slotW * 0.1);
    const singleW = slotW - pad * 2;
    const glyphW = span === 2 ? singleW * 2 + TEN_GAP : singleW;
    const glyphX = cx + (colW - glyphW) / 2;
    const glyphY = y + 1;
    const glyphH = bigH - 2;
    pdf.setDrawColor(214, 218, 228);
    pdf.setLineWidth(0.25);
    pdf.setLineDashPattern([], 0);
    if (numeric) {
      const guide = digitGuideLines({ x: glyphX, y: glyphY, w: singleW, h: glyphH });
      for (const gy of [guide.top, guide.mid, guide.base]) {
        pdf.line(cx + pad, gy, cx + colW - pad, gy);
      }
    } else {
      const guideTop = y + bigH * 0.12;
      const guideBase = y + bigH * 0.9;
      for (const gy of [guideTop, (guideTop + guideBase) / 2, guideBase]) {
        pdf.line(cx + pad, gy, cx + colW - pad, gy);
      }
    }
    drawSchoolGlyph(
      pdf,
      text,
      char,
      { x: glyphX, y: glyphY, w: glyphW, h: glyphH },
      mode,
      "arrows",
    );
    for (let band = 0; band < bands; band += 1) {
      const by = y + bigH + band * bandH;
      const copies = layout?.copies ?? ((numeric ? slotW : colW) > 55 ? 4 : 3);
      const smallCap = layout && layout.copies <= 2 ? 36 : 24;
      const smallH = Math.min(bandH * (layout ? 0.62 : 0.58), smallCap);
      const sw = (colW - 3) / copies;
      for (let copy = 0; copy < copies; copy += 1) {
        drawSchoolGlyph(
          pdf,
          text,
          char,
          { x: cx + 1.5 + copy * sw, y: by + 0.5, w: sw - 1, h: smallH },
          mode,
          "dot",
        );
      }
      const baseline = by + smallH + Math.max(8, (bandH - smallH) * 0.72);
      drawWriteLines(pdf, cx + 2, baseline, colW - 5);
      if (variant === "corrige") {
        const sampleW = char === "10" ? 32 + TEN_GAP : 16;
        drawSchoolGlyph(
          pdf,
          text,
          char,
          { x: cx + (colW - sampleW) / 2, y: baseline - 13.5, w: sampleW, h: 14 },
          "ink",
          "none",
        );
      }
    }
  });
}

export function drawWriteLines(pdf: jsPDF, x: number, baseline: number, width: number) {
  pdf.setDrawColor(206, 210, 222);
  pdf.setLineWidth(0.3);
  pdf.setLineDashPattern([], 0);
  const mid = baseline - 7;
  const top = baseline - 14;
  pdf.line(x, top, x + width, top);
  pdf.setDrawColor(...MUTED);
  pdf.setLineWidth(0.35);
  pdf.line(x, baseline, x + width, baseline);
  pdf.setDrawColor(206, 210, 222);
  pdf.setLineWidth(0.25);
  pdf.line(x, mid, x + width, mid);
}
