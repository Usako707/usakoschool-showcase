import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { FicheError } from "@/lib/fiches/access";
import { teacherImageFileName } from "@/lib/teacher-images/format";

const STORED_NAME = /^perso-[0-9a-f]{32}\.(png|jpg|webp)$/;

export type TeacherImageFiles = {
  write(fileName: string, bytes: Uint8Array): Promise<void>;
  read(fileName: string): Promise<Uint8Array | null>;
  remove(fileName: string): Promise<void>;
};

export function teacherImageDirectory(): string {
  const configured = process.env.TEACHER_IMAGE_DIR?.trim();
  const directory = configured
    ? path.resolve(configured)
    : path.resolve(process.cwd(), "storage", "teacher-images");
  assertPrivateTeacherImageDir(directory);
  return directory;
}

export function assertPrivateTeacherImageDir(directory: string) {
  const resolved = path.resolve(directory);
  const publicDir = path.resolve(process.cwd(), "public");
  const relative = path.relative(publicDir, resolved);
  const insidePublic =
    relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
  if (insidePublic) {
    throw new FicheError("Le dossier des images doit rester hors de public.");
  }
}

export function createTeacherImageDisk(directory = teacherImageDirectory()): TeacherImageFiles {
  const root = path.resolve(directory);
  assertPrivateTeacherImageDir(root);
  return {
    async write(fileName, bytes) {
      const target = resolveStoredFile(root, fileName);
      await mkdir(root, { recursive: true });
      await writeFile(target, bytes);
    },
    async read(fileName) {
      try {
        const target = resolveStoredFile(root, fileName);
        return new Uint8Array(await readFile(target));
      } catch (error) {
        if (error instanceof FicheError) {
          throw error;
        }
        return null;
      }
    },
    async remove(fileName) {
      const target = resolveStoredFile(root, fileName);
      await rm(target, { force: true });
    },
  };
}

function resolveStoredFile(root: string, fileName: string): string {
  if (!STORED_NAME.test(fileName)) {
    throw new FicheError("Cette image est introuvable.");
  }
  const extension = fileName.slice(fileName.lastIndexOf(".") + 1);
  const id = fileName.slice(0, fileName.lastIndexOf("."));
  if (teacherImageFileName(id, extension) !== fileName) {
    throw new FicheError("Cette image est introuvable.");
  }
  const target = path.resolve(root, fileName);
  if (target !== path.join(root, fileName)) {
    throw new FicheError("Cette image est introuvable.");
  }
  return target;
}
