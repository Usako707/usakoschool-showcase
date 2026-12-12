import { create, type FontkitFont } from "fontkit";
import { deflate } from "pako";

import { CURSIVE_EM_PX } from "@/lib/vocabulaire/word-size";

const INK = [28, 40, 87] as const;
const PAD = 12;
const SAMPLE = 2;

type Point = { x: number; y: number };

type Edge = {
  y0: number;
  y1: number;
  x0: number;
  x1: number;
  dir: number;
};

export type CursiveRasterOptions = {
  /**
   * Toutes les images ont la même hauteur et la même ligne de base. Pour des lettres
   * seules (a, p, l, É), sinon chaque image serait rognée à sa propre taille et
   * les lettres ne seraient plus alignées sur la ligne.
   */
  sharedBaseline?: boolean;
};

export function rasterizeCursiveWords(
  words: readonly string[],
  fontBytes: Uint8Array,
  options: CursiveRasterOptions = {},
): Record<string, string> {
  const font = create(fontBytes);
  // Même corps pour tout le lot. Sinon un mot sans hampe (veau) est agrandi
  // jusqu'à la hauteur d'un mot qui a des hampes (poule).
  const scale = cursiveFontScale(font);
  const images: Record<string, string> = {};
  const unique = [...new Set(words.map((word) => word.trim()).filter(Boolean))];
  const range = options.sharedBaseline ? verticalRange(font, unique) : null;
  for (const clean of unique) {
    const png = rasterizeWord(font, clean, scale, range);
    if (png) images[clean] = png;
  }
  return images;
}

function cursiveFontScale(font: FontkitFont): number {
  const metrics = font as FontkitFont & {
    ascent?: number;
    descent?: number;
    unitsPerEm?: number;
  };
  const span = (metrics.ascent ?? 0) - (metrics.descent ?? 0);
  const em = span > 0 ? span : (metrics.unitsPerEm ?? 1000);
  return CURSIVE_EM_PX / em;
}

type VerticalRange = { minY: number; maxY: number };

function verticalRange(font: FontkitFont, words: readonly string[]): VerticalRange | null {
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const word of words) {
    const run = font.layout(word);
    run.glyphs.forEach((glyph, index) => {
      const shiftY = run.positions[index]?.yOffset ?? 0;
      for (const command of glyph.path.commands) {
        for (let cursor = 1; cursor < command.args.length; cursor += 2) {
          const y = shiftY + command.args[cursor];
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
        }
      }
    });
  }
  return Number.isFinite(minY) && maxY > minY ? { minY, maxY } : null;
}

