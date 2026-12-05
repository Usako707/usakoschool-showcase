import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import {
  canCreateForumTopic,
  canPostForumInteraction,
  checkHoneypot,
  checkIpCooldown,
  getForumClientIp,
  makeForumSlug,
  normalizeForumText,
  touchIpCooldown,
} from "@/lib/forum";
import { getRequestSession } from "@/lib/auth/request-session";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { prisma } from "@/lib/db";
import { checkRateLimit, recordRateLimit } from "@/lib/rate-limit";
import { assertTeacherExposure } from "@/lib/teacher-verification";
import {
  inferManagedResourceFileType,
  isPrivateResourceFileUrl,
} from "@/lib/resource-file-storage";
import { FOREIGN_UPLOAD_MESSAGE, managedUploadOwnedBy } from "@/lib/upload-quota-store";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const listTopicsSchema = z.object({
  q: z.string().trim().min(1).max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  skip: z.coerce.number().int().min(0).optional(),
  categorySlug: z.string().trim().max(120).optional(),
});

const createTopicSchema = z.object({
  title: z.string().trim().min(5).max(180),
  description: z.string().trim().min(30).max(5000),
  attachmentUrl: z.string().trim().max(255).optional().nullable(),
  attachmentFileName: z.string().trim().max(180).optional().nullable(),
  attachmentFileType: z.enum(["pdf", "image"]).optional().nullable(),
  categoryId: z.string().optional().nullable(),
  hp: z.string().optional(),
});

const TOPIC_COOLDOWN = 40_000;

type ForumTopicListRow = {
  id: bigint;
  slug: string;
  title: string;
  description: string;
  attachmentUrl: string | null;
  attachmentFileName: string | null;
  attachmentFileType: "pdf" | "zip" | "image" | null;
  createdBy: bigint;
  createdAt: Date;
  updatedAt: Date;
  categoryId: bigint | null;
  category: { slug: string; name: string } | null;
  author: {
    id: bigint;
    email: string;
    firstName: string | null;
    lastName: string | null;
  } | null;
  _count: {
    comments: number;
    reports: number;
    likes: number;
  };
};

function mapForumTopic(topic: ForumTopicListRow, isLikedByCurrentUser = false) {
  const author = topic.author ?? {
    id: 0n,
    email: "Auteur inconnu",
    firstName: null,
    lastName: null,
  };

  return {
    id: topic.id.toString(),
    slug: topic.slug,
    title: topic.title,
    description: topic.description,
    excerpt: topic.description.length > 260 ? `${topic.description.slice(0, 260).trimEnd()}...` : topic.description,
    attachmentUrl: topic.attachmentUrl,
    attachmentFileName: topic.attachmentFileName,
    attachmentFileType: topic.attachmentFileType,
    createdBy: topic.createdBy.toString(),
    createdAt: topic.createdAt,
    updatedAt: topic.updatedAt,
    author: {
      id: author.id.toString(),
      email: author.email,
      firstName: author.firstName,
      lastName: author.lastName,
    },
    category: topic.category ? { slug: topic.category.slug, name: topic.category.name } : null,
    commentsCount: topic._count.comments,
    reportCount: topic._count.reports,
    likesCount: topic._count.likes,
    isLikedByCurrentUser,
  };
}

function buildUniqueSlug(baseTitle: string) {
  return makeForumSlug(baseTitle);
}

