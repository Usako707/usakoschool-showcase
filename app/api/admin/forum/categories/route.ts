import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";
import { makeForumSlug } from "@/lib/forum";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

function isAdmin(role: string) {
  return role === "admin";
}

const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(255).optional().nullable(),
  sortOrder: z.number().int().optional(),
});

const updateCategorySchema = z.object({
  id: z.string(),
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(255).optional().nullable(),
  sortOrder: z.number().int().optional(),
});

export async function GET(request: NextRequest) {
  // Public: anyone can list categories (needed for topic creation form)
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const adminOnly = params.adminOnly === "true";

  if (adminOnly) {
    const session = await getRequestSession(request);
    if (!session || !isAdmin(session.role)) {
      return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
    }
  }

  const categories = await prisma.forumCategory.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      slug: true,
      name: true,
      description: true,
      sortOrder: true,
      _count: { select: { topics: true } },
    },
  });

  return NextResponse.json({
    categories: categories.map((c) => ({
      id: c.id.toString(),
      slug: c.slug,
      name: c.name,
      description: c.description,
      sortOrder: c.sortOrder,
      topicsCount: c._count.topics,
    })),
  });
}

export async function POST(request: NextRequest) {
  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }
  if (!isAdmin(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }

  const body = await readJsonOrNull(request, API_JSON_MAX_BYTES);
  const parsed = createCategorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides.", details: parsed.error.flatten() }, { status: 400 });
  }

  const { name, description, sortOrder } = parsed.data;
  const slug = makeForumSlug(name);

  const existing = await prisma.forumCategory.findUnique({ where: { slug } });
  if (existing) {
    return NextResponse.json({ error: "Une catégorie avec ce nom existe déjà." }, { status: 409 });
  }

  const category = await prisma.forumCategory.create({
    data: {
      slug,
      name,
      description: description ?? null,
      sortOrder: sortOrder ?? 0,
    },
    select: { id: true, slug: true, name: true, description: true, sortOrder: true },
  });

  return NextResponse.json({
    category: { ...category, id: category.id.toString() },
  }, { status: 201 });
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
  const parsed = updateCategorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides." }, { status: 400 });
  }

  const { id, name, description, sortOrder } = parsed.data;
  let categoryId: bigint;
  try {
    categoryId = BigInt(id);
  } catch {
    return NextResponse.json({ error: "ID invalide." }, { status: 400 });
  }

  const updateData: Record<string, unknown> = {};
  if (name !== undefined) {
    updateData.name = name;
    updateData.slug = makeForumSlug(name);
  }
  if (description !== undefined) {
    updateData.description = description;
  }
  if (sortOrder !== undefined) {
    updateData.sortOrder = sortOrder;
  }

  if (Object.keys(updateData).length === 0) {
    return NextResponse.json({ error: "Aucune modification." }, { status: 400 });
  }

  const category = await prisma.forumCategory.update({
    where: { id: categoryId },
    data: updateData,
    select: { id: true, slug: true, name: true, description: true, sortOrder: true },
  });

  return NextResponse.json({
    category: { ...category, id: category.id.toString() },
  });
}

export async function DELETE(request: NextRequest) {
  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }
  if (!isAdmin(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }

  const categoryId = request.nextUrl.searchParams.get("id");
  if (!categoryId) {
    return NextResponse.json({ error: "ID manquant." }, { status: 400 });
  }

  let id: bigint;
  try {
    id = BigInt(categoryId);
  } catch {
    return NextResponse.json({ error: "ID invalide." }, { status: 400 });
  }

  await prisma.forumCategory.delete({ where: { id } });

  return NextResponse.json({ deleted: true });
}
