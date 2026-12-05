import type { jsPDF } from "jspdf";

import { INK, strokePolygon } from "@/lib/fiches/pdf-kit";
import { dotPositions } from "@/lib/gommettes/dots";

/** Constellation de dé, de 1 à 5 points. Aucun chiffre n'est écrit. */
export function drawDiceFace(
  pdf: jsPDF,
  count: number,
  x: number,
  y: number,
  size: number,
  marked = false,
) {
  assertPointCount(count);
  pdf.setLineDashPattern([], 0);
  pdf.setFillColor(255, 255, 255);
  pdf.setDrawColor(...INK);
  pdf.setLineJoin("round");
  const radius = Math.min(2, size * 0.18);
  if (marked) {
    pdf.setLineWidth(1.15);
    pdf.roundedRect(x - 1.15, y - 1.15, size + 2.3, size + 2.3, radius + 0.4, radius + 0.4, "S");
  }
  pdf.setLineWidth(0.45);
  pdf.roundedRect(x, y, size, size, radius, radius, "FD");
  const dot = Math.max(0.85, size * 0.09);
  pdf.setFillColor(...INK);
  for (const point of dotPositions(count)) {
    pdf.circle(x + point.x * size, y + point.y * size, dot, "F");
  }
}

/**
 * Main d'enfant, paume face à nous.
 * Un seul contour : paume large, doigts levés, bosses pour les doigts repliés,
 * pouce sur le côté tant qu'il ne compte pas.
 */
export function drawCountingHand(
  pdf: jsPDF,
  count: number,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  assertPointCount(count);
  pdf.setLineDashPattern([], 0);
  pdf.setDrawColor(...INK);
  pdf.setFillColor(255, 255, 255);
  pdf.setLineWidth(0.6);
  pdf.setLineJoin("round");
  pdf.setLineCap("round");

  const raised = count >= 5 ? 4 : count;
  const thumbUp = count >= 5;
  const sx = w / 100;
  const sy = h / 150;
  const at = (px: number, py: number): [number, number] => [x + px * sx, y + py * sy];

  const knuckle = 82;
  const fingers = [
    { cx: 38, hw: 8.2, tip: 46 },
    { cx: 55, hw: 8.4, tip: 36 },
    { cx: 72, hw: 8, tip: 44 },
    { cx: 87, hw: 6.6, tip: 54 },
  ];
  const local: Array<[number, number]> = [];

  local.push([52, 146], [48, 132], [34, 122], [28, 108]);
  if (thumbUp) {
    local.push([16, 96], [8, 70]);
    local.push(...topArc(14, 52, 8, 12));
    local.push([24, 70], [30, knuckle]);
  } else {
    local.push([24, 112], [10, 124], [18, 136], [32, 124], [32, knuckle]);
  }

  for (let index = 0; index < fingers.length; index += 1) {
    const finger = fingers[index];
    if (!finger) continue;
    const left = finger.cx - finger.hw;
    const right = finger.cx + finger.hw;
    local.push([left, knuckle]);
    if (index < raised) {
      const base = finger.tip + 9;
      local.push([left, base]);
      local.push(...topArc(finger.cx, base, finger.hw, 9));
      local.push([right, knuckle]);
    } else {
      local.push(...topArc(finger.cx, knuckle - 1, finger.hw * 0.72, 5));
      local.push([right, knuckle]);
    }
  }

  local.push([96, 96], [98, 118], [84, 130], [76, 146]);

  strokePolygon(
    pdf,
    local.map(([px, py]) => at(px, py)),
    "FD",
  );

  pdf.setLineWidth(0.28);
  for (let index = 0; index < raised; index += 1) {
    const finger = fingers[index];
    if (!finger) continue;
    const [nx, ny] = at(finger.cx, finger.tip + 8);
    pdf.line(nx - finger.hw * sx * 0.35, ny, nx + finger.hw * sx * 0.35, ny);
  }
  const [creaseL, creaseY] = at(38, 96);
  const [creaseR] = at(90, 96);
  pdf.line(creaseL, creaseY, creaseR, creaseY);
}

function topArc(cx: number, baseY: number, rx: number, ry: number): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  const steps = 5;
  for (let step = 0; step <= steps; step += 1) {
    const angle = Math.PI - (Math.PI * step) / steps;
    points.push([cx + rx * Math.cos(angle), baseY - ry * Math.sin(angle)]);
  }
  return points;
}

function assertPointCount(count: number) {
  if (!Number.isInteger(count) || count < 1 || count > 5) {
    throw new Error(`Les points et les doigts vont de 1 à 5, pas ${count}.`);
  }
}
