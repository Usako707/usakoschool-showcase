import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { canModerateForumTopic, formatForumTextSnippet } from "@/lib/forum";
import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";

const listReportedTopicsSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  skip: z.coerce.number().int().min(0).optional(),
  q: z.string().trim().max(120).optional(),
  orderBy: z.enum(["created_desc", "created_asc", "reports_count_desc"]).optional(),
});

function resolveUserName(user: { firstName: string | null; lastName: string | null; email: string }) {
  const full = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  return full || user.email.split("@")[0] || "Membre";
}

function resolveDisplayName(topic: {
  id: string;
  slug: string;
  title: string;
  description: string;
  createdAt: string;
  commentsCount: number;
  reportsCount: number;
  categorySlug: string | null;
  author: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
  };
  reports: Array<{
    id: string;
    commentId: string | null;
    commentExcerpt: string | null;
    reason: string | null;
    createdAt: string;
    reporter: {
      id: string;
      email: string;
      firstName: string | null;
      lastName: string | null;
    };
  }>;
}) {
  return {
    ...topic,
    reportPreview: formatForumTextSnippet(
      topic.reports
        .map((report) => `${resolveUserName(report.reporter)}${report.reason ? `: ${report.reason}` : ""}`)
        .join(" · "),
      240,
    ),
  };
}

export async function GET(request: NextRequest) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canModerateForumTopic(session.role)) {
    return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }

  const parsedQuery = listReportedTopicsSchema.safeParse({
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
    skip: request.nextUrl.searchParams.get("skip") ?? undefined,
    q: request.nextUrl.searchParams.get("q") ?? undefined,
    orderBy: request.nextUrl.searchParams.get("orderBy") ?? undefined,
  });

  if (!parsedQuery.success) {
    return NextResponse.json(
      { error: "Requête invalide.", details: parsedQuery.error.flatten() },
      { status: 400 },
    );
  }

  const limit = parsedQuery.data.limit ?? 50;
  const skip = parsedQuery.data.skip ?? 0;
  const searchQuery = parsedQuery.data.q;
  const orderBy = parsedQuery.data.orderBy ?? "created_desc";
  const where: {
    reports: {
      some: Record<string, never>;
    };
    OR?: Array<{ title: { contains: string } } | { description: { contains: string } }>;
  } = {
    reports: { some: {} },
  };

  if (searchQuery) {
    where.OR = [
      { title: { contains: searchQuery } },
      { description: { contains: searchQuery } },
    ];
  }

  const orderByClause =
    orderBy === "created_asc"
      ? { createdAt: "asc" as const }
      : orderBy === "reports_count_desc"
        ? { _count: { reports: "desc" as const } }
        : { createdAt: "desc" as const };

  const total = await prisma.forumTopic.count({ where });

  const topics = await prisma.forumTopic.findMany({
    where,
    orderBy: orderByClause,
    skip,
    take: limit,
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      createdAt: true,
      author: {
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
        },
      },
      _count: {
        select: { comments: true, reports: true },
      },
      category: {
        select: { slug: true, name: true },
      },
      reports: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          commentId: true,
          reason: true,
          createdAt: true,
          comment: {
            select: { content: true },
          },
          reporter: {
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

  const payload = topics.map((topic) =>
    resolveDisplayName({
      id: topic.id.toString(),
      slug: topic.slug,
      title: topic.title,
      description: topic.description,
      createdAt: topic.createdAt.toString(),
      commentsCount: topic._count.comments,
      reportsCount: topic._count.reports,
      author: {
        id: topic.author.id.toString(),
        email: topic.author.email,
        firstName: topic.author.firstName,
        lastName: topic.author.lastName,
      },
      categorySlug: topic.category?.slug ?? null,
      reports: topic.reports.map((report) => ({
        id: report.id.toString(),
        commentId: report.commentId?.toString() ?? null,
        commentExcerpt: report.comment?.content
          ? formatForumTextSnippet(report.comment.content, 120)
          : null,
        reason: report.reason,
        createdAt: report.createdAt.toString(),
        reporter: {
          id: report.reporter.id.toString(),
          email: report.reporter.email,
          firstName: report.reporter.firstName,
          lastName: report.reporter.lastName,
        },
      })),
    }),
  );

  return NextResponse.json({
    topics: payload,
    total,
    skip,
    limit,
  });
}
