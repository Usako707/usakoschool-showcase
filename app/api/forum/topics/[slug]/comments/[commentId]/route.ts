import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { canPostForumInteraction } from "@/lib/forum";
import { prisma } from "@/lib/db";

export async function DELETE(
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

  const { commentId } = await context.params;
  let commentBigInt: bigint;
  try {
    commentBigInt = BigInt(commentId);
  } catch {
    return NextResponse.json({ error: "Commentaire invalide." }, { status: 400 });
  }

  const comment = await prisma.forumComment.findUnique({
    where: { id: commentBigInt },
    select: { id: true, createdBy: true },
  });

  if (!comment) {
    return NextResponse.json({ error: "Commentaire introuvable." }, { status: 404 });
  }

  if (session.role !== "admin" && comment.createdBy !== userId) {
    return NextResponse.json({ error: "Action non autorisée." }, { status: 403 });
  }

  const isModerationAction = session.role === "admin" && comment.createdBy !== userId;

  await prisma.$transaction(async (tx) => {
    await tx.forumComment.delete({ where: { id: commentBigInt } });

    if (isModerationAction) {
      await tx.user.update({
        where: { id: comment.createdBy },
        data: { forumModerationCount: { increment: 1 } },
      });
    }
  });

  return NextResponse.json({ deleted: true });
}
