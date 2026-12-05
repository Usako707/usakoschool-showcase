import { getMathLevel } from "@/lib/gommettes/levels";
import { dotPositions } from "@/lib/gommettes/dots";
import type { Box, ImageSize } from "@/lib/fiches/image-fit";
import type { LevelId, MathMode } from "@/lib/gommettes/types";

export function dotDiameter(count: number, clusterW: number, clusterH: number): number {
  return 2 * Math.max(1.1, Math.min(clusterW, clusterH) / (count <= 6 ? 8 : 11));
}

/** Nombre de gommettes à caser : le maximum du niveau, pour une taille unique sur la fiche. */
export function levelStickerFitCount(levelId: LevelId, mode: MathMode): number {
  const level = getMathLevel(levelId);
  if (mode === "compter" || mode === "coller") return level.countMax;
  if (mode === "decoupage" && (levelId === "PS" || levelId === "MS")) return level.countMax;
  return Math.max(level.addMax, 1);
}

function gapFor(clusterW: number, clusterH: number): number {
  return Math.min(clusterW, clusterH) * 0.01;
}

function placeable(
  rects: readonly Box[],
  clusterW: number,
  clusterH: number,
  gap: number,
): boolean {
  for (const rect of rects) {
    if (rect.w <= 0 || rect.h <= 0) return false;
    if (rect.x < -0.05 || rect.y < -0.05) return false;
    if (rect.x + rect.w > clusterW + 0.05 || rect.y + rect.h > clusterH + 0.05) return false;
  }
  for (let i = 0; i < rects.length; i += 1) {
    for (let j = i + 1; j < rects.length; j += 1) {
      const a = rects[i];
      const b = rects[j];
      const separated =
        a.x + a.w + gap <= b.x ||
        b.x + b.w + gap <= a.x ||
        a.y + a.h + gap <= b.y ||
        b.y + b.h + gap <= a.y;
      if (!separated) return false;
    }
  }
  return true;
}

function largestStamp(
  count: number,
  clusterW: number,
  clusterH: number,
  image: ImageSize,
): { w: number; h: number } {
  const points = dotPositions(count);
  if (points.length === 0 || image.width <= 0 || image.height <= 0) {
    return { w: 0, h: 0 };
  }
  const centers = points.map((point) => ({
    x: point.x * clusterW,
    y: point.y * clusterH,
  }));
  const aspect = image.width / image.height;
  const gap = gapFor(clusterW, clusterH);
  let low = 0;
  let high = Math.max(clusterW, clusterH);
  let bestH = 0;
  for (let step = 0; step < 26; step += 1) {
    const mid = (low + high) / 2;
    const width = mid * aspect;
    const height = mid;
    const rects = centers.map((center) => ({
      x: center.x - width / 2,
      y: center.y - height / 2,
      w: width,
      h: height,
    }));
    if (placeable(rects, clusterW, clusterH, gap)) {
      bestH = height;
      low = mid;
    } else {
      high = mid;
    }
  }
  return { w: bestH * aspect, h: bestH };
}

/**
 * Une seule taille pour 1, 2, 3... : la plus grande qui tient encore
 * pour chaque effectif jusqu'au maximum du niveau, sans chevauchement.
 */
export function sharedStampSize(
  fitCount: number,
  clusterW: number,
  clusterH: number,
  image: ImageSize,
): { w: number; h: number } {
  if (clusterW <= 0 || clusterH <= 0 || image.width <= 0 || image.height <= 0) {
    return { w: 0, h: 0 };
  }
  const capacity = Math.max(1, Math.floor(fitCount));
  let best = { w: Number.POSITIVE_INFINITY, h: Number.POSITIVE_INFINITY };
  for (let count = 1; count <= capacity; count += 1) {
    const size = largestStamp(count, clusterW, clusterH, image);
    if (size.h < best.h) best = size;
  }
  if (!Number.isFinite(best.h) || best.h <= 0) return { w: 0, h: 0 };
  return best;
}

/**
 * Range `count` images pour remplir la case.
 * Le dé laisse de grands vides : ici chaque image prend la plus grande place possible.
 */