export async function GET(request: NextRequest) {
  try {
    const session = await getRequestSession(request);
    const userId = session ? parseIdToBigInt(session.sub) : null;

    const parsedQuery = listTopicsSchema.safeParse({
      q: request.nextUrl.searchParams.get("q") ?? undefined,
      limit: request.nextUrl.searchParams.get("limit") ?? undefined,
      skip: request.nextUrl.searchParams.get("skip") ?? undefined,
      categorySlug: request.nextUrl.searchParams.get("categorySlug") ?? undefined,
    });

    if (!parsedQuery.success) {
      return NextResponse.json(
        { error: "Recherche invalide.", details: parsedQuery.error.flatten() },
        { status: 400 },
      );
    }

    const query = parsedQuery.data.q;
    const limit = parsedQuery.data.limit ?? 25;
    const skip = parsedQuery.data.skip ?? 0;
    const categorySlug = parsedQuery.data.categorySlug;

    const where: Record<string, unknown> = {};
    if (query) {
      where["OR"] = [{ title: { contains: query } }, { description: { contains: query } }];
    }
    if (categorySlug) {
      where["category"] = { slug: categorySlug };
    }

    const total = await prisma.forumTopic.count({ where });

    const topics = await prisma.forumTopic.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip,
      take: limit,
      select: {
        id: true,
        slug: true,
        title: true,
        description: true,
        attachmentUrl: true,
        attachmentFileName: true,
        attachmentFileType: true,
        createdBy: true,
        createdAt: true,
        updatedAt: true,
        categoryId: true,
        category: {
          select: { slug: true, name: true },
        },
        _count: {
          select: { comments: true, reports: true, likes: true },
        },
      },
    });

    const authorIds = [...new Set(topics.map((topic) => topic.createdBy))];
    const authorById = new Map<string, { id: bigint; email: string; firstName: string | null; lastName: string | null }>();

    if (authorIds.length > 0) {
      try {
        const authors = await prisma.user.findMany({
          where: {
            id: {
              in: authorIds,
            },
          },
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        });

        for (const author of authors) {
          authorById.set(author.id.toString(), {
            id: author.id,
            email: author.email,
            firstName: author.firstName,
            lastName: author.lastName,
          });
        }
      } catch (error) {
        console.warn("[forum-topics] unable to load authors for topic list", {
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const likedTopicIds = new Set<string>();
    if (userId) {
      try {
        const likes = await prisma.forumTopicLike.findMany({
          where: {
            topicId: {
              in: topics.map((topic) => topic.id),
            },
            userId,
          },
          select: {
            topicId: true,
          },
        });

        for (const like of likes) {
          likedTopicIds.add(like.topicId.toString());
        }
      } catch (error) {
        console.warn("[forum-topics] unable to load likes for current user", {
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const mappedTopics = topics.map((topic) =>
      mapForumTopic(
        {
          ...topic,
          author: authorById.get(topic.createdBy.toString()) ?? null,
        },
        likedTopicIds.has(topic.id.toString()),
      ),
    );

    return NextResponse.json({
      topics: mappedTopics,
      total,
      skip,
      limit,
      query,
    });
  } catch (error) {
    const isDev = process.env.NODE_ENV !== "production";
    const normalizedError = error instanceof Error ? error.message : String(error);

    console.error("[forum-topics] list failed", {
      message: normalizedError,
    });

    return NextResponse.json(
      {
        error: "Impossible de charger les sujets du forum.",
        details: isDev
          ? { reason: normalizedError }
          : { reason: "Une erreur interne est survenue lors de la récupération des sujets." },
      },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canPostForumInteraction(session.role)) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  if (!canCreateForumTopic(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 });
  }

  const userId = parseIdToBigInt(session.sub);
  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const currentUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { forumBanned: true },
  });

  if (currentUser?.forumBanned) {
    return NextResponse.json({ error: "Ton compte ne peut plus publier sur le forum." }, { status: 403 });
  }

  const exposure = await assertTeacherExposure(userId, session.role);
  if (exposure) {
    return NextResponse.json({ error: exposure.error }, { status: exposure.status });
  }

  const parsedBody = createTopicSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  const body = parsedBody.data;
  if (!checkHoneypot(body.hp)) {
    return NextResponse.json({ error: "Détection anti-bot." }, { status: 400 });
  }

  const title = normalizeForumText(body.title);
  const description = normalizeForumText(body.description);
  const attachmentUrl = body.attachmentUrl?.trim() || null;
  const attachmentFileName = body.attachmentFileName?.trim() || null;
  const attachmentFileType = body.attachmentFileType || null;

  if (attachmentUrl) {
    if (!isPrivateResourceFileUrl(attachmentUrl)) {
      return NextResponse.json(
        { error: "Le fichier joint doit provenir de l'upload sécurisé." },
        { status: 400 },
      );
    }

    const inferredType = inferManagedResourceFileType(attachmentUrl);
    if (!inferredType || inferredType === "zip") {
      return NextResponse.json(
        { error: "Format de fichier non autorise pour le forum." },
        { status: 400 },
      );
    }

    if (attachmentFileType && attachmentFileType !== inferredType) {
      return NextResponse.json(
        { error: "Le type de fichier du sujet ne correspond pas a la piece jointe." },
        { status: 400 },
      );
    }

    if (!(await managedUploadOwnedBy(userId, attachmentUrl))) {
      return NextResponse.json({ error: FOREIGN_UPLOAD_MESSAGE }, { status: 403 });
    }
  } else if (attachmentFileName || attachmentFileType) {
    return NextResponse.json(
      { error: "La piece jointe est incomplete." },
      { status: 400 },
    );
  }

  const lastTopic = await prisma.forumTopic.findFirst({
    where: { createdBy: userId },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  if (lastTopic) {
    const delay = Date.now() - lastTopic.createdAt.getTime();
    if (delay < TOPIC_COOLDOWN) {
      return NextResponse.json(
        {
          error: `Trop rapide. Réessaie dans ${Math.ceil((TOPIC_COOLDOWN - delay) / 1000)} secondes.`,
          retryAfterSeconds: Math.ceil((TOPIC_COOLDOWN - delay) / 1000),
        },
        { status: 429 },
      );
    }
  }

  const ipAddress = getForumClientIp(request);
  const cooldown = checkIpCooldown("topic", ipAddress);
  if (!cooldown.allowed) {
    return NextResponse.json(
      { error: cooldown.message || "Trop de soumissions. Patiente un instant.", retryAfterMs: cooldown.retryAfterMs },
      { status: 429 },
    );
  }

  const topicQuota = await checkRateLimit({ action: "forum_topic", userId, ipAddress });
  if (!topicQuota.ok) {
    return NextResponse.json({ error: topicQuota.error }, { status: topicQuota.status });
  }

  const baseSlug = buildUniqueSlug(title);
  let finalSlug = baseSlug;
  let candidateSuffix = 1;

  while (await prisma.forumTopic.findUnique({ where: { slug: finalSlug } })) {
    finalSlug = `${baseSlug}-${candidateSuffix}`;
    candidateSuffix += 1;
  }

  try {
    let parsedCategoryId: bigint | undefined;
    if (body.categoryId) {
      try {
        parsedCategoryId = BigInt(body.categoryId);
      } catch {
        // ignore invalid category
      }
    }

    const created = await prisma.forumTopic.create({
      data: {
        title,
        description,
        slug: finalSlug,
        attachmentUrl,
        attachmentFileName,
        attachmentFileType: attachmentFileType === null ? undefined : attachmentFileType,
        createdBy: userId,
        categoryId: parsedCategoryId ?? null,
      },
      select: {
        id: true,
        slug: true,
        title: true,
        description: true,
        attachmentUrl: true,
        attachmentFileName: true,
        attachmentFileType: true,
        createdBy: true,
        createdAt: true,
        updatedAt: true,
        categoryId: true,
        category: {
          select: { slug: true, name: true },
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
          select: { comments: true, reports: true, likes: true },
        },
      },
    });

    touchIpCooldown("topic", ipAddress);
    await recordRateLimit(prisma, { action: "forum_topic", userId, ipAddress });
    return NextResponse.json(
      { topic: mapForumTopic(created, false), message: "Sujet publié avec succès." },
      { status: 201 },
    );
  } catch (error) {
    console.error("[forum-topics] create failed", {
      error: error instanceof Error ? error.message : String(error),
    });

    return NextResponse.json(
      {
        error: "Erreur serveur lors de la création du sujet.",
        details: { reason: "Une erreur interne est survenue. Réessaie dans quelques instants." },
      },
      { status: 500 },
    );
  }
}
