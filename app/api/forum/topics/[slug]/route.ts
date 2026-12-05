import { unlink } from "node:fs/promises";

import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { resolveManagedResourcePath } from "@/lib/resource-file-storage";
import { prisma } from "@/lib/db";
import { releaseStoredUpload } from "@/lib/upload-quota-store";

type ForumTopicResponse = {
  id: string;
  slug: string;
  title: string;
  description: string;
  hasAttachment: boolean;
  attachmentFileName: string | null;
  attachmentFileType: "pdf" | "zip" | "image" | null;
  createdAt: Date;
  updatedAt: Date;
  author: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
  };
  commentsCount: number;
  reportsCount: number;
  likesCount: number;
  isLikedByCurrentUser: boolean;
};

type ForumCommentResponse = {
  id: string;
  content: string;
  createdAt: Date;
  likesCount: number;
  isLikedByCurrentUser: boolean;
  author: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
  };
};

function resolveTopicSlug(raw: string): string {
  return raw.trim().toLowerCase();
}

function normalizeUserName(author: { firstName: string | null; lastName: string | null; email: string }) {
  const names = [author.firstName, author.lastName].filter(Boolean).map((name) => name?.trim()).filter(Boolean);
  if (names.length > 0) {
    return names.join(" ");
  }

  return author.email.split("@")[0] ?? "Anonyme";
}

function mapTopic(
  topic: {
  id: bigint;
  slug: string;
  title: string;
  description: string;
  attachmentUrl: string | null;
  attachmentFileName: string | null;
  attachmentFileType: "pdf" | "zip" | "image" | null;
  createdAt: Date;
  updatedAt: Date;
  createdBy: bigint;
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
  comments: Array<{
    id: bigint;
    content: string;
    createdAt: Date;
    createdBy: bigint;
    _count: {
      likes: number;
    };
    author: {
      id: bigint;
      email: string;
      firstName: string | null;
      lastName: string | null;
    } | null;
  }>;
  isLikedByCurrentUser?: boolean;
  commentLikedIds?: Set<string>;
}): { topic: ForumTopicResponse; comments: ForumCommentResponse[] } {
  return {
    topic: {
      id: topic.id.toString(),
      slug: topic.slug,
      title: topic.title,
      description: topic.description,
      hasAttachment: topic.attachmentUrl !== null,
      attachmentFileName: topic.attachmentFileName,
      attachmentFileType: topic.attachmentFileType,
      createdAt: topic.createdAt,
      updatedAt: topic.updatedAt,
      author: {
        id: topic.author?.id.toString() ?? "0",
        email: topic.author?.email ?? "Auteur inconnu",
        firstName: topic.author?.firstName ?? null,
        lastName: topic.author?.lastName ?? null,
      },
      commentsCount: topic._count.comments,
      reportsCount: topic._count.reports,
      likesCount: topic._count.likes,
      isLikedByCurrentUser: topic.isLikedByCurrentUser ?? false,
    },
    comments: topic.comments.map((comment) => ({
      id: comment.id.toString(),
      content: comment.content,
      createdAt: comment.createdAt,
      likesCount: comment._count.likes,
      isLikedByCurrentUser: topic.commentLikedIds?.has(comment.id.toString()) ?? false,
      author: {
        id: comment.createdBy.toString(),
        email: comment.author?.email ?? "Auteur inconnu",
        firstName: comment.author?.firstName ?? null,
        lastName: comment.author?.lastName ?? null,
      },
    })),
  };
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const session = await getRequestSession(request);
  const userId = session ? parseIdToBigInt(session.sub) : null;

  const { slug } = await context.params;

  const normalizedSlug = resolveTopicSlug(slug);
  if (!normalizedSlug) {
    return NextResponse.json({ error: "Sujet invalide." }, { status: 400 });
  }

  const topic = await prisma.forumTopic.findUnique({
    where: { slug: normalizedSlug },
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      attachmentUrl: true,
      attachmentFileName: true,
      attachmentFileType: true,
      createdAt: true,
      updatedAt: true,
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
        select: {
          comments: true,
          reports: true,
          likes: true,
        },
      },
      comments: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          content: true,
          createdAt: true,
          createdBy: true,
          _count: {
            select: {
              likes: true,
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
        },
      },
    },
  });

  if (!topic) {
    return NextResponse.json({ error: "Sujet introuvable." }, { status: 404 });
  }

  let isLikedByCurrentUser = false;
  const commentLikedIds = new Set<string>();

  if (userId) {
    const [topicLike, commentLikes] = await Promise.all([
      prisma.forumTopicLike.findFirst({
        where: {
          topicId: topic.id,
          userId,
        },
        select: { id: true },
      }),
      topic.comments.length > 0
        ? prisma.forumCommentLike.findMany({
            where: {
              commentId: {
                in: topic.comments.map((comment) => comment.id),
              },
              userId,
            },
            select: { commentId: true },
          })
        : Promise.resolve([] as Array<{ commentId: bigint }>),
    ]);

    isLikedByCurrentUser = Boolean(topicLike);

    for (const commentLike of commentLikes) {
      commentLikedIds.add(commentLike.commentId.toString());
    }
  }

  const payload = mapTopic({
    ...topic,
    isLikedByCurrentUser,
    commentLikedIds,
  });

  return NextResponse.json({
    topic: {
      ...payload.topic,
      author: {
        ...payload.topic.author,
        displayName: normalizeUserName(topic.author ?? { email: "Auteur inconnu", firstName: null, lastName: null }),
      },
    },
    comments: payload.comments.map((comment) => ({
      ...comment,
      author: {
        ...comment.author,
        displayName: normalizeUserName({
          firstName: comment.author.firstName,
          lastName: comment.author.lastName,
          email: comment.author.email,
        }),
      },
    })),
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!["teacher", "admin"].includes(session.role)) {
    return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }

  const userId = parseIdToBigInt(session.sub);
  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const { slug } = await context.params;
  const normalizedSlug = resolveTopicSlug(slug);

  if (!normalizedSlug) {
    return NextResponse.json({ error: "Sujet invalide." }, { status: 400 });
  }

  const existing = await prisma.forumTopic.findUnique({
    where: { slug: normalizedSlug },
    select: {
      id: true,
      createdBy: true,
      attachmentUrl: true,
    },
  });

  if (!existing) {
    return NextResponse.json({ error: "Sujet introuvable." }, { status: 404 });
  }

  if (session.role !== "admin" && existing.createdBy !== userId) {
    return NextResponse.json({ error: "Action non autorisée." }, { status: 403 });
  }

  const isModerationAction = session.role === "admin" && existing.createdBy !== userId;

  await prisma.$transaction(async (tx) => {
    await tx.forumTopic.delete({ where: { id: existing.id } });

    if (isModerationAction) {
      await tx.user.update({
        where: { id: existing.createdBy },
        data: { forumModerationCount: { increment: 1 } },
      });
    }
  });

  if (existing.attachmentUrl) {
    const filePath = resolveManagedResourcePath(existing.attachmentUrl);
    if (filePath) {
      let removed = false;
      try {
        await unlink(filePath);
        removed = true;
      } catch (error) {
        removed = (error as NodeJS.ErrnoException).code === "ENOENT";
      }
      if (removed) {
        await releaseStoredUpload(existing.attachmentUrl).catch(() => {});
      }
    }
  }

  return NextResponse.json({ deleted: true, slug: normalizedSlug });
}
