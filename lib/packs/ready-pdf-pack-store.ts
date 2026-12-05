import type {
  ReadyPdfPack as ReadyPdfPackRow,
  ReadyPdfPackFile as ReadyPdfPackFileRow,
  ReadyPdfPackGroup as ReadyPdfPackGroupRow,
} from "@prisma/client";

import { prisma } from "@/lib/db";
import type { PackGroupChoice } from "@/lib/packs/ready-pdf-pack-form";
import type { StoredPackFiles } from "@/lib/packs/ready-pdf-pack-save";
import {
  movePackOrder,
  parsePreviewKeys,
  type PackFields,
  type ReadyPdfPack,
} from "@/lib/packs/ready-pdf-packs";

// Accès base des packs PDF prêts à imprimer.

export type RowWithFiles = ReadyPdfPackRow & {
  files: ReadyPdfPackFileRow[];
  group?: ReadyPdfPackGroupRow | null;
};

export function toReadyPdfPack(row: RowWithFiles): ReadyPdfPack {
  return {
    id: row.id.toString(),
    slug: row.slug,
    title: row.title,
    level: row.level,
    description: row.description,
    pagesLabel: row.pagesLabel,
    priceCents: row.priceCents,
    visible: row.visible,
    sortOrder: row.sortOrder,
    files: row.files.map((file) => ({
      id: file.id.toString(),
      name: file.displayName,
      fileKey: file.fileKey,
    })),
    previewKeys: parsePreviewKeys(row.previewKeys),
    group: row.group
      ? { id: row.group.id.toString(), slug: row.group.slug, title: row.group.title }
      : null,
    groupOrder: row.groupOrder,
    variantLabel: row.variantLabel,
    groupBundle: row.groupBundle,
    createdAt: row.createdAt.toISOString(),
  };
}

const ORDER = [{ sortOrder: "asc" as const }, { id: "asc" as const }];
export const PACK_ORDER = ORDER;
export const WITH_FILES = { files: { orderBy: ORDER }, group: true };

export async function listVisibleReadyPdfPacks(): Promise<ReadyPdfPack[]> {
  const rows = await prisma.readyPdfPack.findMany({
    where: { visible: true },
    orderBy: ORDER,
    include: WITH_FILES,
  });
  return rows.map(toReadyPdfPack);
}

export async function listAllReadyPdfPacks(): Promise<ReadyPdfPack[]> {
  const rows = await prisma.readyPdfPack.findMany({ orderBy: ORDER, include: WITH_FILES });
  return rows.map(toReadyPdfPack);
}

export async function findVisibleReadyPdfPackBySlug(slug: string): Promise<ReadyPdfPack | null> {
  const row = await prisma.readyPdfPack.findFirst({
    where: { slug, visible: true },
    include: WITH_FILES,
  });
  return row ? toReadyPdfPack(row) : null;
}

export async function findReadyPdfPack(id: bigint): Promise<ReadyPdfPack | null> {
  const row = await prisma.readyPdfPack.findUnique({ where: { id }, include: WITH_FILES });
  return row ? toReadyPdfPack(row) : null;
}

// Un identifiant d'adresse sert une seule fois, packs et groupes de niveaux confondus
// (les deux partagent /packs/pdf/<identifiant>).
export async function slugTaken(slug: string, exceptId?: bigint): Promise<boolean> {
  const row = await prisma.readyPdfPack.findUnique({ where: { slug }, select: { id: true } });
  if (row !== null && row.id !== exceptId) return true;
  const group = await prisma.readyPdfPackGroup.findUnique({
    where: { slug },
    select: { id: true },
  });
  return group !== null;
}

// Le groupe existe-t-il ? (choix fait dans le formulaire d'un pack)
export async function groupExists(groupId: string): Promise<boolean> {
  const row = await prisma.readyPdfPackGroup.findUnique({
    where: { id: BigInt(groupId) },
    select: { id: true },
  });
  return row !== null;
}

