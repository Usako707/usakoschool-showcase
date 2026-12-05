import { FicheError } from "@/lib/fiches/access";

export const TEACHER_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const TEACHER_IMAGE_MAX_EDGE = 4096;
export const TEACHER_IMAGE_QUOTA = 200;
export const REMOVED_IMAGE_LABEL = "Image retirée";

const TEACHER_IMAGE_ID = /^perso-[0-9a-f]{32}$/;
const EXTENSIONS = ["png", "jpg", "webp"] as const;

export type TeacherImageExtension = (typeof EXTENSIONS)[number];

export type TeacherImageMime = "image/png" | "image/jpeg" | "image/webp";

export type InspectedTeacherImage = {
  extension: TeacherImageExtension;
  mimeType: TeacherImageMime;
  width: number;
  height: number;
};

export type TeacherImageStatus = "owned" | "foreign" | "missing";

export type TeacherImageAccess = {
  status(id: string): TeacherImageStatus;
};

export type TeacherImageAccessLoader = (ids: readonly string[]) => Promise<TeacherImageAccess>;

export const REJECT_TEACHER_IMAGES: TeacherImageAccess = {
  status() {
    return "foreign";
  },
};

export function isTeacherImageId(id: string): boolean {
  return TEACHER_IMAGE_ID.test(id);
}

export function teacherImageUrl(id: string): string {
  return `/api/teacher/images/${id}`;
}

export function isTeacherImageUrl(url: string): boolean {
  const prefix = "/api/teacher/images/";
  if (!url.startsWith(prefix)) {
    return false;
  }
  return isTeacherImageId(url.slice(prefix.length));
}

export function teacherImageFileName(id: string, extension: string): string {
  if (!isTeacherImageId(id) || !isTeacherImageExtension(extension)) {
    throw new FicheError("Cette image est introuvable.");
  }
  return `${id}.${extension}`;
}

export function isTeacherImageExtension(extension: string): extension is TeacherImageExtension {
  return (EXTENSIONS as readonly string[]).includes(extension);
}

export function isTeacherImageMime(mime: string): mime is TeacherImageMime {
  return mime === "image/png" || mime === "image/jpeg" || mime === "image/webp";
}

export function accessFromRows(
  userId: bigint,
  rows: readonly { id: string; ownerUserId: bigint }[],
): TeacherImageAccess {
  const owners = new Map(rows.map((row) => [row.id, row.ownerUserId]));
  return {
    status(id: string) {
      const owner = owners.get(id);
      if (owner === undefined) {
        return "missing";
      }
      return owner === userId ? "owned" : "foreign";
    },
  };
}

export function collectTeacherImageIds(value: unknown): string[] {
  const found = new Set<string>();
  walk(value, found);
  return [...found];
}

export function inspectTeacherImage(bytes: Uint8Array): InspectedTeacherImage {
  if (bytes.byteLength > TEACHER_IMAGE_MAX_BYTES) {
    throw new FicheError("L'image dépasse 2 Mo.");
  }
  const detected = detectImage(bytes);
  if (!detected) {
    throw new FicheError("Choisis une image PNG, JPEG ou WebP.");
  }
  if (detected.width <= 0 || detected.height <= 0) {
    throw new FicheError("Cette image est illisible.");
  }
  if (detected.width > TEACHER_IMAGE_MAX_EDGE || detected.height > TEACHER_IMAGE_MAX_EDGE) {
    throw new FicheError("L'image dépasse 4096 pixels de côté.");
  }
  return detected;
}

function walk(value: unknown, found: Set<string>) {
  if (typeof value === "string") {
    if (isTeacherImageId(value)) {
      found.add(value);
    }
    return;
  }
  if (!value || typeof value !== "object") {
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      walk(item, found);
    }
    return;
  }
  for (const nested of Object.values(value as Record<string, unknown>)) {
    walk(nested, found);
  }
}

function detectImage(bytes: Uint8Array): InspectedTeacherImage | null {
  const png = readPng(bytes);
  if (png) {
    return { ...png, extension: "png", mimeType: "image/png" };
  }
  const jpeg = readJpeg(bytes);
  if (jpeg) {
    return { ...jpeg, extension: "jpg", mimeType: "image/jpeg" };
  }
  const webp = readWebp(bytes);
  if (webp) {
    return { ...webp, extension: "webp", mimeType: "image/webp" };
  }
  return null;
}

function readPng(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) {
    return null;
  }
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let index = 0; index < signature.length; index += 1) {
    if (bytes[index] !== signature[index]) {
      return null;
    }
  }
  if (ascii(bytes, 12, 4) !== "IHDR") {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

function readJpeg(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }
  let offset = 2;
  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      return null;
    }
    while (bytes[offset] === 0xff) {
      offset += 1;
      if (offset >= bytes.length) {
        return null;
      }
    }
    const marker = bytes[offset];
    offset += 1;
    if (marker === 0xd9 || marker === 0xda) {
      return null;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (offset + 1 >= bytes.length) {
      return null;
    }
    const length = (bytes[offset] << 8) + bytes[offset + 1];
    if (length < 2 || offset + length > bytes.length) {
      return null;
    }
    const isStartOfFrame =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isStartOfFrame) {
      if (length < 7) {
        return null;
      }
      return {
        height: (bytes[offset + 3] << 8) + bytes[offset + 4],
        width: (bytes[offset + 5] << 8) + bytes[offset + 6],
      };
    }
    offset += length;
  }
  return null;
}

function readWebp(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 16 || ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WEBP") {
    return null;
  }
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const tag = ascii(bytes, offset, 4);
    const size = readU32LE(bytes, offset + 4);
    const data = offset + 8;
    if (size < 0 || data + size > bytes.length) {
      return null;
    }
    if (tag === "VP8X" && size >= 10) {
      return {
        width: 1 + readU24LE(bytes, data + 4),
        height: 1 + readU24LE(bytes, data + 7),
      };
    }
    if (tag === "VP8 " && size >= 10) {
      if (bytes[data + 3] !== 0x9d || bytes[data + 4] !== 0x01 || bytes[data + 5] !== 0x2a) {
        return null;
      }
      return {
        width: readU16LE(bytes, data + 6) & 0x3fff,
        height: readU16LE(bytes, data + 8) & 0x3fff,
      };
    }
    if (tag === "VP8L" && size >= 5) {
      if (bytes[data] !== 0x2f) {
        return null;
      }
      const b0 = bytes[data + 1] ?? 0;
      const b1 = bytes[data + 2] ?? 0;
      const b2 = bytes[data + 3] ?? 0;
      const b3 = bytes[data + 4] ?? 0;
      return {
        width: 1 + (b0 | ((b1 & 0x3f) << 8)),
        height: 1 + (((b1 & 0xc0) >> 6) | (b2 << 2) | ((b3 & 0x0f) << 10)),
      };
    }
    offset = data + size + (size % 2);
  }
  return null;
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  let value = "";
  for (let index = 0; index < length; index += 1) {
    value += String.fromCharCode(bytes[offset + index] ?? 0);
  }
  return value;
}

function readU16LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8);
}

function readU24LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8) | ((bytes[offset + 2] ?? 0) << 16);
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] ?? 0) |
    ((bytes[offset + 1] ?? 0) << 8) |
    ((bytes[offset + 2] ?? 0) << 16) |
    ((bytes[offset + 3] ?? 0) << 24)
  );
}
