import { stat } from "node:fs/promises";
import { deflateSync } from "node:zlib";

import sharp, { type Sharp } from "sharp";

export const PRINT_IMAGE_MAX_EDGE = 800;
export const PRINT_JPEG_QUALITY = 85;
export const LEXICON_IMAGE_MAX_EDGE = 1600;

type RasterMime = "image/jpeg" | "image/png";

export type PreparedPrintImage = {
  file: Buffer;
  mimeType: RasterMime;
  width: number;
  height: number;
  pdfFilter: "DCTDecode" | "FlateDecode";
  pdfData: Buffer;
  smask?: Buffer;
};

export type LimitedLexiconImage = {
  buffer: Buffer;
  extension: ".jpg" | ".png" | ".webp";
  mimeType: "image/jpeg" | "image/png" | "image/webp";
};

const cache = new Map<string, Promise<PreparedPrintImage>>();

function hasTransparentPixel(data: Buffer, channels: number) {
  if (channels < 4) return false;
  for (let index = 3; index < data.length; index += channels) {
    if (data[index] < 255) return true;
  }
  return false;
}

function stripAlpha(data: Buffer, width: number, height: number) {
  const rgb = Buffer.alloc(width * height * 3);
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const source = pixel * 4;
    const target = pixel * 3;
    rgb[target] = data[source];
    rgb[target + 1] = data[source + 1];
    rgb[target + 2] = data[source + 2];
  }
  return rgb;
}

function splitRgba(data: Buffer, width: number, height: number) {
  const rgb = Buffer.alloc(width * height * 3);
  const alpha = Buffer.alloc(width * height);
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const source = pixel * 4;
    const target = pixel * 3;
    rgb[target] = data[source];
    rgb[target + 1] = data[source + 1];
    rgb[target + 2] = data[source + 2];
    alpha[pixel] = data[source + 3];
  }
  return { rgb, alpha };
}

async function jpegFromRgb(rgb: Buffer, width: number, height: number, quality: number) {
  return sharp(rgb, { raw: { width, height, channels: 3 } })
    .jpeg({ quality, mozjpeg: true })
    .toBuffer();
}

async function renderDerivative(
  source: Sharp,
  hasAlpha: boolean,
  maxEdge: number,
  quality: number,
): Promise<PreparedPrintImage> {
  const resized = source.resize({
    width: maxEdge,
    height: maxEdge,
    fit: "inside",
    withoutEnlargement: true,
  });

  if (!hasAlpha) {
    const { data, info } = await resized
      .jpeg({ quality, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    return {
      file: data,
      mimeType: "image/jpeg",
      width: info.width,
      height: info.height,
      pdfFilter: "DCTDecode",
      pdfData: data,
    };
  }

  const raw = await resized.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const width = raw.info.width;
  const height = raw.info.height;

  if (!hasTransparentPixel(raw.data, raw.info.channels)) {
    const jpeg = await jpegFromRgb(stripAlpha(raw.data, width, height), width, height, quality);
    return {
      file: jpeg,
      mimeType: "image/jpeg",
      width,
      height,
      pdfFilter: "DCTDecode",
      pdfData: jpeg,
    };
  }

  const png = await sharp(raw.data, { raw: { width, height, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toBuffer();
  const { rgb, alpha } = splitRgba(raw.data, width, height);
  return {
    file: png,
    mimeType: "image/png",
    width,
    height,
    pdfFilter: "FlateDecode",
    pdfData: deflateSync(rgb, { level: 9 }),
    smask: deflateSync(alpha, { level: 9 }),
  };
}

/**
 * Version impression : grand cote <= 800 px.
 * JPEG si l'image est opaque, PNG (et masque PDF) si la transparence sert.
 */
export async function preparePrintImage(
  filePath: string,
  options?: { maxEdge?: number; quality?: number },
): Promise<PreparedPrintImage> {
  const maxEdge = options?.maxEdge ?? PRINT_IMAGE_MAX_EDGE;
  const quality = options?.quality ?? PRINT_JPEG_QUALITY;
  const fileStat = await stat(filePath);
  const key = `${filePath}|${fileStat.mtimeMs}|${fileStat.size}|${maxEdge}|${quality}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const pending = (async () => {
    const meta = await sharp(filePath, { failOn: "none", animated: false }).metadata();
    const source = sharp(filePath, { failOn: "none", animated: false }).rotate();
    return renderDerivative(source, Boolean(meta.hasAlpha), maxEdge, quality);
  })();

  cache.set(key, pending);
  try {
    return await pending;
  } catch (error) {
    cache.delete(key);
    throw error;
  }
}

/**
 * Reduit une image envoyee pour un mot, avant de l'enregistrer.
 * Retourne null si le fichier est deja assez petit : on garde alors l'original.
 */
export async function limitLexiconImage(input: Buffer): Promise<LimitedLexiconImage | null> {
  const meta = await sharp(input, { failOn: "none", animated: false }).metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (width <= 0 || height <= 0 || meta.format === "gif") return null;
  if (width <= LEXICON_IMAGE_MAX_EDGE && height <= LEXICON_IMAGE_MAX_EDGE) return null;

  if (meta.format === "webp" && !meta.hasAlpha) {
    const webp = await sharp(input, { failOn: "none", animated: false })
      .rotate()
      .resize({
        width: LEXICON_IMAGE_MAX_EDGE,
        height: LEXICON_IMAGE_MAX_EDGE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: PRINT_JPEG_QUALITY })
      .toBuffer();
    return { buffer: webp, extension: ".webp", mimeType: "image/webp" };
  }

  const source = sharp(input, { failOn: "none", animated: false }).rotate();
  const prepared = await renderDerivative(
    source,
    Boolean(meta.hasAlpha),
    LEXICON_IMAGE_MAX_EDGE,
    PRINT_JPEG_QUALITY,
  );

  if (prepared.mimeType === "image/png") {
    return { buffer: prepared.file, extension: ".png", mimeType: "image/png" };
  }

  return { buffer: prepared.file, extension: ".jpg", mimeType: "image/jpeg" };
}
