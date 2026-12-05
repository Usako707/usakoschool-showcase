import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/db";
import type { CreationConfig, FicheTool } from "@/lib/fiches/creations";
import { teacherFicheEntitlements } from "@/lib/fiches/access";
import { userHasEffectivePremium } from "@/lib/premium/store";
import { loadTeacherImageAccess } from "@/lib/teacher-images/store";
import type { TeacherImageAccessLoader } from "@/lib/teacher-images/format";
import {
  createTeacherCreation,
  deleteTeacherCreation,
  duplicateTeacherCreation,
  listTeacherCreations,
  updateTeacherCreation,
  type CreationRepository,
  type CreationRow,
} from "@/lib/fiches/creations-service";

function toRow(row: {
  id: bigint;
  ownerUserId: bigint;
  tool: FicheTool;
  name: string;
  config: Prisma.JsonValue;
  createdAt: Date;
  updatedAt: Date;
}): CreationRow {
  return {
    id: row.id,
    ownerUserId: row.ownerUserId,
    tool: row.tool,
    name: row.name,
    config: row.config,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export const prismaCreationRepository: CreationRepository = {
  async countByOwner(ownerUserId) {
    return prisma.teacherCreation.count({ where: { ownerUserId } });
  },
  async listByOwnerAndTool(ownerUserId, tool) {
    const rows = await prisma.teacherCreation.findMany({
      where: { ownerUserId, tool },
      orderBy: { updatedAt: "desc" },
    });
    return rows.map(toRow);
  },
  async findById(id) {
    const row = await prisma.teacherCreation.findUnique({ where: { id } });
    return row ? toRow(row) : null;
  },
  async insert(input) {
    const row = await prisma.teacherCreation.create({
      data: {
        ownerUserId: input.ownerUserId,
        tool: input.tool,
        name: input.name,
        config: input.config as Prisma.InputJsonValue,
      },
    });
    return toRow(row);
  },
  async update(id, input) {
    const row = await prisma.teacherCreation.update({
      where: { id },
      data: {
        name: input.name,
        config: input.config as Prisma.InputJsonValue,
      },
    });
    return toRow(row);
  },
  async delete(id) {
    await prisma.teacherCreation.delete({ where: { id } });
  },
};

function imageAccess(userId: bigint): TeacherImageAccessLoader {
  return (ids) => loadTeacherImageAccess(userId, ids);
}

export function listStoredCreations(userId: bigint, tool: unknown) {
  return listTeacherCreations(prismaCreationRepository, userId, tool, imageAccess(userId));
}

// Le droit Premium vient toujours de la base, jamais du navigateur.
async function serverEntitlements(userId: bigint) {
  return teacherFicheEntitlements(await userHasEffectivePremium(userId));
}

export async function createStoredCreation(userId: bigint, raw: unknown) {
  return createTeacherCreation(
    prismaCreationRepository,
    userId,
    raw,
    imageAccess(userId),
    await serverEntitlements(userId),
  );
}

export async function updateStoredCreation(userId: bigint, id: bigint, raw: unknown) {
  return updateTeacherCreation(
    prismaCreationRepository,
    userId,
    id,
    raw,
    imageAccess(userId),
    await serverEntitlements(userId),
  );
}

export async function duplicateStoredCreation(userId: bigint, id: bigint) {
  return duplicateTeacherCreation(
    prismaCreationRepository,
    userId,
    id,
    imageAccess(userId),
    await serverEntitlements(userId),
  );
}

export function deleteStoredCreation(userId: bigint, id: bigint) {
  return deleteTeacherCreation(prismaCreationRepository, userId, id);
}
