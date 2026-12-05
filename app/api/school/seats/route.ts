import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { exceedsDeclaredBodySize, API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";
import { isStripeCheckoutEnabled } from "@/lib/payments/stripe";
import { updateSchoolSeats } from "@/lib/school/store";
import { canUseSchoolSubscription } from "@/lib/school/subscription";
import { parseIdToBigInt } from "@/lib/student-profiles";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(request: NextRequest) {
  if (!isStripeCheckoutEnabled()) {
    return NextResponse.json(
      { error: "Stripe n'est pas configuré pour modifier les sièges." },
      { status: 503 },
    );
  }
  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }
  if (!canUseSchoolSubscription(session.role)) {
    return NextResponse.json(
      { error: "L'offre École est réservée aux comptes enseignants." },
      { status: 403 },
    );
  }
  if (exceedsDeclaredBodySize(request, 16 * 1024)) {
    return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });
  }

  const userId = parseIdToBigInt(session.sub);
  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const body = (await readJsonOrNull(request, API_JSON_MAX_BYTES)) as { seatCount?: unknown } | null;

  try {
    const result = await updateSchoolSeats({
      ownerUserId: userId,
      seatCount: body?.seatCount,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ seatCount: result.seatCount });
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Erreur mise à jour sièges Stripe");
    return NextResponse.json(
      { error: "Stripe n'a pas pu mettre à jour les sièges. Réessaie dans un instant." },
      { status: 502 },
    );
  }
}
