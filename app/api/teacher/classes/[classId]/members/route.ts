import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { normalizeAvatarCode } from "@/lib/avatar";
import { prisma } from "@/lib/db";
import { mapDbAgeGroupToApi, parseIdToBigInt } from "@/lib/student-profiles";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const addMemberSchema = z.object({
  studentProfileId: z.string().regex(/^\d+$/),
});

function canAccessTeacherClasses(role: "teacher" | "parent" | "admin") {
  return role === "teacher" || role === "parent" || role === "admin";
}

function parseClassId(value: string): bigint | null {
  return parseIdToBigInt(value);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ classId: string }> },
) {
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

  const params = await context.params;
  const classId = parseClassId(params.classId);

  if (!classId) {
    return NextResponse.json({ error: "Identifiant classe invalide." }, { status: 400 });
  }

  const parsedBody = addMemberSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));

  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  const studentProfileId = parseIdToBigInt(parsedBody.data.studentProfileId);

  if (!studentProfileId) {
    return NextResponse.json({ error: "Identifiant profil invalide." }, { status: 400 });
  }

  const classroom = await prisma.classroom.findFirst({
    where: {
      id: classId,
      ownerUserId,
    },
    select: {
      id: true,
    },
  });

  if (!classroom) {
    return NextResponse.json({ error: "Classe introuvable." }, { status: 404 });
  }

  const profile = await prisma.studentProfile.findFirst({
    where: {
      id: studentProfileId,
      ownerUserId,
    },
    select: {
      id: true,
      displayName: true,
      avatarCode: true,
      ageGroup: true,
      grade: true,
    },
  });

  if (!profile) {
    return NextResponse.json({ error: "Profil enfant introuvable." }, { status: 404 });
  }

  const existing = await prisma.classroomMember.findUnique({
    where: {
      classroomId_studentProfileId: {
        classroomId: classroom.id,
        studentProfileId: profile.id,
      },
    },
    select: { id: true },
  });

  if (existing) {
    return NextResponse.json({ error: "Ce profil est déjà dans la classe." }, { status: 409 });
  }

  const { membership, membersCount } = await prisma.$transaction(
    async (transaction) => {
      const createdMembership = await transaction.classroomMember.create({
        data: {
          classroomId: classroom.id,
          studentProfileId: profile.id,
        },
        select: {
          id: true,
          assignedAt: true,
        },
      });

      const nextMembersCount = await transaction.classroomMember.count({
        where: {
          classroomId: classroom.id,
        },
      });

      return {
        membership: createdMembership,
        membersCount: nextMembersCount,
      };
    },
  );

  return NextResponse.json(
    {
      member: {
        id: membership.id.toString(),
        assignedAt: membership.assignedAt,
        studentProfile: {
          id: profile.id.toString(),
          displayName: profile.displayName,
          avatarCode: normalizeAvatarCode(profile.avatarCode),
          ageGroup: mapDbAgeGroupToApi(profile.ageGroup),
          grade: profile.grade,
        },
      },
      membersCount,
    },
    { status: 201 },
  );
}
