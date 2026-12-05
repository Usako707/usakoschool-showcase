import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { UPLOADED_PREVIEW_NAME } from "@/lib/packs/ready-pdf-packs";

// Fichiers des packs PDF prêts : PDF payants et aperçus déposés depuis l'admin.
// Tout est rangé hors de public/ (READY_PDF_DIR, défaut storage/ready-pdfs).
// Les aperçus sont servis publiquement par /api/pdf-prets/apercu, jamais les PDF.

export const PDF_FILE_NAME = /^pack-[0-9a-f]{32}\.pdf$/;
export const MAX_PDF_BYTES = 80 * 1024 * 1024;
export const MAX_PREVIEW_BYTES = 5 * 1024 * 1024;

export class ReadyPdfFileError extends Error {}

export function readyPdfDirectory(): string {
  const configured = process.env.READY_PDF_DIR?.trim();
  const directory = configured
    ? path.resolve(configured)
    : path.resolve(process.cwd(), "storage", "ready-pdfs");
  assertOutsidePublic(directory);
  return directory;
}

export function assertOutsidePublic(directory: string) {
  const publicDir = path.resolve(process.cwd(), "public");
  const relative = path.relative(publicDir, path.resolve(directory));
  if (relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative))) {
    throw new ReadyPdfFileError("Le dossier des PDF doit rester hors de public.");
  }
}

export function isStoredFileName(name: string): boolean {
  return PDF_FILE_NAME.test(name) || UPLOADED_PREVIEW_NAME.test(name);
}

// Reconnaît le format par les premiers octets, pas par le nom envoyé.
export function detectPreviewExtension(bytes: Uint8Array): "png" | "jpg" | "webp" | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return "jpg";
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

export function isPdfBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 5 && String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-";
}

function newId() {
  return randomBytes(16).toString("hex");
}

function resolveStored(root: string, name: string) {
  if (!isStoredFileName(name)) throw new ReadyPdfFileError("Fichier introuvable.");
  return path.join(root, name);
}

export type ReadyPdfDisk = {
  savePdf(bytes: Uint8Array): Promise<string>;
  savePreview(bytes: Uint8Array): Promise<string>;
  read(name: string): Promise<Uint8Array | null>;
  remove(name: string): Promise<void>;
};

export function createReadyPdfDisk(directory = readyPdfDirectory()): ReadyPdfDisk {
  const root = path.resolve(directory);
  assertOutsidePublic(root);

  async function write(name: string, bytes: Uint8Array) {
    await mkdir(root, { recursive: true });
    await writeFile(resolveStored(root, name), bytes);
    return name;
  }

  return {
    async savePdf(bytes) {
      if (bytes.length > MAX_PDF_BYTES) throw new ReadyPdfFileError("Le PDF dépasse 80 Mo.");
      if (!isPdfBytes(bytes)) throw new ReadyPdfFileError("Le fichier envoyé n'est pas un PDF.");
      return write(`pack-${newId()}.pdf`, bytes);
    },
    async savePreview(bytes) {
      if (bytes.length > MAX_PREVIEW_BYTES) throw new ReadyPdfFileError("Un aperçu dépasse 5 Mo.");
      const extension = detectPreviewExtension(bytes);
      if (!extension) throw new ReadyPdfFileError("Les aperçus doivent être en PNG, JPG ou WebP.");
      return write(`apercu-${newId()}.${extension}`, bytes);
    },
    async read(name) {
      try {
        return new Uint8Array(await readFile(resolveStored(root, name)));
      } catch {
        return null;
      }
    },
    async remove(name) {
      if (!isStoredFileName(name)) return;
      await rm(resolveStored(root, name), { force: true });
    },
  };
}
