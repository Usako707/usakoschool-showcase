import { NextRequest, NextResponse } from "next/server";

import { requireAdminWrite } from "@/lib/admin/admin-session";
import { createAdminGrant, parseUserId } from "@/lib/admin/grant-store";
import { parseGrantBody } from "@/lib/admin/grants";
import { readJsonOrNull, SMALL_JSON_MAX_BYTES } from "@/lib/http/body-size";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Offrir un Premium ou un pack à un compte, sans paiement Stripe.
// Réservé aux admins, confirmé par l'adresse e-mail du compte, inscrit au journal.
export async function POST(request: NextRequest, context: { params: Promise<{ userId: string }> }) {
  const auth = await requireAdminWrite(request);
  if ("denied" in auth) return auth.denied;

  const { userId: rawId } = await context.params;
  const userId = parseUserId(rawId);
  if (!userId) return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });
  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: true },
  });
  if (!target) return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });
  if (target.role === "admin") {
    return NextResponse.json({ error: "Un compte admin a déjà tous les accès." }, { status: 400 });
  }

  const body = await readJsonOrNull(request, SMALL_JSON_MAX_BYTES);
  const parsed = parseGrantBody(body, target.email);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const result = await createAdminGrant(auth.actor, target, parsed.value);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, grantId: result.grantId });
}
