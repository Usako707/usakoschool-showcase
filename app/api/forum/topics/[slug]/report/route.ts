import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import {
  canPostForumInteraction,
  checkIpCooldown,
  checkHoneypot,
  getForumClientIp,
  normalizeForumText,
  touchIpCooldown,
} from "@/lib/forum";
import { getRequestSession } from "@/lib/auth/request-session";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { prisma } from "@/lib/db";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const reportSchema = z.object({
  reason: z.string().trim().min(3).max(280).optional(),
  hp: z.string().optional(),
});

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

  const { slug } = await context.params;
  const normalizedSlug = resolveSlug(slug);

  if (!normalizedSlug) {
    return NextResponse.json({ error: "Sujet invalide." }, { status: 400 });
  }

  const parsedBody = reportSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));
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

  const topic = await prisma.forumTopic.findUnique({
    where: { slug: normalizedSlug },
    select: { id: true },
  });

  if (!topic) {
    return NextResponse.json({ error: "Sujet introuvable." }, { status: 404 });
  }

  const ipAddress = getForumClientIp(request);
  const cooldown = checkIpCooldown("report", ipAddress);
  if (!cooldown.allowed) {
    return NextResponse.json({ error: cooldown.message, retryAfterMs: cooldown.retryAfterMs }, { status: 429 });
  }

  const existingReport = await prisma.forumReport.findFirst({
    where: {
      topicId: topic.id,
      reporterId: userId,
    },
    select: { id: true },
  });

  if (existingReport) {
    return NextResponse.json(
      { error: "Tu as déjà signalé ce sujet." },
      { status: 409 },
    );
  }

  const reason = body.reason ? normalizeForumText(body.reason) : null;

  const created = await prisma.forumReport.create({
    data: {
      topicId: topic.id,
      reporterId: userId,
      reason: reason || null,
    },
    select: {
      id: true,
      createdAt: true,
      topic: {
        select: {
          slug: true,
          title: true,
        },
      },
    },
  });

  touchIpCooldown("report", ipAddress);
  return NextResponse.json(
    {
      report: {
        id: created.id.toString(),
        createdAt: created.createdAt,
        topic: {
          slug: created.topic.slug,
          title: created.topic.title,
        },
      },
      message: "Sujet signalé.",
    },
    { status: 201 },
  );
}
