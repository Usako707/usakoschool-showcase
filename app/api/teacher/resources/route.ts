import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";
import {
  inferManagedResourceFileType,
  isPrivateResourceFileUrl,
} from "@/lib/resource-file-storage";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { canAccessTeacherArea } from "@/lib/teacher-access";
import { accountIsVerified, PUBLISH_MESSAGE } from "@/lib/teacher-verification";
import { resourceOrderBy, resourceVisibleToUser, type ResourceSort } from "@/lib/teacher-sharing";
import {
  claimManagedUpload,
  FOREIGN_UPLOAD_MESSAGE,
  managedUploadOwnedBy,
} from "@/lib/upload-quota-store";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

export const runtime = "nodejs";

const listQuerySchema = z.object({
  level: z.enum(["Maternelle", "CP", "CE1", "CE2", "Mixte"]).optional(),
  subject: z.enum(["Addition", "Soustraction", "Multiplication", "Couleurs", "Mixte"]).optional(),
  theme: z.enum(["Fantasy", "General"]).optional(),
  fileType: z.enum(["pdf", "zip", "image"]).optional(),
  q: z.string().trim().min(1).max(80).optional(),
  mine: z
    .string()
    .transform((value) => value === "1" || value === "true")
    .optional(),
  sort: z.enum(["recent", "name", "fileType"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

const createResourceSchema = z.object({
  title: z.string().trim().min(3).max(180),
  description: z.string().trim().max(2000).optional(),
  level: z.enum(["Maternelle", "CP", "CE1", "CE2", "Mixte"]),
  subject: z.enum(["Addition", "Soustraction", "Multiplication", "Couleurs", "Mixte"]),
  theme: z.enum(["Fantasy", "General"]).default("Fantasy"),
  fileUrl: z.string().trim().min(1).max(255),
  fileType: z.enum(["pdf", "image"]).default("pdf"),
  isPublished: z.boolean().optional(),
});

function slugify(input: string): string {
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

export async function GET(request: NextRequest) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canAccessTeacherArea(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 });
  }

  const userId = parseIdToBigInt(session.sub);

  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const rawSort = request.nextUrl.searchParams.get("sort");
  const parsedQuery = listQuerySchema.safeParse({
    level: request.nextUrl.searchParams.get("level") ?? undefined,
    subject: request.nextUrl.searchParams.get("subject") ?? undefined,
    theme: request.nextUrl.searchParams.get("theme") ?? undefined,
    fileType: request.nextUrl.searchParams.get("fileType") ?? undefined,
    q: request.nextUrl.searchParams.get("q") ?? undefined,
    mine: request.nextUrl.searchParams.get("mine") ?? undefined,
    sort: rawSort ? rawSort : undefined,
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });

  if (!parsedQuery.success) {
    return NextResponse.json(
      { error: "Filtres invalides.", details: parsedQuery.error.flatten() },
      { status: 400 },
    );
  }

  const query = parsedQuery.data;
  const mineOnly = query.mine ?? false;
  const limit = query.limit ?? 50;
  const sort: ResourceSort = query.sort ?? "recent";

  const whereClauses: Prisma.ResourceWhereInput[] = [
    mineOnly ? { createdBy: userId } : resourceVisibleToUser(userId),
  ];

  if (query.level) {
    whereClauses.push({ level: query.level });
  }

  if (query.subject) {
    whereClauses.push({ subject: query.subject });
  }

  if (query.theme) {
    whereClauses.push({ theme: query.theme });
  }

  if (query.fileType) {
    whereClauses.push({ fileType: query.fileType });
  }

  if (query.q) {
    whereClauses.push({
      OR: [{ title: { contains: query.q } }, { description: { contains: query.q } }],
    });
  }

  const where: Prisma.ResourceWhereInput =
    whereClauses.length === 1 ? whereClauses[0] : { AND: whereClauses };

  const resources = await prisma.resource.findMany({
    where,
    orderBy: resourceOrderBy(sort),
    take: limit,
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
      shares: {
        where: { sharedWithUserId: userId, status: "accepted" },
        select: { id: true },
        take: 1,
      },
      _count: {
        select: { downloads: true, shares: true },
      },
    },
  });

  return NextResponse.json({
    resources: resources.map((resource) => ({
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
      sharedWithMe: resource.shares.length > 0 && resource.createdBy !== userId,
      shareCount:
        resource.createdBy === userId || session.role === "admin" ? resource._count.shares : 0,
    })),
    sort,
  });
}

export async function POST(request: NextRequest) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canAccessTeacherArea(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 });
  }

  const userId = parseIdToBigInt(session.sub);

  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const parsedBody = createResourceSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));

  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  const body = parsedBody.data;
  const normalizedFileUrl = body.fileUrl.trim();
  const inferredFileType = inferManagedResourceFileType(normalizedFileUrl);

  if (!isPrivateResourceFileUrl(normalizedFileUrl)) {
    return NextResponse.json(
      { error: "Le fichier doit provenir de l'upload sécurisé de la plateforme." },
      { status: 400 },
    );
  }

  if (!inferredFileType || inferredFileType === "zip") {
    return NextResponse.json(
      { error: "Format de fichier non autorisé. Seuls PDF et images sont acceptés." },
      { status: 400 },
    );
  }

  if (inferredFileType !== body.fileType) {
    return NextResponse.json(
      { error: "Le type déclaré ne correspond pas au fichier référencé." },
      { status: 400 },
    );
  }

  if (!(await managedUploadOwnedBy(userId, normalizedFileUrl))) {
    return NextResponse.json({ error: FOREIGN_UPLOAD_MESSAGE }, { status: 403 });
  }

  const reserved = await claimManagedUpload(userId, normalizedFileUrl);
  if (!reserved.ok) {
    return NextResponse.json(
      { error: reserved.error, code: reserved.code },
      { status: reserved.status },
    );
  }

  const author = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, verifiedAt: true },
  });
  const authorVerified = author ? accountIsVerified(author) : false;

  if (body.isPublished === true && !authorVerified) {
    return NextResponse.json({ error: PUBLISH_MESSAGE }, { status: 403 });
  }

  const isPublished = authorVerified ? (body.isPublished ?? true) : false;
  const slug = await buildUniqueSlug(body.title);

  const created = await prisma.resource.create({
    data: {
      slug,
      title: body.title,
      description: body.description?.trim() || null,
      level: body.level,
      subject: body.subject,
      theme: body.theme,
      fileUrl: normalizedFileUrl,
      fileType: body.fileType,
      isPublished,
      createdBy: userId,
      publishedAt: isPublished ? new Date() : null,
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
      publishedAt: true,
      createdAt: true,
      createdBy: true,
    },
  });

  return NextResponse.json(
    {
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
        publishedAt: created.publishedAt,
        createdAt: created.createdAt,
        createdBy: created.createdBy.toString(),
      },
    },
    { status: 201 },
  );
}
