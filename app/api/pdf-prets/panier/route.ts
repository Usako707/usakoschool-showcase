import { NextRequest, NextResponse } from "next/server";

import { readJsonWithLimit } from "@/lib/http/body-size";
import { REQUEST_LIMITS, limitByIp } from "@/lib/http/request-limit";
import { parseCartItems } from "@/lib/packs/ready-pdf-cart";
import { resolveCart } from "@/lib/packs/ready-pdf-cart-store";
import { isStripeEmbeddedPaymentEnabled, isStripeCheckoutEnabled } from "@/lib/payments/stripe";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Panier : le navigateur envoie ses références (slugs), le serveur renvoie
// les lignes avec les vrais prix, le total et les articles retirés (déjà
// achetés, plus disponibles, ou déjà compris dans un lot du panier).
export async function POST(request: NextRequest) {
  const limited = limitByIp(request, "cart-ip", REQUEST_LIMITS.cartByIp);
  if (limited) return limited;
  const read = await readJsonWithLimit(request, 16 * 1024);
  if (!read.ok) {
    return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });
  }
  const body = (read.data ?? null) as { panier?: unknown } | null;
  const items = parseCartItems(body?.panier);
  const cart = await resolveCart(request, items);
  if (cart.error) {
    return NextResponse.json(
      { error: "Le panier n'a pas pu être vérifié. Réessaie dans un instant." },
      { status: 503 },
    );
  }
  return NextResponse.json({
    lines: cart.lines,
    notes: cart.notes,
    totalCents: cart.totalCents,
    paiement: !isStripeCheckoutEnabled()
      ? "indisponible"
      : isStripeEmbeddedPaymentEnabled()
        ? "integre"
        : "redirection",
  });
}
