import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";
import { buildUniquePackSlug } from "@/lib/packs/slug";
import { isSiteGalleryFileUrl } from "@/lib/site-gallery";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const listPacksSchema = z.object({
  q: z.string().trim().min(1).max(120).optional(),
  status: z.enum(["draft", "review", "published", "archived"]).optional(),
  subject: z.string().trim().min(1).max(120).optional(),
  mine: z
    .string()
    .transform((value) => value === "1" || value === "true")
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

const createPackSchema = z.object({
  title: z.string().trim().min(3).max(180),
  description: z.string().trim().max(4000).optional().nullable(),
  level: z.enum(["Maternelle", "CP", "CE1", "CE2", "Mixte"]),
  subject: z.string().trim().min(1).max(120),
  theme: z.enum(["Fantasy", "General"]).default("Fantasy"),
  status: z.enum(["draft", "review", "published", "archived"]).optional(),
  isReadyMade: z.boolean().optional(),
});

const COVER_PREVIEW_LIMIT = 8;

function canAccessTeacherPacks(role: "teacher" | "parent" | "admin") {
  return role === "teacher" || role === "parent" || role === "admin";
}

function coverPreviewUrl(packId: bigint, itemId: bigint, assetId: bigint) {
  return `/api/teacher/packs/${packId.toString()}/items/${itemId.toString()}/assets/${assetId.toString()}/preview`;
}

export async function GET(request: NextRequest) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canAccessTeacherPacks(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 });
  }

  const userId = parseIdToBigInt(session.sub);
  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const parsedQuery = listPacksSchema.safeParse({
    q: request.nextUrl.searchParams.get("q") ?? undefined,
    status: request.nextUrl.searchParams.get("status") ?? undefined,
    subject: request.nextUrl.searchParams.get("subject") ?? undefined,
    mine: request.nextUrl.searchParams.get("mine") ?? undefined,
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });

  if (!parsedQuery.success) {
    return NextResponse.json(
      { error: "Filtres invalides.", details: parsedQuery.error.flatten() },
      { status: 400 },
    );
  }

  const query = parsedQuery.data;
  const limit = query.limit ?? 40;
  const mineOnly = query.mine ?? false;

  const whereClauses: Prisma.LexiconPackWhereInput[] = [];

  // Ownership / catalog visibility:
  // - admin + !mine: all packs
  // - mine: only packs owned by the current user
  // - otherwise (teacher default): own packs + published ready-made catalog packs
  if (session.role === "admin" && !mineOnly) {
    // Admin can browse all packs by default.
  } else if (mineOnly) {
    whereClauses.push({ createdBy: userId });
  } else {
    whereClauses.push({
      OR: [{ createdBy: userId }, { isReadyMade: true, status: "published" }],
    });
  }

  if (query.status) {
    whereClauses.push({ status: query.status });
  }

  if (query.subject) {
    whereClauses.push({ subject: query.subject });
  }

  if (query.q) {
    whereClauses.push({
      OR: [{ title: { contains: query.q } }, { description: { contains: query.q } }],
    });
  }

  const where: Prisma.LexiconPackWhereInput =
    whereClauses.length <= 1 ? (whereClauses[0] ?? {}) : { AND: whereClauses };

  const packs = await prisma.lexiconPack.findMany({
    where,
    orderBy: [{ isReadyMade: "desc" }, { updatedAt: "desc" }, { createdAt: "desc" }],
    take: limit,
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      level: true,
      subject: true,
      theme: true,
      status: true,
      isReadyMade: true,
      publishedAt: true,
      createdAt: true,
      updatedAt: true,
      createdBy: true,
      forkedFrom: {
        select: {
          id: true,
          title: true,
        },
      },
      author: {
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
        },
      },
      _count: {
        select: {
          items: true,
        },
      },
      items: {
        where: {
          assets: {
            some: {
              status: "approved",
            },
          },
        },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        take: COVER_PREVIEW_LIMIT,
        select: {
          id: true,
          assets: {
            where: {
              status: "approved",
            },
            orderBy: [{ createdAt: "desc" }],
            take: 1,
            select: {
              id: true,
              imageUrl: true,
            },
          },
        },
      },
    },
  });

  return NextResponse.json({
    packs: packs.map((pack) => ({
      id: pack.id.toString(),
      slug: pack.slug,
      title: pack.title,
      description: pack.description,
      level: pack.level,
      subject: pack.subject,
      theme: pack.theme,
      status: pack.status,
      isReadyMade: pack.isReadyMade,
      forkedFrom: pack.forkedFrom
        ? { id: pack.forkedFrom.id.toString(), title: pack.forkedFrom.title }
        : null,
      publishedAt: pack.publishedAt,
      createdAt: pack.createdAt,
      updatedAt: pack.updatedAt,
      createdBy: pack.createdBy.toString(),
      itemCount: pack._count.items,
      coverPreviews: pack.items.flatMap((item) => {
        const asset = item.assets[0];
        if (!asset) {
          return [];
        }

        if (isSiteGalleryFileUrl(asset.imageUrl)) {
          return [asset.imageUrl];
        }

        return [coverPreviewUrl(pack.id, item.id, asset.id)];
      }),
      author: {
        id: pack.author.id.toString(),
        email: pack.author.email,
        firstName: pack.author.firstName,
        lastName: pack.author.lastName,
      },
    })),
  });
}

export async function POST(request: NextRequest) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canAccessTeacherPacks(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 });
  }

  const userId = parseIdToBigInt(session.sub);
  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const parsedBody = createPackSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  const body = parsedBody.data;
  const slug = await buildUniquePackSlug(body.title);
  const status = body.status ?? "draft";

  const isReadyMade = session.role === "admin" && body.isReadyMade === true;

  const created = await prisma.lexiconPack.create({
    data: {
      slug,
      title: body.title,
      description: body.description?.trim() || null,
      level: body.level,
      subject: body.subject,
      theme: body.theme,
      status,
      isReadyMade,
      createdBy: userId,
      publishedAt: status === "published" ? new Date() : null,
    },
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      level: true,
      subject: true,
      theme: true,
      status: true,
      isReadyMade: true,
      publishedAt: true,
      createdAt: true,
      updatedAt: true,
      createdBy: true,
    },
  });

  return NextResponse.json(
    {
      pack: {
        id: created.id.toString(),
        slug: created.slug,
        title: created.title,
        description: created.description,
        level: created.level,
        subject: created.subject,
        theme: created.theme,
        status: created.status,
        isReadyMade: created.isReadyMade,
        publishedAt: created.publishedAt,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
        createdBy: created.createdBy.toString(),
        itemCount: 0,
        coverPreviews: [],
      },
    },
    { status: 201 },
  );
}
