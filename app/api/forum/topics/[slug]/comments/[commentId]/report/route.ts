import { NextRequest, NextResponse } from "next/server";

import {
  canPostForumInteraction,
  checkHoneypot,
  checkIpCooldown,
  getForumClientIp,
  touchIpCooldown,
} from "@/lib/forum";
import { getRequestSession } from "@/lib/auth/request-session";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { prisma } from "@/lib/db";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string; commentId: string }> },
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

  const body = ((await readJsonOrNull(request, API_JSON_MAX_BYTES)) ?? {}) as {
    hp?: string;
    reason?: string;
  };
  if (!checkHoneypot(body.hp)) {
    return NextResponse.json({ error: "Détection anti-bot." }, { status: 400 });
  }

  const { slug, commentId } = await context.params;
  const normalizedSlug = slug.trim().toLowerCase();

  let commentBigInt: bigint;
  try {
    commentBigInt = BigInt(commentId);
  } catch {
    return NextResponse.json({ error: "Commentaire invalide." }, { status: 400 });
  }

  const topic = await prisma.forumTopic.findUnique({
    where: { slug: normalizedSlug },
    select: { id: true },
  });

  if (!topic) {
    return NextResponse.json({ error: "Sujet introuvable." }, { status: 404 });
  }

  const comment = await prisma.forumComment.findUnique({
    where: { id: commentBigInt },
    select: { id: true, createdBy: true },
  });

  if (!comment || comment.createdBy === userId) {
    return NextResponse.json(
      { error: comment ? "Tu ne peux pas signaler ton propre commentaire." : "Commentaire introuvable." },
      { status: comment ? 403 : 404 },
    );
  }

  const ipAddress = getForumClientIp(request);
  const cooldown = checkIpCooldown("report", ipAddress);
  if (!cooldown.allowed) {
    return NextResponse.json({ error: cooldown.message }, { status: 429 });
  }

  const existing = await prisma.forumReport.findFirst({
    where: { commentId: commentBigInt, reporterId: userId },
    select: { id: true },
  });

  if (existing) {
    return NextResponse.json({ error: "Tu as déjà signalé ce commentaire." }, { status: 409 });
  }

  const reason = body.reason?.trim().slice(0, 280) || null;

  await prisma.forumReport.create({
    data: {
      topicId: topic.id,
      commentId: commentBigInt,
      reporterId: userId,
      reason,
    },
  });

  touchIpCooldown("report", ipAddress);
  return NextResponse.json({ message: "Commentaire signalé." }, { status: 201 });
}
