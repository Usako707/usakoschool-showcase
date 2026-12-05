import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { normalizeAvatarCode } from "@/lib/avatar";
import { prisma } from "@/lib/db";
import { mapDbAgeGroupToApi, parseIdToBigInt } from "@/lib/student-profiles";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const createClassSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(255).optional(),
});

function canAccessTeacherClasses(role: "teacher" | "parent" | "admin") {
  return role === "teacher" || role === "parent" || role === "admin";
}

export async function GET(request: NextRequest) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canAccessTeacherClasses(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 });
  }

  const ownerUserId = parseIdToBigInt(session.sub);

  if (!ownerUserId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const classes = await prisma.classroom.findMany({
    where: {
      ownerUserId,
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      description: true,
      createdAt: true,
      updatedAt: true,
      members: {
        orderBy: [{ studentProfile: { displayName: "asc" } }, { assignedAt: "asc" }],
        select: {
          id: true,
          assignedAt: true,
          studentProfile: {
            select: {
              id: true,
              displayName: true,
              avatarCode: true,
              ageGroup: true,
              grade: true,
            },
          },
        },
      },
      _count: {
        select: {
          members: true,
        },
      },
    },
  });

  return NextResponse.json({
    classes: classes.map((classroom) => ({
      id: classroom.id.toString(),
      name: classroom.name,
      description: classroom.description,
      createdAt: classroom.createdAt,
      updatedAt: classroom.updatedAt,
      membersCount: classroom._count.members,
      members: classroom.members.map((member) => ({
        id: member.id.toString(),
        assignedAt: member.assignedAt,
        studentProfile: {
          id: member.studentProfile.id.toString(),
          displayName: member.studentProfile.displayName,
          avatarCode: normalizeAvatarCode(member.studentProfile.avatarCode),
          ageGroup: mapDbAgeGroupToApi(member.studentProfile.ageGroup),
          grade: member.studentProfile.grade,
        },
      })),
    })),
  });
}

export async function POST(request: NextRequest) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canAccessTeacherClasses(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 });
  }

  const ownerUserId = parseIdToBigInt(session.sub);

  if (!ownerUserId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const parsedBody = createClassSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));

  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  const name = parsedBody.data.name;
  const description = parsedBody.data.description?.trim() || null;

  const existing = await prisma.classroom.findFirst({
    where: {
      ownerUserId,
      name,
    },
    select: { id: true },
  });

  if (existing) {
    return NextResponse.json({ error: "Une classe avec ce nom existe déjà." }, { status: 409 });
  }

  const created = await prisma.classroom.create({
    data: {
      ownerUserId,
      name,
      description,
    },
    select: {
      id: true,
      name: true,
      description: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return NextResponse.json(
    {
      classroom: {
        id: created.id.toString(),
        name: created.name,
        description: created.description,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
        membersCount: 0,
        members: [],
      },
    },
    { status: 201 },
  );
}
