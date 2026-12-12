import { NextRequest, NextResponse } from "next/server";
import { readFormDataWithLimit } from "@/lib/http/body-size";
import { REQUEST_LIMITS, limitByIp } from "@/lib/http/request-limit";

import {
  createCartCheckoutSession,
  createCheckoutSession,
  isStripeCheckoutEnabled,
} from "@/lib/payments/stripe";
import { encodeCartMetadata, parseCartItems } from "@/lib/packs/ready-pdf-cart";
import { resolveCart } from "@/lib/packs/ready-pdf-cart-store";
import { resolveCheckoutItem } from "@/lib/packs/ready-pdf-checkout-item";

export const dynamic = "force-dynamic";

function siteUrl(request: Request): string {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "");
  return fromEnv || new URL(request.url).origin;
}

// Crée une session Stripe Checkout (mode test) pour un PDF prêt à imprimer,
// ou pour le lot de tous les niveaux d'un groupe (champ "groupe").
// Chemin de secours du formulaire de carte intégré (/api/pdf-prets/paiement) :
// utilisé sans STRIPE_PUBLISHABLE_KEY, ou sans JavaScript.
// Prix et règles (pas de rachat, lot réduit) : resolveCheckoutItem, côté serveur.
export async function POST(request: NextRequest) {
  const base = siteUrl(request);

  if (!isStripeCheckoutEnabled()) {
    return NextResponse.redirect(`${base}/packs?achat=indisponible`, 303);
  }
  const limited = limitByIp(request, "checkout-ip", REQUEST_LIMITS.checkoutByIp, {
    html: true,
    backHref: "/packs",
  });
  if (limited) return limited;

  // Simple formulaire (slug) : aucun fichier attendu.
  const read = await readFormDataWithLimit(request, 64 * 1024);
  if (!read.ok) {
    return read.reason === "too_large"
      ? NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 })
      : NextResponse.redirect(`${base}/packs?achat=erreur`, 303);
  }
  const form = read.form;
  const rawCart = form.get("panier");
  if (typeof rawCart === "string" && rawCart) return cartCheckout(request, base, rawCart);
  const resolved = await resolveCheckoutItem(request, {
    groupSlug: String(form.get("groupe") ?? ""),
    slug: String(form.get("slug") ?? ""),
  });
  if (!resolved.ok) {
    return NextResponse.redirect(`${base}/packs?achat=${resolved.reason}`, 303);
  }

  try {
    const url = await createCheckoutSession(resolved.item, base);
    return NextResponse.redirect(url, 303);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Erreur Stripe");
    return NextResponse.redirect(`${base}/packs?achat=erreur`, 303);
  }
}

// Panier sans formulaire intégré : une session Stripe Checkout pour tout le panier,
// avec les mêmes prix et règles que le formulaire intégré (resolveCart).
async function cartCheckout(request: NextRequest, base: string, rawCart: string) {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(rawCart);
  } catch {
    parsed = null;
  }
  const cart = await resolveCart(request, parseCartItems(parsed));
  if (cart.error) return NextResponse.redirect(`${base}/packs?achat=erreur`, 303);
  if (cart.lines.length === 0) {
    const owned = cart.notes.some((note) => note.reason !== "indisponible");
    return NextResponse.redirect(`${base}/packs?achat=${owned ? "deja" : "indisponible"}`, 303);
  }
  try {
    const url = await createCartCheckoutSession(
      {
        lines: cart.lines.map((line) => ({
          name: line.title,
          description: line.description,
          amountCents: line.amountCents,
        })),
        cartMetadata: encodeCartMetadata(cart.lines),
        customerEmail: cart.buyer?.email ?? null,
        clientReferenceId: cart.buyer?.sub ?? null,
      },
      base,
    );
    return NextResponse.redirect(url, 303);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Erreur Stripe");
    return NextResponse.redirect(`${base}/packs?achat=erreur`, 303);
  }
}
