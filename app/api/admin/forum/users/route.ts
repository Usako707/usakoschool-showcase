import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

function isAdmin(role: string) {
  return role === "admin";
}

function resolveUserName(user: { firstName: string | null; lastName: string | null; email: string }) {
  const full = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  return full || user.email.split("@")[0] || "Membre";
}

const listUsersSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  skip: z.coerce.number().int().min(0).optional(),
  q: z.string().trim().max(120).optional(),
  filter: z.enum(["all", "banned", "moderated"]).optional(),
});

const patchUserSchema = z.object({
  forumBanned: z.boolean().optional(),
  resetModerationCount: z.boolean().optional(),
});

export async function GET(request: NextRequest) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!isAdmin(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }

  const parsed = listUsersSchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));

  if (!parsed.success) {
    return NextResponse.json({ error: "Paramètres invalides." }, { status: 400 });
  }

  const { limit = 50, skip = 0, q, filter = "all" } = parsed.data;

  const where: Record<string, unknown> = {
    OR: [
      { forumTopics: { some: {} } },
      { forumComments: { some: {} } },
      { forumBanned: true },
      { forumModerationCount: { gt: 0 } },
    ],
  };

  if (filter === "banned") {
    where["forumBanned"] = true;
    delete where["OR"];
  } else if (filter === "moderated") {
    where["forumModerationCount"] = { gt: 0 };
    delete where["OR"];
  }

  if (q) {
    const qWhere = {
      OR: [
        { email: { contains: q } },
        { firstName: { contains: q } },
        { lastName: { contains: q } },
      ],
    };

    if (where["OR"]) {
      where["AND"] = [{ OR: where["OR"] }, qWhere];
      delete where["OR"];
    } else {
      Object.assign(where, qWhere);
    }
  }

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: [{ forumModerationCount: "desc" }, { createdAt: "desc" }],
      skip,
      take: limit,
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        createdAt: true,
        forumBanned: true,
        forumModerationCount: true,
        _count: {
          select: {
            forumTopics: true,
            forumComments: true,
          },
        },
      },
    }),
    prisma.user.count({ where }),
  ]);

  return NextResponse.json({
    users: users.map((u) => ({
      id: u.id.toString(),
      email: u.email,
      displayName: resolveUserName(u),
      role: u.role,
      createdAt: u.createdAt,
      forumBanned: u.forumBanned,
      forumModerationCount: u.forumModerationCount,
      topicsCount: u._count.forumTopics,
      commentsCount: u._count.forumComments,
    })),
    total,
    skip,
    limit,
  });
}

export async function PATCH(request: NextRequest) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!isAdmin(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }

  const body = await readJsonOrNull(request, API_JSON_MAX_BYTES);
  const parsed = patchUserSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Corps de requête invalide." }, { status: 400 });
  }

  const { userId } = Object.fromEntries(request.nextUrl.searchParams);

  if (!userId) {
    return NextResponse.json({ error: "userId manquant." }, { status: 400 });
  }

  let userIdBigInt: bigint;
  try {
    userIdBigInt = BigInt(userId);
  } catch {
    return NextResponse.json({ error: "userId invalide." }, { status: 400 });
  }

  const updateData: { forumBanned?: boolean; forumModerationCount?: number } = {};

  if (parsed.data.forumBanned !== undefined) {
    updateData.forumBanned = parsed.data.forumBanned;
  }

  if (parsed.data.resetModerationCount === true) {
    updateData.forumModerationCount = 0;
  }

  if (Object.keys(updateData).length === 0) {
    return NextResponse.json({ error: "Aucune modification spécifiée." }, { status: 400 });
  }

  const user = await prisma.user.update({
    where: { id: userIdBigInt },
    data: updateData,
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      forumBanned: true,
      forumModerationCount: true,
    },
  });

  return NextResponse.json({
    user: {
      id: user.id.toString(),
      email: user.email,
      displayName: resolveUserName(user),
      forumBanned: user.forumBanned,
      forumModerationCount: user.forumModerationCount,
    },
  });
}
