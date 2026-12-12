import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { REQUEST_LIMITS, limitByIp } from "@/lib/http/request-limit";
import { siteUrlFromRequest } from "@/lib/http/site-url";
import { isStripeCheckoutEnabled, createPremiumCheckoutSession } from "@/lib/payments/stripe";
import { findPremiumAccountByUserId, isPremiumUser } from "@/lib/premium/store";
import { hasActiveSchoolPremium } from "@/lib/school/store";
import { buildPremiumCheckoutBody, premiumPriceId } from "@/lib/premium/subscription";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function redirectTo(base: string, reason: string) {
  return NextResponse.redirect(`${base}/teacher/premium?abonnement=${reason}`, 303);
}

// Crée une session Stripe Checkout en mode abonnement pour le Premium mensuel.
// La personne doit être connectée. Si elle est déjà Premium, on la renvoie vers le portail.
export async function POST(request: NextRequest) {
  const base = siteUrlFromRequest(request);
  if (!isStripeCheckoutEnabled()) return redirectTo(base, "indisponible");
  const limited = limitByIp(request, "checkout-ip", REQUEST_LIMITS.checkoutByIp, {
    html: true,
    backHref: "/teacher/premium",
  });
  if (limited) return limited;

  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.redirect(`${base}/teacher/login?retour=/teacher/premium`, 303);
  }
  const userId = parseIdToBigInt(session.sub);
  if (!userId) return redirectTo(base, "erreur");

  const account = await findPremiumAccountByUserId(userId);
  if (!account) return redirectTo(base, "erreur");
  if (isPremiumUser(account) && account.stripeCustomerId) {
    return NextResponse.redirect(`${base}/api/premium/portal`, 303);
  }
  if (await hasActiveSchoolPremium(userId)) {
    return redirectTo(base, "deja-ecole");
  }

  try {
    const url = await createPremiumCheckoutSession(
      buildPremiumCheckoutBody({
        siteUrl: base,
        userId: session.sub,
        email: session.email,
        customerId: account.stripeCustomerId,
        priceId: premiumPriceId(),
      }),
    );
    return NextResponse.redirect(url, 303);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Erreur Stripe");
    return redirectTo(base, "erreur");
  }
}
