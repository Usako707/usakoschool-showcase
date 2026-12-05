import { NextRequest, NextResponse } from "next/server";

import { readBodyWithLimit } from "@/lib/http/body-size";
import { handleCheckoutWebhookEvent } from "@/lib/packs/ready-pdf-purchase-store";
import {
  expectedLivemode,
  stripeWebhookSecret,
  verifyStripeWebhookSignature,
} from "@/lib/payments/stripe";
import { isPremiumWebhookEvent } from "@/lib/premium/subscription";
import { handlePremiumWebhookEvent } from "@/lib/premium/store";
import {
  handleSchoolWebhookEvent,
  isSchoolSubscriptionWebhookTarget,
} from "@/lib/school/store";

// Plafond du corps d'un événement Stripe (1 Mo, très au-dessus d'un événement réel).
const WEBHOOK_MAX_BODY_BYTES = 1024 * 1024;

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Webhook Stripe : enregistre l'achat à checkout.session.completed
// (redirection) ou à payment_intent.succeeded (formulaire de carte intégré).
// Le corps est lu en texte brut pour vérifier la signature.
export async function POST(request: NextRequest) {
  const secret = stripeWebhookSecret();
  if (!secret) {
    return NextResponse.json({ error: "Webhook Stripe non configuré." }, { status: 503 });
  }

  // Corps plafonné avant toute lecture complète : un événement Stripe fait
  // quelques Ko. On lit en flux et on s'arrête au plafond.
  const body = await readBodyWithLimit(request, WEBHOOK_MAX_BODY_BYTES);
  if (!body.ok) {
    return NextResponse.json(
      { error: body.reason === "too_large" ? "Requête trop volumineuse." : "Corps illisible." },
      { status: body.reason === "too_large" ? 413 : 400 },
    );
  }
  const rawBody = new TextDecoder().decode(body.bytes);
  const header = request.headers.get("stripe-signature") ?? "";
  if (!verifyStripeWebhookSignature(rawBody, header, secret)) {
    return NextResponse.json({ error: "Signature invalide." }, { status: 400 });
  }

  let event: { type?: unknown; livemode?: unknown; data?: { object?: unknown } };
  try {
    event = JSON.parse(rawBody) as {
      type?: unknown;
      livemode?: unknown;
      data?: { object?: unknown };
    };
  } catch {
    return NextResponse.json({ error: "Événement invalide." }, { status: 400 });
  }

  const type = typeof event.type === "string" ? event.type : "";
  const object = (event.data?.object ?? {}) as Record<string, unknown>;
  // L'abonnement Premium et les achats de PDF partagent le même webhook.
  // On aiguille d'abord les événements d'abonnement, pour ne pas les
  // traiter comme un achat de pack (ce qui renverrait une erreur).
  if (await isSchoolSubscriptionWebhookTarget(type, object)) {
    const result = await handleSchoolWebhookEvent(
      type,
      object,
      event.livemode,
      expectedLivemode(),
    );
    return NextResponse.json(result.body, { status: result.status });
  }
  if (isPremiumWebhookEvent(type, object)) {
    const result = await handlePremiumWebhookEvent(
      type,
      object,
      event.livemode,
      expectedLivemode(),
    );
    return NextResponse.json(result.body, { status: result.status });
  }
  const result = await handleCheckoutWebhookEvent(type, object, event.livemode, expectedLivemode());
  return NextResponse.json(result.body, { status: result.status });
}
