import { unlink } from "node:fs/promises";

import { prisma } from "@/lib/db";
import { checkRateLimit, recordRateLimit } from "@/lib/rate-limit";
import {
  duplicateManagedResourceFile,
  resolveManagedResourcePath,
} from "@/lib/resource-file-storage";
import {
  measureManagedFile,
  releaseStoredUpload,
  reserveStoredUpload,
} from "@/lib/upload-quota-store";

const TITLE_MAX = 180;

function failure(error: string, status: number) {
  return { error, status } as const;
}

function clip(value: string, max: number) {
  if (value.length <= max) {
    return value;
  }

  return value.slice(0, max).trimEnd();
}

export function personalCopyTitle(sourceTitle: string, taken: Set<string>) {
  const build = (suffix: string) => {
    const room = Math.max(TITLE_MAX - suffix.length, 1);
    const base = sourceTitle.trim().slice(0, room).trimEnd() || "Ressource";
    return clip(`${base}${suffix}`, TITLE_MAX);
  };

  const first = build(" (ma copie)");
  if (!taken.has(first)) {
    return first;
  }

  for (let index = 2; index <= 30; index += 1) {
    const candidate = build(` (ma copie ${index})`);
    if (!taken.has(candidate)) {
      return candidate;
    }
  }

  return build(` (ma copie ${Date.now().toString().slice(-5)})`);
}

export function personalCopyDescription(sourceTitle: string, original: string | null) {
  const line = `Copie personnelle de « ${sourceTitle.trim() || "cette ressource"} ». Les modifications de l'autrice ne changent plus cette fiche.`;
  const rest = original?.trim();
  if (!rest) {
    return line;
  }

  if (rest.includes("Les modifications de l'autrice ne changent plus cette fiche.")) {
    return rest;
  }

  return `${line}\n\n${rest}`;
}

function slugify(input: string) {
  const normalized = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return normalized.slice(0, 110) || "ressource";
}

async function buildUniqueSlug(baseTitle: string) {
  const base = slugify(baseTitle);
  let attempt = 0;

  while (attempt <= 50) {
    const suffix = attempt === 0 ? "" : `-${attempt}`;
    const candidate = `${base}${suffix}`.slice(0, 120);
    const existing = await prisma.resource.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });

    if (!existing) {
      return candidate;
    }

    attempt += 1;
  }

  return `${base.slice(0, 108)}-${Date.now().toString().slice(-8)}`;
}

async function removeCopiedFile(fileUrl: string): Promise<boolean> {
  const copiedPath = resolveManagedResourcePath(fileUrl);
  if (!copiedPath) {
    return false;
  }

  try {
    await unlink(copiedPath);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT";
  }
}

export async function keepResourceCopy(params: { resourceId: bigint; actorUserId: bigint }) {
  const limit = await checkRateLimit({
    action: "resource_keep_copy",
    userId: params.actorUserId,
  });

  if (!limit.ok) {
    return failure(limit.error, limit.status);
  }

  const resource = await prisma.resource.findUnique({
    where: { id: params.resourceId },
    select: {
      id: true,
      title: true,
      description: true,
      level: true,
      subject: true,
      theme: true,
      fileUrl: true,
      fileType: true,
      createdBy: true,
    },
  });

  if (!resource) {
    return failure("Ressource introuvable.", 404);
  }

  if (resource.createdBy === params.actorUserId) {
    return failure("Cette ressource est déjà dans tes ressources.", 400);
  }

  const share = await prisma.resourceShare.findUnique({
    where: {
      resourceId_sharedWithUserId: {
        resourceId: resource.id,
        sharedWithUserId: params.actorUserId,
      },
    },
    select: { status: true },
  });

  if (!share || share.status !== "accepted") {
    if (share?.status === "pending") {
      return failure("Accepte le partage avant de garder une copie.", 409);
    }

    return failure("Tu peux garder une copie seulement d'une ressource partagée avec toi.", 403);
  }

  let copiedFileUrl: string | null = null;

  try {
    copiedFileUrl = await duplicateManagedResourceFile(resource.fileUrl);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      return failure("Le fichier d'origine est introuvable. Impossible de garder une copie.", 409);
    }

    return failure("Impossible de copier le fichier.", 500);
  }

  if (!copiedFileUrl) {
    return failure("Impossible de garder une copie de ce fichier.", 409);
  }

  const byteSize = await measureManagedFile(copiedFileUrl);
  if (byteSize <= 0) {
    await removeCopiedFile(copiedFileUrl);
    return failure("Impossible de garder une copie de ce fichier.", 409);
  }

  try {
    const reserved = await reserveStoredUpload({
      userId: params.actorUserId,
      fileUrl: copiedFileUrl,
      byteSize,
    });
    if (!reserved.ok) {
      await removeCopiedFile(copiedFileUrl);
      return failure(reserved.error, reserved.status);
    }
  } catch {
    await removeCopiedFile(copiedFileUrl);
    return failure("Impossible de vérifier l'espace de fichiers. Réessaie dans un instant.", 503);
  }

  try {
    const existingTitles = await prisma.resource.findMany({
      where: {
        createdBy: params.actorUserId,
        title: { contains: "(ma copie)" },
      },
      select: { title: true },
    });
    const title = personalCopyTitle(
      resource.title,
      new Set(existingTitles.map((item) => item.title)),
    );
    const slug = await buildUniqueSlug(title);
    const created = await prisma.resource.create({
      data: {
        slug,
        title,
        description: personalCopyDescription(resource.title, resource.description),
        level: resource.level,
        subject: resource.subject,
        theme: resource.theme,
        fileUrl: copiedFileUrl,
        fileType: resource.fileType,
        isPublished: false,
        publishedAt: null,
        createdBy: params.actorUserId,
      },
      select: {
        id: true,
        slug: true,
        title: true,
        description: true,
        level: true,
        subject: true,
        theme: true,
        fileUrl: true,
        fileType: true,
        isPublished: true,
        createdBy: true,
      },
    });

    await recordRateLimit(prisma, {
      action: "resource_keep_copy",
      userId: params.actorUserId,
    }).catch(() => {});

    return {
      resource: {
        id: created.id.toString(),
        slug: created.slug,
        title: created.title,
        description: created.description,
        level: created.level,
        subject: created.subject,
        theme: created.theme,
        fileUrl: created.fileUrl,
        fileType: created.fileType,
        isPublished: created.isPublished,
        createdBy: created.createdBy.toString(),
      },
    };
  } catch {
    const removed = await removeCopiedFile(copiedFileUrl);
    if (removed) {
      await releaseStoredUpload(copiedFileUrl).catch(() => {});
    }
    return failure("Impossible d'enregistrer la copie.", 500);
  }
}
