import { randomBytes } from "node:crypto";

import { FicheError } from "@/lib/fiches/access";
import type { TeacherImageFiles } from "@/lib/teacher-images/files";
import {
  TEACHER_IMAGE_QUOTA,
  inspectTeacherImage,
  isTeacherImageExtension,
  isTeacherImageId,
  isTeacherImageMime,
  teacherImageFileName,
  teacherImageUrl,
} from "@/lib/teacher-images/format";

export type TeacherImageRow = {
  id: string;
  ownerUserId: bigint;
  extension: string;
  mimeType: string;
  byteSize: number;
  createdAt: Date;
};

export type TeacherImageRepository = {
  countByOwner(ownerUserId: bigint): Promise<number>;
  listByOwner(ownerUserId: bigint): Promise<TeacherImageRow[]>;
  findById(id: string): Promise<TeacherImageRow | null>;
  insert(input: {
    id: string;
    ownerUserId: bigint;
    extension: string;
    mimeType: string;
    byteSize: number;
  }): Promise<TeacherImageRow>;
  delete(id: string): Promise<void>;
};

export type TeacherImageSummary = {
  id: string;
  url: string;
  byteSize: number;
  createdAt: string;
  fileName: string;
};

export type TeacherImageClient = {
  id: string;
  url: string;
  byteSize: number;
  createdAt: string;
};

export type TeacherImageFile = {
  id: string;
  mimeType: string;
  fileName: string;
  bytes: Uint8Array;
};

type Failure = { error: string; status: number };

const NOT_FOUND = "Cette image est introuvable.";

export function createTeacherImageId(): string {
  return `perso-${randomBytes(16).toString("hex")}`;
}

export function toClientImage(image: TeacherImageSummary): TeacherImageClient {
  return {
    id: image.id,
    url: image.url,
    byteSize: image.byteSize,
    createdAt: image.createdAt,
  };
}

export async function uploadTeacherImage(
  repo: TeacherImageRepository,
  files: TeacherImageFiles,
  userId: bigint,
  bytes: Uint8Array,
): Promise<{ image: TeacherImageSummary } | Failure> {
  try {
    const inspected = inspectTeacherImage(bytes);
    const count = await repo.countByOwner(userId);
    if (count >= TEACHER_IMAGE_QUOTA) {
      return {
        error: "Tu as déjà 200 images. Supprime-en une pour continuer.",
        status: 400,
      };
    }
    const id = createTeacherImageId();
    const fileName = teacherImageFileName(id, inspected.extension);
    await files.write(fileName, bytes);
    try {
      const row = await repo.insert({
        id,
        ownerUserId: userId,
        extension: inspected.extension,
        mimeType: inspected.mimeType,
        byteSize: bytes.byteLength,
      });
      return { image: toSummary(row) };
    } catch {
      await files.remove(fileName).catch(() => undefined);
      return { error: "L'image n'a pas pu être enregistrée.", status: 500 };
    }
  } catch (error) {
    if (error instanceof FicheError) {
      return { error: error.message, status: 400 };
    }
    return { error: "L'image n'a pas pu être enregistrée.", status: 500 };
  }
}

export async function listTeacherImages(
  repo: TeacherImageRepository,
  userId: bigint,
): Promise<{ images: TeacherImageSummary[] }> {
  const rows = await repo.listByOwner(userId);
  return {
    images: rows
      .slice()
      .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
      .map(toSummary),
  };
}

export async function readTeacherImage(
  repo: TeacherImageRepository,
  files: TeacherImageFiles,
  userId: bigint,
  id: string,
): Promise<{ image: TeacherImageFile } | Failure> {
  const row = await ownedRow(repo, userId, id);
  if ("error" in row) {
    return row;
  }
  const fileName = storedName(row);
  if (!fileName) {
    return { error: NOT_FOUND, status: 404 };
  }
  const bytes = await files.read(fileName);
  if (!bytes) {
    return { error: NOT_FOUND, status: 404 };
  }
  return {
    image: {
      id: row.id,
      mimeType: row.mimeType,
      fileName,
      bytes,
    },
  };
}

export async function deleteTeacherImage(
  repo: TeacherImageRepository,
  files: TeacherImageFiles,
  userId: bigint,
  id: string,
): Promise<{ ok: true } | Failure> {
  const row = await ownedRow(repo, userId, id);
  if ("error" in row) {
    return row;
  }
  const fileName = storedName(row);
  await repo.delete(row.id);
  if (fileName) {
    await files.remove(fileName).catch(() => undefined);
  }
  return { ok: true };
}

async function ownedRow(
  repo: TeacherImageRepository,
  userId: bigint,
  id: string,
): Promise<TeacherImageRow | Failure> {
  if (!isTeacherImageId(id)) {
    return { error: NOT_FOUND, status: 404 };
  }
  const row = await repo.findById(id);
  if (!row || row.ownerUserId !== userId) {
    return { error: NOT_FOUND, status: 404 };
  }
  return row;
}

function storedName(row: TeacherImageRow): string | null {
  if (!isTeacherImageExtension(row.extension) || !isTeacherImageMime(row.mimeType)) {
    return null;
  }
  return teacherImageFileName(row.id, row.extension);
}

function toSummary(row: TeacherImageRow): TeacherImageSummary {
  return {
    id: row.id,
    url: teacherImageUrl(row.id),
    byteSize: row.byteSize,
    createdAt: row.createdAt.toISOString(),
    fileName: `${row.id}.${row.extension}`,
  };
}
