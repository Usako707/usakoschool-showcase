import { NextRequest, NextResponse } from "next/server";

import { requireAdminWrite } from "@/lib/admin/admin-session";
import { parseUserId } from "@/lib/admin/grant-store";
import { readJsonOrNull, SMALL_JSON_MAX_BYTES } from "@/lib/http/body-size";
import { setTeacherBadgeByAdmin } from "@/lib/teacher-verification";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Valider ou retirer le badge « Enseignant vérifié ». Réservé aux admins,
// même origine exigée (requireAdminWrite). Le retrait demande confirm: true.
export async function POST(request: NextRequest, context: { params: Promise<{ userId: string }> }) {
  const auth = await requireAdminWrite(request);
  if ("denied" in auth) return auth.denied;

  const { userId: rawId } = await context.params;
  const userId = parseUserId(rawId);
  if (!userId) return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });

  const body = (await readJsonOrNull(request, SMALL_JSON_MAX_BYTES)) as {
    action?: unknown;
    confirm?: unknown;
  } | null;
  const action = body?.action;
  if (action !== "validate" && action !== "remove") {
    return NextResponse.json({ error: "Action invalide." }, { status: 400 });
  }
  if (action === "remove" && body?.confirm !== true) {
    return NextResponse.json({ error: "Le retrait du badge doit être confirmé." }, { status: 400 });
  }

  const result = await setTeacherBadgeByAdmin({ userId, action, actorUserId: auth.actor.id });
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true, status: result.status });
}
