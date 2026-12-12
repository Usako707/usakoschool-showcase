import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { REQUEST_LIMITS, limitByIp } from "@/lib/http/request-limit";
import { siteUrlFromRequest } from "@/lib/http/site-url";
import { createBillingPortalSession, isStripeConfigured } from "@/lib/payments/stripe";
import { findOwnedSchoolSubscription } from "@/lib/school/store";
import { canUseSchoolSubscription } from "@/lib/school/subscription";
import { parseIdToBigInt } from "@/lib/student-profiles";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function redirectTo(base: string, reason: string) {
  return NextResponse.redirect(`${base}/teacher/ecole?abonnement=${reason}`, 303);
}

export async function POST(request: NextRequest) {
  return openSchoolPortal(request);
}

export async function GET(request: NextRequest) {
  return openSchoolPortal(request);
}

async function openSchoolPortal(request: NextRequest) {
  const base = siteUrlFromRequest(request);
  if (!isStripeConfigured()) return redirectTo(base, "indisponible");
  const limited = limitByIp(request, "checkout-ip", REQUEST_LIMITS.checkoutByIp, {
    html: true,
    backHref: "/teacher/ecole",
  });
  if (limited) return limited;

  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.redirect(`${base}/teacher/login?retour=/teacher/ecole`, 303);
  }
  if (!canUseSchoolSubscription(session.role)) {
    return redirectTo(base, "reserve-enseignants");
  }
  const userId = parseIdToBigInt(session.sub);
  if (!userId) return redirectTo(base, "erreur");

  const school = await findOwnedSchoolSubscription(userId);
  if (!school?.stripeCustomerId) return redirectTo(base, "erreur");

  try {
    const url = await createBillingPortalSession({
      customerId: school.stripeCustomerId,
      returnUrl: `${base}/teacher/ecole`,
    });
    return NextResponse.redirect(url, 303);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Erreur portail Stripe École");
    return redirectTo(base, "erreur");
  }
}
