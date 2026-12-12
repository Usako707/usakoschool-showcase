import { randomUUID } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";

import { readJsonWithLimit } from "@/lib/http/body-size";
import { REQUEST_LIMITS, limitByIp } from "@/lib/http/request-limit";
import { encodeCartMetadata, parseCartItems } from "@/lib/packs/ready-pdf-cart";
import { resolveCart } from "@/lib/packs/ready-pdf-cart-store";
import { resolveCheckoutItem } from "@/lib/packs/ready-pdf-checkout-item";
import { isPurchaseEmail, normalizePurchaseEmail } from "@/lib/packs/ready-pdf-purchases";
import {
  createCartPaymentIntent,
  createPaymentIntent,
  isStripeEmbeddedPaymentEnabled,
  isStripeCheckoutEnabled,
  stripePublishableKey,
} from "@/lib/payments/stripe";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Formulaire de carte intégré (Stripe Payment Element, mode test).
// etape "preparer" : récapitulatif et prix calculés ici, clé publique.
// etape "payer" : crée le PaymentIntent avec le prix recalculé côté serveur.
// L'achat est débloqué par le webhook payment_intent.succeeded, jamais ici.
// Sans STRIPE_PUBLISHABLE_KEY, la réponse "redirection" renvoie vers Stripe Checkout.

type Body = {
  etape?: unknown;
  slug?: unknown;
  groupe?: unknown;
  email?: unknown;
  // Panier : liste de références, et total affiché à la cliente.
  panier?: unknown;
  totalAttenduCents?: unknown;
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 200) : "";
}

export async function POST(request: NextRequest) {
  if (!isStripeCheckoutEnabled()) {
    return NextResponse.json({ mode: "erreur", achat: "indisponible" });
  }
  if (!isStripeEmbeddedPaymentEnabled()) {
    return NextResponse.json({ mode: "redirection" });
  }
  const limited = limitByIp(request, "payment-ip", REQUEST_LIMITS.paymentByIp);
  if (limited) return limited;
  const read = await readJsonWithLimit(request, 16 * 1024);
  if (!read.ok) {
    return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });
  }

  const body = (read.data ?? null) as Body | null;
  if (!body) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  // L'etape « payer » cree un vrai paiement : limite plus serree (essais de cartes).
  if (body.etape === "payer") {
    const strict = limitByIp(request, "payment-confirm-ip", REQUEST_LIMITS.paymentConfirmByIp);
    if (strict) return strict;
  }
  if (Array.isArray(body.panier)) return cartPayment(request, body);

  const resolved = await resolveCheckoutItem(request, {
    groupSlug: text(body.groupe),
    slug: text(body.slug),
  });
  if (!resolved.ok) return NextResponse.json({ mode: "erreur", achat: resolved.reason });

  if (body.etape !== "payer") {
    return NextResponse.json({
      mode: "integre",
      publishableKey: stripePublishableKey(),
      recap: resolved.recap,
      email: resolved.buyer?.email ?? null,
    });
  }

  // Compte connecté : son e-mail fait foi. Sinon l'e-mail saisi reçoit les liens.
  const email = normalizePurchaseEmail(resolved.buyer?.email ?? text(body.email));
  if (!isPurchaseEmail(email)) {
    return NextResponse.json(
      { error: "Indique une adresse e-mail valide pour recevoir tes PDF." },
      { status: 400 },
    );
  }

  try {
    const intent = await createPaymentIntent({ ...resolved.item, email }, randomUUID());
    return NextResponse.json({
      clientSecret: intent.clientSecret,
      paymentIntentId: intent.id,
      amountCents: resolved.item.amountCents,
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Erreur Stripe");
    return NextResponse.json(
      { error: "Le paiement n'a pas pu démarrer. Réessaie dans un instant." },
      { status: 502 },
    );
  }
}

// Panier : un seul PaymentIntent pour toutes les lignes, prix recalculés ici.
async function cartPayment(request: NextRequest, body: Body) {
  const cart = await resolveCart(request, parseCartItems(body.panier));
  if (cart.error) {
    return NextResponse.json(
      { error: "Le panier n'a pas pu être vérifié. Réessaie dans un instant." },
      { status: 503 },
    );
  }
  if (cart.lines.length === 0) {
    return NextResponse.json({ mode: "vide", notes: cart.notes });
  }
  const count = cart.lines.length;
  if (body.etape !== "payer") {
    return NextResponse.json({
      mode: "integre",
      publishableKey: stripePublishableKey(),
      email: cart.buyer?.email ?? null,
      recap: {
        title: `Ton panier (${count} article${count > 1 ? "s" : ""})`,
        description: "",
        amountCents: cart.totalCents,
        fullPriceCents: null,
        levels: [],
        bundle: false,
        lines: cart.lines.map((line) => ({
          key: line.key,
          title: line.title,
          levels: line.levels,
          amountCents: line.amountCents,
          fullPriceCents: line.fullPriceCents,
        })),
        notes: cart.notes.map((note) => note.message),
      },
    });
  }

  // Le total a changé depuis l'affichage (achat dans un autre onglet, prix modifié) :
  // on ne débite rien et on demande de revoir le panier.
  if (typeof body.totalAttenduCents === "number" && body.totalAttenduCents !== cart.totalCents) {
    return NextResponse.json(
      {
        error:
          "Le total de ton panier a changé. Ferme cette fenêtre pour le revoir avant de payer.",
      },
      { status: 409 },
    );
  }

  const email = normalizePurchaseEmail(cart.buyer?.email ?? text(body.email));
  if (!isPurchaseEmail(email)) {
    return NextResponse.json(
      { error: "Indique une adresse e-mail valide pour recevoir tes PDF." },
      { status: 400 },
    );
  }
  try {
    const intent = await createCartPaymentIntent(
      {
        lines: cart.lines.map((line) => ({
          name: line.title,
          description: line.description,
          amountCents: line.amountCents,
        })),
        cartMetadata: encodeCartMetadata(cart.lines),
        email,
        userId: cart.buyer?.sub ?? null,
      },
      randomUUID(),
    );
    return NextResponse.json({
      clientSecret: intent.clientSecret,
      paymentIntentId: intent.id,
      amountCents: cart.totalCents,
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Erreur Stripe");
    return NextResponse.json(
      { error: "Le paiement n'a pas pu démarrer. Réessaie dans un instant." },
      { status: 502 },
    );
  }
}
