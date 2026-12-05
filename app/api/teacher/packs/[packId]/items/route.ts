import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { runPackMutation } from "@/lib/packs/catalogue-fork";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const createItemSchema = z.object({
  label: z.string().trim().min(1).max(120),
  phonetic: z.string().trim().max(120).optional().nullable(),
  hint: z.string().trim().max(255).optional().nullable(),
});

function canAccessTeacherPacks(role: "teacher" | "parent" | "admin") {
  return role === "teacher" || role === "parent" || role === "admin";
}

export async function POST(request: NextRequest, context: { params: Promise<{ packId: string }> }) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canAccessTeacherPacks(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 });
  }

  const userId = parseIdToBigInt(session.sub);
  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const { packId: rawPackId } = await context.params;
  const packId = parseIdToBigInt(rawPackId);
  if (!packId) {
    return NextResponse.json({ error: "Identifiant pack invalide." }, { status: 400 });
  }

  const parsedBody = createItemSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  const body = parsedBody.data;
  const outcome = await runPackMutation({
    packId,
    userId,
    role: session.role,
    mutate: async ({ db, packId: targetPackId }) => {
      const maxOrder = await db.lexiconItem.aggregate({
        where: { packId: targetPackId },
        _max: { sortOrder: true },
      });

      return db.lexiconItem.create({
        data: {
          packId: targetPackId,
          label: body.label,
          phonetic: body.phonetic?.trim() || null,
          hint: body.hint?.trim() || null,
          sortOrder: (maxOrder._max.sortOrder ?? -1) + 1,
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

  const created = outcome.value;

  return NextResponse.json(
    {
      item: {
        id: created.id.toString(),
        label: created.label,
        phonetic: created.phonetic,
        hint: created.hint,
        sortOrder: created.sortOrder,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
        assetCount: created._count.assets,
      },
      fork: outcome.fork,
    },
    { status: 201 },
  );
}
