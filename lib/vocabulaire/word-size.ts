import type { Box, ImageSize } from "@/lib/fiches/image-fit";

/**
 * Hauteur, en pixels de l'image, du corps cursif (montée + descente).
 * L'aperçu et le PDF s'en servent pour ne pas agrandir un mot court.
 */
export const CURSIVE_EM_PX = 180;

export const PREVIEW_TEXT_MAX_PX = 18;
export const PREVIEW_CURSIVE_MAX_PX = 30;
export const PREVIEW_FONT_MIN_PX = 12;

export const PDF_TEXT_MAX_PT = 13;
export const PDF_CURSIVE_MAX_PT = 16;
export const PDF_FONT_MIN_PT = 8;

export type WordFit = {
  fontSize: number;
  cursiveScale: number;
};

/**
 * Une seule échelle pour toutes les images de la fiche.
 * Elle tient dans la case, et le corps de la police ne dépasse pas la hauteur.
 */
export function sharedCursiveScale(
  box: { w: number; h: number },
  images: readonly ImageSize[],
  emPx = CURSIVE_EM_PX,
): number {
  const fit = sharedContainScale(box, images);
  if (fit <= 0) return 0;
  if (!(box.h > 0) || !(emPx > 0)) return fit;
  return Math.min(fit, box.h / emPx);
}

export function sharedContainScale(
  box: { w: number; h: number },
  images: readonly ImageSize[],
): number {
  if (!(box.w > 0) || !(box.h > 0)) return 0;
  let scale = Number.POSITIVE_INFINITY;
  for (const image of images) {
    if (!(image.width > 0) || !(image.height > 0)) continue;
    scale = Math.min(scale, box.w / image.width, box.h / image.height);
  }
  if (!Number.isFinite(scale) || scale <= 0) return 0;
  return scale;
}

export function placeAtScale(box: Box, image: ImageSize, scale: number): Box {
  const w = Math.min(box.w, Math.max(0, image.width * scale));
  const h = Math.min(box.h, Math.max(0, image.height * scale));
  return {
    x: box.x + (box.w - w) / 2,
    y: box.y + (box.h - h) / 2,
    w,
    h,
  };
}

/**
 * Taille commune : le mot le plus large la fixe, sans dépasser le plafond.
 * Un mot court ne grandit pas pour remplir la case.
 */
export function sharedFontSize(input: {
  maxSize: number;
  minSize: number;
  boxWidth: number;
  textWidthAtMax: number;
}): number {
  const maxSize = input.maxSize;
  const minSize = Math.min(input.minSize, maxSize);
  if (!(maxSize > 0)) return minSize;
  const { boxWidth, textWidthAtMax } = input;
  if (!(textWidthAtMax > 0) || !(boxWidth > 0) || textWidthAtMax <= boxWidth) {
    return maxSize;
  }
  const fitted = (maxSize * boxWidth) / textWidthAtMax;
  const capped = Math.min(maxSize, Math.max(minSize, fitted));
  return Math.round(capped * 100) / 100;
}
