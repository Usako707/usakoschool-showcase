import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";

function isAdmin(role: string) {
  return role === "admin";
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getRequestSession(request);
  if (!session || !isAdmin(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }

  const { id } = await context.params;
  const subjectId = parseInt(id, 10);
  if (isNaN(subjectId)) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const subject = await prisma.packSubject.findUnique({
    where: { id: subjectId },
    select: { id: true, name: true },
  });

  if (!subject) {
    return NextResponse.json({ error: "Matière introuvable." }, { status: 404 });
  }

  await prisma.packSubject.delete({ where: { id: subjectId } });

  return NextResponse.json({ deleted: true, name: subject.name });
}