export function packedStampRects(
  count: number,
  clusterW: number,
  clusterH: number,
  image: ImageSize,
): Box[] {
  if (count <= 0 || clusterW <= 0 || clusterH <= 0 || image.width <= 0 || image.height <= 0) {
    return [];
  }
  const aspect = image.width / image.height;
  const pad = Math.min(clusterW, clusterH) * 0.035;
  const innerW = clusterW - pad * 2;
  const innerH = clusterH - pad * 2;
  if (innerW <= 0 || innerH <= 0) return [];
  const gap = Math.min(innerW, innerH) * 0.045;

  let best: Box[] = [];
  let bestArea = 0;
  for (let cols = 1; cols <= count; cols += 1) {
    const rows = Math.ceil(count / cols);
    const cellW = (innerW - gap * (cols - 1)) / cols;
    const cellH = (innerH - gap * (rows - 1)) / rows;
    if (cellW <= 0.4 || cellH <= 0.4) continue;
    const stamp =
      cellW / cellH > aspect ? { w: cellH * aspect, h: cellH } : { w: cellW, h: cellW / aspect };
    const area = stamp.w * stamp.h;
    if (area <= bestArea) continue;
    const gridH = rows * stamp.h + (rows - 1) * gap;
    const startY = (innerH - gridH) / 2;
    const rects: Box[] = [];
    let remaining = count;
    for (let row = 0; row < rows; row += 1) {
      const inRow = Math.min(cols, remaining);
      remaining -= inRow;
      const rowW = inRow * stamp.w + (inRow - 1) * gap;
      const startX = (innerW - rowW) / 2;
      for (let col = 0; col < inRow; col += 1) {
        rects.push({
          x: pad + startX + col * (stamp.w + gap),
          y: pad + startY + row * (stamp.h + gap),
          w: stamp.w,
          h: stamp.h,
        });
      }
    }
    if (rects.length !== count) continue;
    best = rects;
    bestArea = area;
  }
  return best;
}

export function stickerRects(
  count: number,
  clusterW: number,
  clusterH: number,
  image: ImageSize,
  fitCount = count,
): Box[] {
  const points = dotPositions(count);
  if (
    points.length === 0 ||
    clusterW <= 0 ||
    clusterH <= 0 ||
    image.width <= 0 ||
    image.height <= 0
  ) {
    return [];
  }
  const size = sharedStampSize(Math.max(count, fitCount), clusterW, clusterH, image);
  if (size.w <= 0 || size.h <= 0) return [];
  return points.map((point) => ({
    x: point.x * clusterW - size.w / 2,
    y: point.y * clusterH - size.h / 2,
    w: size.w,
    h: size.h,
  }));
}

/** Images d'un tableau : même ratio, un peu plus grandes que les points, sans se toucher. */
export function gridStickerRects(
  rows: number,
  cols: number,
  clusterW: number,
  clusterH: number,
  image: ImageSize,
): Box[] {
  if (
    rows <= 0 ||
    cols <= 0 ||
    clusterW <= 0 ||
    clusterH <= 0 ||
    image.width <= 0 ||
    image.height <= 0
  ) {
    return [];
  }
  const cellW = clusterW / (cols + 1);
  const cellH = clusterH / (rows + 1);
  const dot = Math.max(0.9, Math.min(cellW, cellH) * 0.38) * 2;
  const aspect = image.width / image.height;
  const shortSide = dot * 1.15;
  let targetW = aspect >= 1 ? shortSide * aspect : shortSide;
  let targetH = aspect >= 1 ? shortSide : shortSide / aspect;
  const scale = Math.min(1, (cellW * 0.9) / targetW, (cellH * 0.9) / targetH);
  targetW *= scale;
  targetH *= scale;
  const rects: Box[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const cx = ((col + 1) * clusterW) / (cols + 1);
      const cy = ((row + 1) * clusterH) / (rows + 1);
      rects.push({
        x: cx - targetW / 2,
        y: cy - targetH / 2,
        w: targetW,
        h: targetH,
      });
    }
  }
  return rects;
}
