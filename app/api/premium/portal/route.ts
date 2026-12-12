import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { REQUEST_LIMITS, limitByIp } from "@/lib/http/request-limit";
import { siteUrlFromRequest } from "@/lib/http/site-url";
import { createBillingPortalSession, isStripeConfigured } from "@/lib/payments/stripe";
import { findPremiumAccountByUserId } from "@/lib/premium/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function redirectTo(base: string, reason: string) {
  return NextResponse.redirect(`${base}/teacher/premium?abonnement=${reason}`, 303);
}

// Ouvre le portail de facturation Stripe (annuler ou mettre à jour la carte).
export async function POST(request: NextRequest) {
  return openPortal(request);
}

export async function GET(request: NextRequest) {
  return openPortal(request);
}

async function openPortal(request: NextRequest) {
  const base = siteUrlFromRequest(request);
  if (!isStripeConfigured()) return redirectTo(base, "indisponible");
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
  if (!account?.stripeCustomerId) return redirectTo(base, "erreur");

  try {
    const url = await createBillingPortalSession({
      customerId: account.stripeCustomerId,
      returnUrl: `${base}/teacher/premium`,
    });
    return NextResponse.redirect(url, 303);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Erreur Stripe");
    return redirectTo(base, "erreur");
  }
}
