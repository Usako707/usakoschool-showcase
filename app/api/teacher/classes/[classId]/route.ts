import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { prisma } from "@/lib/db";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const updateClassSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(255).nullable().optional(),
}).refine(
  (value) => value.name !== undefined || value.description !== undefined,
  { message: "Aucune modification fournie." },
);

function canAccessTeacherClasses(role: "teacher" | "parent" | "admin") {
  return role === "teacher" || role === "parent" || role === "admin";
}

function parseClassId(value: string): bigint | null {
  return parseIdToBigInt(value);
}

export async function PATCH(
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

  const parsedBody = updateClassSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));

  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  const current = await prisma.classroom.findFirst({
    where: {
      id: classId,
      ownerUserId,
    },
    select: {
      id: true,
      name: true,
      description: true,
    },
  });

  if (!current) {
    return NextResponse.json({ error: "Classe introuvable." }, { status: 404 });
  }

  const nextName = parsedBody.data.name ?? current.name;
  const nextDescription =
    parsedBody.data.description === undefined
      ? current.description
      : parsedBody.data.description?.trim() || null;

  if (nextName !== current.name) {
    const duplicate = await prisma.classroom.findFirst({
      where: {
        ownerUserId,
        name: nextName,
        id: { not: current.id },
      },
      select: { id: true },
    });

    if (duplicate) {
      return NextResponse.json({ error: "Une classe avec ce nom existe déjà." }, { status: 409 });
    }
  }

  const updated = await prisma.classroom.update({
    where: { id: current.id },
    data: {
      name: nextName,
      description: nextDescription,
    },
    select: {
      id: true,
      name: true,
      description: true,
      createdAt: true,
      updatedAt: true,
      _count: {
        select: {
          members: true,
        },
      },
    },
  });

  return NextResponse.json({
    classroom: {
      id: updated.id.toString(),
      name: updated.name,
      description: updated.description,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
      membersCount: updated._count.members,
    },
  });
}

export async function DELETE(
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

  const classroom = await prisma.classroom.findFirst({
    where: {
      id: classId,
      ownerUserId,
    },
    select: {
      id: true,
      name: true,
    },
  });

  if (!classroom) {
    return NextResponse.json({ error: "Classe introuvable." }, { status: 404 });
  }

  await prisma.classroom.delete({
    where: {
      id: classroom.id,
    },
  });

  return NextResponse.json({
    deleted: true,
    classId: classroom.id.toString(),
    name: classroom.name,
  });
}
