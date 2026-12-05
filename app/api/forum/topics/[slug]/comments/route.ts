import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import {
  canPostForumInteraction,
  checkHoneypot,
  checkIpCooldown,
  getForumClientIp,
  normalizeForumText,
  touchIpCooldown,
} from "@/lib/forum";
import { getRequestSession } from "@/lib/auth/request-session";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { prisma } from "@/lib/db";
import { checkRateLimit, recordRateLimit } from "@/lib/rate-limit";
import { assertTeacherExposure } from "@/lib/teacher-verification";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const addCommentSchema = z.object({
  content: z.string().trim().min(2).max(3000),
  hp: z.string().optional(),
});

const COMMENT_COOLDOWN = 8_000;
const COMMENT_REPEAT_WINDOW_MS = 45_000;

function normalizeComment(content: string) {
  return normalizeForumText(content);
}

function resolveSlug(raw: string) {
  return raw.trim().toLowerCase();
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canPostForumInteraction(session.role)) {
    return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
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

  const { slug } = await context.params;
  const normalizedSlug = resolveSlug(slug);

  if (!normalizedSlug) {
    return NextResponse.json({ error: "Sujet invalide." }, { status: 400 });
  }

  const parsedBody = addCommentSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));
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

  const content = normalizeComment(body.content);

  const topic = await prisma.forumTopic.findUnique({
    where: { slug: normalizedSlug },
    select: { id: true, createdBy: true },
  });

  if (!topic) {
    return NextResponse.json({ error: "Sujet introuvable." }, { status: 404 });
  }

  const recentComment = await prisma.forumComment.findFirst({
    where: {
      topicId: topic.id,
      createdBy: userId,
      createdAt: {
        gte: new Date(Date.now() - COMMENT_REPEAT_WINDOW_MS),
      },
    },
    orderBy: { createdAt: "desc" },
    select: { content: true, createdAt: true },
  });

  if (recentComment && recentComment.content === content) {
    return NextResponse.json(
      { error: "Ton commentaire semble identique à ton dernier message." },
      { status: 409 },
    );
  }

  const lastComment = await prisma.forumComment.findFirst({
    where: { createdBy: userId },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  if (lastComment) {
    const elapsed = Date.now() - lastComment.createdAt.getTime();
    if (elapsed < COMMENT_COOLDOWN) {
      return NextResponse.json(
        {
          error: `Patiente ${Math.ceil((COMMENT_COOLDOWN - elapsed) / 1000)} seconde(s).`,
          retryAfterSeconds: Math.ceil((COMMENT_COOLDOWN - elapsed) / 1000),
        },
        { status: 429 },
      );
    }
  }

  const ipAddress = getForumClientIp(request);
  const cooldown = checkIpCooldown("comment", ipAddress);
  if (!cooldown.allowed) {
    return NextResponse.json({ error: cooldown.message, retryAfterMs: cooldown.retryAfterMs }, { status: 429 });
  }

  const commentQuota = await checkRateLimit({ action: "forum_comment", userId, ipAddress });
  if (!commentQuota.ok) {
    return NextResponse.json({ error: commentQuota.error }, { status: commentQuota.status });
  }

  const created = await prisma.forumComment.create({
    data: {
      topicId: topic.id,
      content,
      createdBy: userId,
    },
    select: {
      id: true,
      content: true,
      createdAt: true,
      createdBy: true,
      topic: {
        select: { slug: true },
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
  });

  touchIpCooldown("comment", ipAddress);
  await recordRateLimit(prisma, { action: "forum_comment", userId, ipAddress });

  return NextResponse.json(
    {
      comment: {
        id: created.id.toString(),
        content: created.content,
        createdAt: created.createdAt,
        likesCount: 0,
        isLikedByCurrentUser: false,
        author: {
          id: created.createdBy.toString(),
          email: created.author.email,
          firstName: created.author.firstName,
          lastName: created.author.lastName,
          displayName:
            `${created.author.firstName ?? ""} ${created.author.lastName ?? ""}`.trim() ||
            created.author.email.split("@")[0],
        },
      },
      topicSlug: created.topic.slug,
      created: true,
    },
    { status: 201 },
  );
}
