import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";
import { parseIdToBigInt } from "@/lib/student-profiles";

function canAccessTeacherClasses(role: "teacher" | "parent" | "admin") {
  return role === "teacher" || role === "parent" || role === "admin";
}

function parseClassId(value: string): bigint | null {
  return parseIdToBigInt(value);
}

function parseProfileId(value: string): bigint | null {
  return parseIdToBigInt(value);
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ classId: string; profileId: string }> },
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
  const profileId = parseProfileId(params.profileId);

  if (!classId) {
    return NextResponse.json({ error: "Identifiant classe invalide." }, { status: 400 });
  }

  if (!profileId) {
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

  const { deletedCount, membersCount } = await prisma.$transaction(
    async (transaction) => {
      const deletedMembership = await transaction.classroomMember.deleteMany({
        where: {
          classroomId: classroom.id,
          studentProfileId: profileId,
        },
      });

      if (deletedMembership.count === 0) {
        return {
          deletedCount: 0,
          membersCount: 0,
        };
      }

      const nextMembersCount = await transaction.classroomMember.count({
        where: {
          classroomId: classroom.id,
        },
      });

      return {
        deletedCount: deletedMembership.count,
        membersCount: nextMembersCount,
      };
    },
  );

  if (deletedCount === 0) {
    return NextResponse.json({ error: "Ce profil n'est pas inscrit dans cette classe." }, { status: 404 });
  }

  return NextResponse.json({
    removed: true,
    classId: classroom.id.toString(),
    profileId: profileId.toString(),
    membersCount,
  });
}
