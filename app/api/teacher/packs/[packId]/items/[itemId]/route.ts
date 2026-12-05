import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { runPackMutation } from "@/lib/packs/catalogue-fork";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const updateItemSchema = z.object({
  label: z.string().trim().min(1).max(120).optional(),
  phonetic: z.string().trim().max(120).optional().nullable(),
  hint: z.string().trim().max(255).optional().nullable(),
  sortOrder: z.number().int().min(0).max(2000).optional(),
});

function canAccessTeacherPacks(role: "teacher" | "parent" | "admin") {
  return role === "teacher" || role === "parent" || role === "admin";
}

async function readMutationIds(
  request: NextRequest,
  context: { params: Promise<{ packId: string; itemId: string }> },
) {
  const session = await getRequestSession(request);

  if (!session) {
    return { error: NextResponse.json({ error: "Non authentifié." }, { status: 401 }) };
  }

  if (!canAccessTeacherPacks(session.role)) {
    return {
      error: NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 }),
    };
  }

  const userId = parseIdToBigInt(session.sub);
  if (!userId) {
    return { error: NextResponse.json({ error: "Session invalide." }, { status: 401 }) };
  }

  const { packId: rawPackId, itemId: rawItemId } = await context.params;
  const packId = parseIdToBigInt(rawPackId);
  const itemId = parseIdToBigInt(rawItemId);

  if (!packId || !itemId) {
    return { error: NextResponse.json({ error: "Identifiants invalides." }, { status: 400 }) };
  }

  return { session, userId, packId, itemId };
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ packId: string; itemId: string }> },
) {
  const auth = await readMutationIds(request, context);
  if ("error" in auth) {
    return auth.error;
  }

  const parsedBody = updateItemSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  const body = parsedBody.data;
  if (Object.keys(body).length === 0) {
    return NextResponse.json({ error: "Aucune modification demandée." }, { status: 400 });
  }

  const outcome = await runPackMutation({
    packId: auth.packId,
    userId: auth.userId,
    role: auth.session.role,
    itemId: auth.itemId,
    mutate: async ({ db, itemId }) => {
      return db.lexiconItem.update({
        where: { id: itemId ?? auth.itemId },
        data: {
          label: body.label,
          phonetic: body.phonetic === undefined ? undefined : body.phonetic?.trim() || null,
          hint: body.hint === undefined ? undefined : body.hint?.trim() || null,
          sortOrder: body.sortOrder,
        },
        select: {
          id: true,
          label: true,
          phonetic: true,
          hint: true,
          sortOrder: true,
          createdAt: true,
          updatedAt: true,
          _count: {
            select: { assets: true },
          },
        },
      });
    },
  });

  if ("error" in outcome) {
    return outcome.error;
  }

  const updated = outcome.value;

  return NextResponse.json({
    item: {
      id: updated.id.toString(),
      label: updated.label,
      phonetic: updated.phonetic,
      hint: updated.hint,
      sortOrder: updated.sortOrder,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
      assetCount: updated._count.assets,
    },
    fork: outcome.fork,
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ packId: string; itemId: string }> },
) {
  const auth = await readMutationIds(request, context);
  if ("error" in auth) {
    return auth.error;
  }

  const outcome = await runPackMutation({
    packId: auth.packId,
    userId: auth.userId,
    role: auth.session.role,
    itemId: auth.itemId,
    mutate: async ({ db, itemId }) => {
      return db.lexiconItem.delete({
        where: { id: itemId ?? auth.itemId },
        select: {
          id: true,
          label: true,
        },
      });
    },
  });

  if ("error" in outcome) {
    return outcome.error;
  }

  return NextResponse.json({
    deleted: true,
    itemId: outcome.value.id.toString(),
    label: outcome.value.label,
    fork: outcome.fork,
  });
}
