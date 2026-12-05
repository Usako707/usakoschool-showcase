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

async function toggleTopicLike(
  request: NextRequest,
  topicSlug: string,
  sessionSub: string,
): Promise<NextResponse> {
  const userId = parseIdToBigInt(sessionSub);
  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const normalizedSlug = resolveSlug(topicSlug);
  if (!normalizedSlug) {
    return NextResponse.json({ error: "Sujet invalide." }, { status: 400 });
  }

  const topic = await prisma.forumTopic.findUnique({
    where: { slug: normalizedSlug },
    select: { id: true },
  });

  if (!topic) {
    return NextResponse.json({ error: "Sujet introuvable." }, { status: 404 });
  }

  const ipAddress = getForumClientIp(request);
  const cooldown = checkIpCooldown("like", ipAddress);
  if (!cooldown.allowed) {
    return NextResponse.json({ error: cooldown.message ?? "Trop d'actions." }, { status: 429 });
  }

  const likeMethod = request.method === "DELETE" ? "unlike" : "like";
  if (likeMethod === "like") {
    const existing = await prisma.forumTopicLike.findFirst({
      where: { topicId: topic.id, userId },
      select: { id: true },
    });

    if (existing) {
      return NextResponse.json({ error: "Tu as déjà aimé ce sujet." }, { status: 409 });
    }

    await prisma.forumTopicLike.create({
      data: {
        topicId: topic.id,
        userId,
      },
    });

    const likesCount = await prisma.forumTopicLike.count({
      where: { topicId: topic.id },
    });

    touchIpCooldown("like", ipAddress);
    return NextResponse.json({ liked: true, likesCount, message: "Sujet aimé." });
  }

  const removed = await prisma.forumTopicLike.deleteMany({
    where: {
      topicId: topic.id,
      userId,
    },
  });

  if (removed.count === 0) {
    const likesCount = await prisma.forumTopicLike.count({ where: { topicId: topic.id } });
    return NextResponse.json({ liked: false, likesCount, message: "Sujet non aimé." });
  }

  const likesCount = await prisma.forumTopicLike.count({ where: { topicId: topic.id } });
  touchIpCooldown("like", ipAddress);
  return NextResponse.json({ liked: false, likesCount, message: "Ton like a été retiré." });
}

export async function POST(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canPostForumInteraction(session.role)) {
    return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }

  const { slug } = await context.params;

  return toggleTopicLike(request, slug, session.sub);
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canPostForumInteraction(session.role)) {
    return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }

  const { slug } = await context.params;

  return toggleTopicLike(request, slug, session.sub);
}