function rasterizeWord(
  font: FontkitFont,
  word: string,
  scale: number,
  range: VerticalRange | null = null,
): string | null {
  const run = font.layout(word);
  if (run.glyphs.length === 0) return null;

  let pen = 0;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  const placed: Array<{ commands: Array<{ command: string; args: number[] }>; origin: number }> =
    [];

  run.glyphs.forEach((glyph, index) => {
    const position = run.positions[index];
    const origin = pen + (position?.xOffset ?? 0);
    const shiftY = position?.yOffset ?? 0;
    placed.push({ commands: glyph.path.commands, origin });
    for (const command of glyph.path.commands) {
      for (let cursor = 0; cursor + 1 < command.args.length; cursor += 2) {
        const x = origin + command.args[cursor];
        const y = shiftY + command.args[cursor + 1];
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
    pen += position?.xAdvance ?? 0;
  });

  if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY || !(scale > 0)) return null;
  if (range) {
    minY = Math.min(minY, range.minY);
    maxY = Math.max(maxY, range.maxY);
  }

  const width = Math.max(1, Math.ceil((maxX - minX) * scale) + PAD * 2);
  const height = Math.max(1, Math.ceil((maxY - minY) * scale) + PAD * 2);
  const contours: Point[][] = [];

  for (const glyph of placed) {
    const map = (x: number, y: number): Point => ({
      x: (PAD + (glyph.origin + x - minX) * scale) * SAMPLE,
      y: (PAD + (maxY - y) * scale) * SAMPLE,
    });
    contours.push(...contoursFrom(glyph.commands, map));
  }

  const pixels = fillContours(contours, width * SAMPLE, height * SAMPLE);
  const rgba = downsample(pixels, width, height);
  return `data:image/png;base64,${bytesToBase64(encodePng(width, height, rgba))}`;
}

function contoursFrom(
  commands: Array<{ command: string; args: number[] }>,
  map: (x: number, y: number) => Point,
): Point[][] {
  const contours: Point[][] = [];
  let current: Point[] = [];
  const close = () => {
    if (current.length > 2) contours.push(current);
    current = [];
  };
  for (const command of commands) {
    const args = command.args;
    if (command.command === "moveTo") {
      close();
      current.push(map(args[0] ?? 0, args[1] ?? 0));
    } else if (command.command === "lineTo") {
      current.push(map(args[0] ?? 0, args[1] ?? 0));
    } else if (command.command === "quadraticCurveTo") {
      const previous = current[current.length - 1];
      if (!previous) continue;
      appendQuadratic(
        previous,
        map(args[0] ?? 0, args[1] ?? 0),
        map(args[2] ?? 0, args[3] ?? 0),
        current,
      );
    } else if (command.command === "bezierCurveTo" || command.command === "curveTo") {
      const previous = current[current.length - 1];
      if (!previous) continue;
      appendCubic(
        previous,
        map(args[0] ?? 0, args[1] ?? 0),
        map(args[2] ?? 0, args[3] ?? 0),
        map(args[4] ?? 0, args[5] ?? 0),
        current,
      );
    } else if (command.command === "closePath") {
      if (current[0]) current.push(current[0]);
      close();
    }
  }
  close();
  return contours;
}

function appendQuadratic(start: Point, control: Point, end: Point, out: Point[]) {
  const flatness = Math.hypot(start.x - 2 * control.x + end.x, start.y - 2 * control.y + end.y);
  const steps = Math.max(2, Math.min(18, Math.ceil(flatness / 4)));
  for (let step = 1; step <= steps; step += 1) {
    const t = step / steps;
    const inverse = 1 - t;
    out.push({
      x: inverse * inverse * start.x + 2 * inverse * t * control.x + t * t * end.x,
      y: inverse * inverse * start.y + 2 * inverse * t * control.y + t * t * end.y,
    });
  }
}

function appendCubic(start: Point, c1: Point, c2: Point, end: Point, out: Point[]) {
  const steps = 16;
  for (let step = 1; step <= steps; step += 1) {
    const t = step / steps;
    const inverse = 1 - t;
    out.push({
      x:
        inverse * inverse * inverse * start.x +
        3 * inverse * inverse * t * c1.x +
        3 * inverse * t * t * c2.x +
        t * t * t * end.x,
      y:
        inverse * inverse * inverse * start.y +
        3 * inverse * inverse * t * c1.y +
        3 * inverse * t * t * c2.y +
        t * t * t * end.y,
    });
  }
}

function fillContours(contours: Point[][], width: number, height: number): Uint8Array {
  const edges: Edge[] = [];
  for (const contour of contours) {
    for (let index = 0; index < contour.length - 1; index += 1) {
      const from = contour[index];
      const to = contour[index + 1];
      if (!from || !to || from.y === to.y) continue;
      const downward = to.y > from.y;
      edges.push({
        y0: Math.min(from.y, to.y),
        y1: Math.max(from.y, to.y),
        x0: downward ? from.x : to.x,
        x1: downward ? to.x : from.x,
        dir: downward ? 1 : -1,
      });
    }
  }

  const alpha = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const scan = y + 0.5;
    const hits: Array<{ x: number; dir: number }> = [];
    for (const edge of edges) {
      if (scan < edge.y0 || scan >= edge.y1) continue;
      const t = (scan - edge.y0) / (edge.y1 - edge.y0);
      hits.push({ x: edge.x0 + t * (edge.x1 - edge.x0), dir: edge.dir });
    }
    hits.sort((left, right) => left.x - right.x);
    let winding = 0;
    let cursor = 0;
    for (const hit of hits) {
      if (winding !== 0) {
        const from = Math.max(0, Math.floor(cursor));
        const to = Math.min(width, Math.ceil(hit.x));
        for (let x = from; x < to; x += 1) alpha[y * width + x] = 255;
      }
      winding += hit.dir;
      cursor = hit.x;
    }
  }
  return alpha;
}

function downsample(alpha: Uint8Array, width: number, height: number): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  const span = SAMPLE * SAMPLE;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let covered = 0;
      for (let sy = 0; sy < SAMPLE; sy += 1) {
        for (let sx = 0; sx < SAMPLE; sx += 1) {
          covered += alpha[(y * SAMPLE + sy) * width * SAMPLE + (x * SAMPLE + sx)] ? 1 : 0;
        }
      }
      const mix = covered / span;
      const index = (y * width + x) * 4;
      rgba[index] = Math.round(INK[0] * mix + 255 * (1 - mix));
      rgba[index + 1] = Math.round(INK[1] * mix + 255 * (1 - mix));
      rgba[index + 2] = Math.round(INK[2] * mix + 255 * (1 - mix));
      rgba[index + 3] = 255;
    }
  }
  return rgba;
}

function encodePng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const offset = y * (stride + 1);
    raw[offset] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), offset + 1);
  }
  const signature = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflate(raw)),
    chunk("IEND", new Uint8Array()),
  ]);
}

const CRC_TABLE = new Uint32Array(256);
for (let index = 0; index < 256; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  CRC_TABLE[index] = value >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out[4] = type.charCodeAt(0);
  out[5] = type.charCodeAt(1);
  out[6] = type.charCodeAt(2);
  out[7] = type.charCodeAt(3);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) {
    crc = CRC_TABLE[(crc ^ bytes[index]) & 255] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const block = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += block) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + block));
  }
  return btoa(binary);
}