// Colonnes de groupe à écrire. Un pack qui rejoint un groupe passe en dernière vignette.
async function groupData(choice: PackGroupChoice, current?: { groupId: bigint | null }) {
  if (!choice.groupId) {
    return { groupId: null, groupOrder: 0, variantLabel: null, groupBundle: false };
  }
  const groupId = BigInt(choice.groupId);
  const base = { groupId, variantLabel: choice.variantLabel, groupBundle: choice.groupBundle };
  if (current && current.groupId === groupId) return base;
  const last = await prisma.readyPdfPack.aggregate({
    where: { groupId },
    _max: { groupOrder: true },
  });
  return { ...base, groupOrder: (last._max.groupOrder ?? 0) + 10 };
}

export async function createReadyPdfPack(
  fields: PackFields & { visible: boolean },
  stored: StoredPackFiles,
  group: PackGroupChoice = { groupId: null, variantLabel: null, groupBundle: false },
): Promise<ReadyPdfPack> {
  const last = await prisma.readyPdfPack.aggregate({ _max: { sortOrder: true } });
  const row = await prisma.readyPdfPack.create({
    data: {
      ...fields,
      ...(await groupData(group)),
      sortOrder: (last._max.sortOrder ?? 0) + 10,
      previewKeys: stored.previewKeys,
      files: {
        create: stored.newFiles.map((file, index) => ({
          displayName: file.name,
          fileKey: file.fileKey,
          sortOrder: (index + 1) * 10,
        })),
      },
    },
    include: WITH_FILES,
  });
  return toReadyPdfPack(row);
}

export async function setReadyPdfPackVisible(id: bigint, visible: boolean): Promise<void> {
  await prisma.readyPdfPack.update({ where: { id }, data: { visible } });
}

// Met à jour les champs, puis la liste des PDF : supprime les retirés,
// renomme et réordonne les gardés, ajoute les nouveaux à la suite.
export async function updateReadyPdfPack(
  id: bigint,
  fields: PackFields & { visible: boolean },
  stored: StoredPackFiles,
  group?: PackGroupChoice,
): Promise<void> {
  const keptIds = stored.keptFiles.map((file) => BigInt(file.id));
  let groupColumns = {};
  if (group) {
    const current = await prisma.readyPdfPack.findUnique({
      where: { id },
      select: { groupId: true },
    });
    groupColumns = await groupData(group, current ?? undefined);
  }
  await prisma.$transaction([
    prisma.readyPdfPack.update({
      where: { id },
      data: { ...fields, ...groupColumns, previewKeys: stored.previewKeys },
    }),
    prisma.readyPdfPackFile.deleteMany({ where: { packId: id, id: { notIn: keptIds } } }),
    ...stored.keptFiles.map((file, index) =>
      prisma.readyPdfPackFile.updateMany({
        where: { id: BigInt(file.id), packId: id },
        data: { displayName: file.name, sortOrder: (index + 1) * 10 },
      }),
    ),
    ...stored.newFiles.map((file, index) =>
      prisma.readyPdfPackFile.create({
        data: {
          packId: id,
          displayName: file.name,
          fileKey: file.fileKey,
          sortOrder: (stored.keptFiles.length + index + 1) * 10,
        },
      }),
    ),
  ]);
}

export async function deleteReadyPdfPack(id: bigint): Promise<void> {
  await prisma.readyPdfPack.delete({ where: { id } });
}

// Déplace un pack d'un cran et renumérote tout l'ordre (10, 20, 30...).
export async function moveReadyPdfPack(id: bigint, direction: "haut" | "bas"): Promise<boolean> {
  const rows = await prisma.readyPdfPack.findMany({ orderBy: ORDER, select: { id: true } });
  const next = movePackOrder(
    rows.map((row) => row.id.toString()),
    id.toString(),
    direction,
  );
  if (!next) return false;
  await prisma.$transaction(
    next.map((packId, index) =>
      prisma.readyPdfPack.update({
        where: { id: BigInt(packId) },
        data: { sortOrder: (index + 1) * 10 },
      }),
    ),
  );
  return true;
}
