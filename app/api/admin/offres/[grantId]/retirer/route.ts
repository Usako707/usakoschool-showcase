import { NextRequest, NextResponse } from "next/server";

import { requireAdminWrite } from "@/lib/admin/admin-session";
import { parseUserId, revokeAdminGrant } from "@/lib/admin/grant-store";
import { normalizeConfirmEmail, parseRevokeBody } from "@/lib/admin/grants";
import { readJsonOrNull, SMALL_JSON_MAX_BYTES } from "@/lib/http/body-size";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Retirer un accès offert. La ligne reste (revokedAt) et le retrait est journalisé.
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ grantId: string }> },
) {
  const auth = await requireAdminWrite(request);
  if ("denied" in auth) return auth.denied;

  const { grantId: rawId } = await context.params;
  const grantId = parseUserId(rawId);
  if (!grantId) return NextResponse.json({ error: "Accès introuvable." }, { status: 404 });

  const body = await readJsonOrNull(request, SMALL_JSON_MAX_BYTES);
  // L'adresse de confirmation est vérifiée contre le compte de l'accès, dans le store.
  const confirm =
    body && typeof body === "object"
      ? normalizeConfirmEmail((body as { confirmEmail?: unknown }).confirmEmail)
      : "";
  const parsed = parseRevokeBody(body, confirm);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const result = await revokeAdminGrant(
    auth.actor,
    grantId,
    parsed.reason,
    (targetEmail) => confirm !== "" && confirm === targetEmail.trim().toLowerCase(),
  );
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true });
}
