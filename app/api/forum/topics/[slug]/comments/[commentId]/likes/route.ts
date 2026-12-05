import { NextRequest, NextResponse } from "next/server";

import {
  canPostForumInteraction,
  checkIpCooldown,
  getForumClientIp,
  touchIpCooldown,
} from "@/lib/forum";
import { getRequestSession } from "@/lib/auth/request-session";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { prisma } from "@/lib/db";

function resolveSlug(raw: string) {
  return raw.trim().toLowerCase();
}

async function toggleCommentLike(
  request: NextRequest,
  slug: string,
  commentIdRaw: string,
  sessionSub: string,
): Promise<NextResponse> {
  const userId = parseIdToBigInt(sessionSub);
  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const normalizedSlug = resolveSlug(slug);
  const commentId = parseIdToBigInt(commentIdRaw);

  if (!normalizedSlug || !commentId) {
    return NextResponse.json({ error: "Paramètres invalides." }, { status: 400 });
  }

  const topic = await prisma.forumTopic.findUnique({
    where: { slug: normalizedSlug },
    select: { id: true },
  });

  if (!topic) {
    return NextResponse.json({ error: "Sujet introuvable." }, { status: 404 });
  }

  const comment = await prisma.forumComment.findFirst({
    where: {
      id: commentId,
      topicId: topic.id,
    },
    select: { id: true },
  });

  if (!comment) {
    return NextResponse.json({ error: "Commentaire introuvable." }, { status: 404 });
  }

  const ipAddress = getForumClientIp(request);
  const cooldown = checkIpCooldown("like", ipAddress);
  if (!cooldown.allowed) {
    return NextResponse.json({ error: cooldown.message ?? "Trop d'actions." }, { status: 429 });
  }

  if (request.method === "POST") {
    const existing = await prisma.forumCommentLike.findFirst({
      where: {
        commentId,
        userId,
      },
      select: { id: true },
    });

    if (existing) {
      return NextResponse.json({ error: "Tu as déjà aimé ce commentaire." }, { status: 409 });
    }

    await prisma.forumCommentLike.create({
      data: {
        commentId,
        userId,
      },
    });

    const likesCount = await prisma.forumCommentLike.count({
      where: { commentId },
    });

    touchIpCooldown("like", ipAddress);
    return NextResponse.json({ liked: true, likesCount, message: "Commentaire aimé." });
  }

  const removed = await prisma.forumCommentLike.deleteMany({
    where: {
      commentId,
      userId,
    },
  });

  if (removed.count === 0) {
    const likesCount = await prisma.forumCommentLike.count({ where: { commentId } });
    return NextResponse.json({ liked: false, likesCount, message: "Commentaire non aimé." });
  }

  const likesCount = await prisma.forumCommentLike.count({ where: { commentId } });
  touchIpCooldown("like", ipAddress);
  return NextResponse.json({ liked: false, likesCount, message: "Ton like a été retiré." });
}

export async function POST(request: NextRequest, context: { params: Promise<{ slug: string; commentId: string }> }) {
  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canPostForumInteraction(session.role)) {
    return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }

  const { slug, commentId } = await context.params;
  return toggleCommentLike(request, slug, commentId, session.sub);
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ slug: string; commentId: string }> }) {
  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canPostForumInteraction(session.role)) {
    return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }

  const { slug, commentId } = await context.params;
  return toggleCommentLike(request, slug, commentId, session.sub);
}
