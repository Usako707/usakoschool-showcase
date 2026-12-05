import { NextRequest, NextResponse } from "next/server";

import { canModerateForumTopic } from "@/lib/forum";
import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";

function resolveSlug(raw: string) {
  return raw.trim().toLowerCase();
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canModerateForumTopic(session.role)) {
    return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }

  const { slug } = await context.params;
  const normalizedSlug = resolveSlug(slug);

  if (!normalizedSlug) {
    return NextResponse.json({ error: "Sujet invalide." }, { status: 400 });
  }

  const topic = await prisma.forumTopic.findUnique({
    where: { slug: normalizedSlug },
    select: { id: true, title: true },
  });

  if (!topic) {
    return NextResponse.json({ error: "Sujet introuvable." }, { status: 404 });
  }

  const result = await prisma.forumReport.deleteMany({
    where: {
      topicId: topic.id,
    },
  });

  return NextResponse.json({
    deleted: result.count,
    slug: normalizedSlug,
    title: topic.title,
    message: result.count > 0 ? "Signalements supprimés." : "Aucun signalement à supprimer.",
  });
}
