import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

function isAdmin(role: string) {
  return role === "admin";
}

function excerpt(text: string, max = 120) {
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

const patchSchema = z.object({
  adminNote: z.string().max(2000).nullable(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ userId: string }> },
) {
  const session = await getRequestSession(request);
  if (!session || !isAdmin(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }

  const { userId } = await context.params;
  let userIdBigInt: bigint;
  try {
    userIdBigInt = BigInt(userId);
  } catch {
    return NextResponse.json({ error: "userId invalide." }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { id: userIdBigInt },
    select: { id: true, adminNote: true },
  });

  if (!user) {
    return NextResponse.json({ error: "Utilisateur introuvable." }, { status: 404 });
  }

  const reports = await prisma.forumReport.findMany({
    where: {
      OR: [
        { topic: { createdBy: userIdBigInt } },
        { comment: { createdBy: userIdBigInt } },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      commentId: true,
      reason: true,
      createdAt: true,
      topic: {
        select: {
          slug: true,
          title: true,
          category: { select: { slug: true } },
        },
      },
      comment: {
        select: { content: true },
      },
      reporter: {
        select: { email: true, firstName: true, lastName: true },
      },
    },
  });

  return NextResponse.json({
    adminNote: user.adminNote ?? null,
    reports: reports.map((r) => {
      const reporterName = [r.reporter.firstName, r.reporter.lastName].filter(Boolean).join(" ").trim()
        || r.reporter.email.split("@")[0];
      return {
        id: r.id.toString(),
        isComment: r.commentId !== null,
        contentExcerpt: r.commentId
          ? (r.comment?.content ? excerpt(r.comment.content) : "Commentaire supprimé")
          : r.topic.title,
        topicUrl: r.topic.category?.slug
          ? `/forum/${r.topic.category.slug}/${r.topic.slug}`
          : null,
        reason: r.reason ?? null,
        reporterName,
        createdAt: r.createdAt,
      };
    }),
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ userId: string }> },
) {
  const session = await getRequestSession(request);
  if (!session || !isAdmin(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }

  const { userId } = await context.params;
  let userIdBigInt: bigint;
  try {
    userIdBigInt = BigInt(userId);
  } catch {
    return NextResponse.json({ error: "userId invalide." }, { status: 400 });
  }

  const body = await readJsonOrNull(request, API_JSON_MAX_BYTES);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides." }, { status: 400 });
  }

  await prisma.user.update({
    where: { id: userIdBigInt },
    data: { adminNote: parsed.data.adminNote },
  });

  return NextResponse.json({ saved: true });
}
