import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { exceedsDeclaredBodySize, API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";
import { REQUEST_LIMITS, limitByIp } from "@/lib/http/request-limit";
import { siteUrlFromRequest } from "@/lib/http/site-url";
import { createPremiumCheckoutSession, isStripeCheckoutEnabled } from "@/lib/payments/stripe";
import { createOrUpdateDraftSchool } from "@/lib/school/store";
import {
  buildSchoolCheckoutBody,
  canUseSchoolSubscription,
  schoolSeatPriceId,
} from "@/lib/school/subscription";
import { parseIdToBigInt } from "@/lib/student-profiles";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!isStripeCheckoutEnabled()) {
    return NextResponse.json(
      { error: "Le paiement Stripe n'est pas encore configuré sur ce site." },
      { status: 503 },
    );
  }
  const limited = limitByIp(request, "checkout-ip", REQUEST_LIMITS.checkoutByIp);
  if (limited) return limited;
  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.json({ error: "Connecte-toi pour souscrire à l'offre École." }, { status: 401 });
  }
  if (!canUseSchoolSubscription(session.role)) {
    return NextResponse.json(
      {
        error:
          "L'offre École est réservée aux comptes enseignants (elle n'est pas disponible pour les comptes parents).",
      },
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

  const body = (await readJsonOrNull(request, API_JSON_MAX_BYTES)) as {
    schoolName?: unknown;
    seatCount?: unknown;
    ownerTakesSeat?: unknown;
  } | null;

  const draft = await createOrUpdateDraftSchool({
    ownerUserId: userId,
    schoolName: typeof body?.schoolName === "string" ? body.schoolName : "",
    seatCount: typeof body?.seatCount === "number" ? body.seatCount : Number(body?.seatCount),
    ownerTakesSeat: body?.ownerTakesSeat,
  });
  if (!draft.ok) {
    return NextResponse.json({ error: draft.error }, { status: draft.status });
  }

  const base = siteUrlFromRequest(request);
  try {
    const url = await createPremiumCheckoutSession(
      buildSchoolCheckoutBody({
        siteUrl: base,
        schoolId: draft.school.id.toString(),
        ownerUserId: session.sub,
        schoolName: draft.school.schoolName,
        seatCount: draft.school.seatCount,
        email: session.email,
        customerId: draft.school.stripeCustomerId,
        priceId: schoolSeatPriceId(),
      }),
    );
    return NextResponse.json({ url });
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Erreur Stripe École");
    return NextResponse.json(
      { error: "Impossible de démarrer le paiement Stripe pour le moment." },
      { status: 502 },
    );
  }
}
