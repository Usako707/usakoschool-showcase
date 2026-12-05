import { unlink } from "node:fs/promises";

import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";
import {
  inferManagedResourceFileType,
  isManagedResourceFileUrl,
  isPrivateResourceFileUrl,
  resolveManagedResourcePath,
} from "@/lib/resource-file-storage";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { accountIsVerified, PUBLISH_MESSAGE } from "@/lib/teacher-verification";
import {
  claimManagedUpload,
  FOREIGN_UPLOAD_MESSAGE,
  managedUploadOwnedBy,
  releaseStoredUpload,
  releaseUnusedManagedUpload,
} from "@/lib/upload-quota-store";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

export const runtime = "nodejs";

const updateResourceSchema = z.object({
  title: z.string().trim().min(3).max(180).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  level: z.enum(["Maternelle", "CP", "CE1", "CE2", "Mixte"]).optional(),
  subject: z.enum(["Addition", "Soustraction", "Multiplication", "Couleurs", "Mixte"]).optional(),
  theme: z.enum(["Fantasy", "General"]).optional(),
  fileUrl: z.string().trim().min(1).max(255).optional(),
  fileType: z.enum(["pdf", "zip", "image"]).optional(),
  isPublished: z.boolean().optional(),
});

function canAccessTeacherResources(role: "teacher" | "parent" | "admin") {
  return role === "teacher" || role === "parent" || role === "admin";
}

function canManageResource(
  role: "teacher" | "parent" | "admin",
  ownerId: bigint,
  currentUserId: bigint,
) {
  return role === "admin" || ownerId === currentUserId;
}

function toPublicResourcePayload(resource: {
  id: bigint;
  slug: string;
  title: string;
  description: string | null;
  level: "Maternelle" | "CP" | "CE1" | "CE2" | "Mixte";
  subject: "Addition" | "Soustraction" | "Multiplication" | "Couleurs" | "Mixte";
  theme: "Fantasy" | "General";
  fileUrl: string;
  fileType: "pdf" | "zip" | "image";
  isPublished: boolean;
  publishedAt: Date | null;
  createdAt: Date;
  createdBy: bigint;
  author: {
    id: bigint;
    email: string;
    firstName: string | null;
    lastName: string | null;
  };
  _count: {
    downloads: number;
  };
}) {
  return {
    id: resource.id.toString(),
    slug: resource.slug,
    title: resource.title,
    description: resource.description,
    level: resource.level,
    subject: resource.subject,
    theme: resource.theme,
    fileUrl: resource.fileUrl,
    fileType: resource.fileType,
    isPublished: resource.isPublished,
    publishedAt: resource.publishedAt,
    createdAt: resource.createdAt,
    createdBy: resource.createdBy.toString(),
    author: {
      id: resource.author.id.toString(),
      email: resource.author.email,
      firstName: resource.author.firstName,
      lastName: resource.author.lastName,
    },
    downloadCount: resource._count.downloads,
  };
}

