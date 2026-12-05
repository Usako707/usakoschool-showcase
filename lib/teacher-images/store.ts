import { prisma } from "@/lib/db";
import { createTeacherImageDisk } from "@/lib/teacher-images/files";
import {
  accessFromRows,
  isTeacherImageId,
  type TeacherImageAccess,
} from "@/lib/teacher-images/format";
import {
  deleteTeacherImage,
  listTeacherImages,
  readTeacherImage,
  uploadTeacherImage,
  type TeacherImageRepository,
  type TeacherImageRow,
} from "@/lib/teacher-images/service";

function toRow(row: {
  id: string;
  ownerUserId: bigint;
  extension: string;
  mimeType: string;
  byteSize: number;
  createdAt: Date;
}): TeacherImageRow {
  return {
    id: row.id,
    ownerUserId: row.ownerUserId,
    extension: row.extension,
    mimeType: row.mimeType,
    byteSize: row.byteSize,
    createdAt: row.createdAt,
  };
}

export const prismaTeacherImageRepository: TeacherImageRepository = {
  async countByOwner(ownerUserId) {
    return prisma.teacherImage.count({ where: { ownerUserId } });
  },
  async listByOwner(ownerUserId) {
    const rows = await prisma.teacherImage.findMany({
      where: { ownerUserId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map(toRow);
  },
  async findById(id) {
    const row = await prisma.teacherImage.findUnique({ where: { id } });
    return row ? toRow(row) : null;
  },
  async insert(input) {
    const row = await prisma.teacherImage.create({ data: input });
    return toRow(row);
  },
  async delete(id) {
    await prisma.teacherImage.delete({ where: { id } });
  },
};

export async function loadTeacherImageAccess(
  userId: bigint,
  ids: readonly string[],
): Promise<TeacherImageAccess> {
  const unique = [...new Set(ids.filter((id) => isTeacherImageId(id)))];
  if (unique.length === 0) {
    return { status: () => "missing" };
  }
  const rows = await prisma.teacherImage.findMany({
    where: { id: { in: unique } },
    select: { id: true, ownerUserId: true },
  });
  return accessFromRows(userId, rows);
}

export function uploadStoredTeacherImage(userId: bigint, bytes: Uint8Array) {
  return uploadTeacherImage(prismaTeacherImageRepository, createTeacherImageDisk(), userId, bytes);
}

export function listStoredTeacherImages(userId: bigint) {
  return listTeacherImages(prismaTeacherImageRepository, userId);
}

export function readStoredTeacherImage(userId: bigint, id: string) {
  return readTeacherImage(prismaTeacherImageRepository, createTeacherImageDisk(), userId, id);
}

export function deleteStoredTeacherImage(userId: bigint, id: string) {
  return deleteTeacherImage(prismaTeacherImageRepository, createTeacherImageDisk(), userId, id);
}
