import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

function isAdmin(role: string) {
  return role === "admin";
}

const createSubjectSchema = z.object({
  name: z.string().trim().min(1).max(120),
});

export async function GET(request: NextRequest) {
  const session = await getRequestSession(request);
  if (!session || !isAdmin(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }

  const subjects = await prisma.packSubject.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, createdAt: true },
  });

  return NextResponse.json({ subjects });
}

export async function POST(request: NextRequest) {
  const session = await getRequestSession(request);
  if (!session || !isAdmin(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }

  const body = await readJsonOrNull(request, API_JSON_MAX_BYTES);
  const parsed = createSubjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides." }, { status: 400 });
  }

  const existing = await prisma.packSubject.findUnique({
    where: { name: parsed.data.name },
    select: { id: true },
  });
  if (existing) {
    return NextResponse.json({ error: "Cette matière existe déjà." }, { status: 409 });
  }

  const subject = await prisma.packSubject.create({
    data: { name: parsed.data.name },
    select: { id: true, name: true, createdAt: true },
  });

  return NextResponse.json({ subject }, { status: 201 });
}