function resolveManagedUploadPath(fileUrl: string): string | null {
  return resolveManagedResourcePath(fileUrl);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ resourceId: string }> },
) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canAccessTeacherResources(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 });
  }

  const userId = parseIdToBigInt(session.sub);

  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const { resourceId: rawResourceId } = await context.params;
  const resourceId = parseIdToBigInt(rawResourceId);

  if (!resourceId) {
    return NextResponse.json({ error: "Identifiant ressource invalide." }, { status: 400 });
  }

  const existing = await prisma.resource.findUnique({
    where: { id: resourceId },
    select: {
      id: true,
      createdBy: true,
      isPublished: true,
      fileUrl: true,
      fileType: true,
    },
  });

  if (!existing) {
    return NextResponse.json({ error: "Ressource introuvable." }, { status: 404 });
  }

  if (!canManageResource(session.role, existing.createdBy, userId)) {
    return NextResponse.json(
      { error: "Action non autorisée sur cette ressource." },
      { status: 403 },
    );
  }

  const parsedBody = updateResourceSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));

  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  const body = parsedBody.data;

  if (Object.keys(body).length === 0) {
    return NextResponse.json({ error: "Aucune modification demandée." }, { status: 400 });
  }

  const data: Prisma.ResourceUpdateInput = {};

  if (body.title !== undefined) {
    data.title = body.title;
  }

  if (body.description !== undefined) {
    data.description = body.description?.trim() ? body.description.trim() : null;
  }

  if (body.level !== undefined) {
    data.level = body.level;
  }

  if (body.subject !== undefined) {
    data.subject = body.subject;
  }

  if (body.theme !== undefined) {
    data.theme = body.theme;
  }

  if (body.fileUrl !== undefined) {
    data.fileUrl = body.fileUrl.trim();
  }

  if (body.fileType !== undefined) {
    data.fileType = body.fileType;
  }

  if (body.fileUrl !== undefined || body.fileType !== undefined) {
    const nextFileUrl = (body.fileUrl ?? existing.fileUrl).trim();
    const nextFileType = body.fileType ?? existing.fileType;

    if (!isManagedResourceFileUrl(nextFileUrl)) {
      return NextResponse.json(
        { error: "Le fichier doit provenir du stockage sécurisé de la plateforme." },
        { status: 400 },
      );
    }

    if (!isPrivateResourceFileUrl(nextFileUrl) && nextFileUrl !== existing.fileUrl) {
      return NextResponse.json(
        { error: "Seuls les nouveaux fichiers issus de l'upload sécurisé sont autorisés." },
        { status: 400 },
      );
    }

    const inferredType = inferManagedResourceFileType(nextFileUrl);
    if (!inferredType) {
      return NextResponse.json(
        { error: "Type de fichier invalide pour cette ressource." },
        { status: 400 },
      );
    }

    if (inferredType === "zip" && nextFileUrl !== existing.fileUrl) {
      return NextResponse.json(
        { error: "Les fichiers ZIP sont désactivés pour des raisons de sécurité." },
        { status: 400 },
      );
    }

    if (nextFileType !== inferredType) {
      return NextResponse.json(
        { error: "Le type de fichier ne correspond pas au fichier référencé." },
        { status: 400 },
      );
    }

    if (body.fileUrl !== undefined && nextFileUrl !== existing.fileUrl) {
      if (!(await managedUploadOwnedBy(existing.createdBy, nextFileUrl))) {
        return NextResponse.json({ error: FOREIGN_UPLOAD_MESSAGE }, { status: 403 });
      }
      const reserved = await claimManagedUpload(existing.createdBy, nextFileUrl);
      if (!reserved.ok) {
        return NextResponse.json(
          { error: reserved.error, code: reserved.code },
          { status: reserved.status },
        );
      }
    }
  }

  if (body.isPublished !== undefined) {
    if (body.isPublished && !existing.isPublished) {
      const author = await prisma.user.findUnique({
        where: { id: userId },
        select: { role: true, verifiedAt: true },
      });

      if (!author || !accountIsVerified(author)) {
        return NextResponse.json({ error: PUBLISH_MESSAGE }, { status: 403 });
      }

      data.publishedAt = new Date();
    } else if (!body.isPublished) {
      data.publishedAt = null;
    }

    data.isPublished = body.isPublished;
  }

  const previousFileUrl = existing.fileUrl;
  const updated = await prisma.resource.update({
    where: { id: resourceId },
    data,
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
      publishedAt: true,
      createdAt: true,
      createdBy: true,
      author: {
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
        },
      },
      _count: {
        select: { downloads: true },
      },
    },
  });

  if (updated.fileUrl !== previousFileUrl) {
    await releaseUnusedManagedUpload(previousFileUrl).catch(() => {});
  }

  return NextResponse.json({
    resource: toPublicResourcePayload(updated),
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ resourceId: string }> },
) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canAccessTeacherResources(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 });
  }

  const userId = parseIdToBigInt(session.sub);

  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const { resourceId: rawResourceId } = await context.params;
  const resourceId = parseIdToBigInt(rawResourceId);

  if (!resourceId) {
    return NextResponse.json({ error: "Identifiant ressource invalide." }, { status: 400 });
  }

  const resource = await prisma.resource.findUnique({
    where: { id: resourceId },
    select: {
      id: true,
      title: true,
      createdBy: true,
      fileUrl: true,
    },
  });

  if (!resource) {
    return NextResponse.json({ error: "Ressource introuvable." }, { status: 404 });
  }

  if (!canManageResource(session.role, resource.createdBy, userId)) {
    return NextResponse.json(
      { error: "Action non autorisée sur cette ressource." },
      { status: 403 },
    );
  }

  await prisma.resource.delete({
    where: { id: resource.id },
  });

  const managedUploadPath = resolveManagedUploadPath(resource.fileUrl);

  if (managedUploadPath) {
    let removed = false;
    try {
      await unlink(managedUploadPath);
      removed = true;
    } catch (error) {
      removed = (error as NodeJS.ErrnoException).code === "ENOENT";
    }

    if (removed) {
      await releaseStoredUpload(resource.fileUrl).catch(() => {});
    }
  }

  return NextResponse.json({
    deleted: true,
    resourceId: resource.id.toString(),
    title: resource.title,
  });
}
