import { NextRequest, NextResponse } from "next/server";

import { requireAdminRead } from "@/lib/admin/admin-session";
import { retrieveStripeObject } from "@/lib/payments/stripe";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MESSAGES = {
  disabled: "Stripe n'est pas configuré sur ce serveur.",
  permission: "La clé Stripe n'a pas le droit de lire cet objet.",
  missing: "Stripe ne connaît pas cet identifiant.",
  error: "Stripe ne répond pas pour le moment.",
} as const;

// Lecture en direct chez Stripe de l'état d'un client, abonnement ou paiement,
// pour trancher un litige. Lecture seule, réservée aux admins.
export async function GET(request: NextRequest) {
  const denied = await requireAdminRead(request);
  if (denied) return denied;
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!/^(cus|sub|pi|cs|in)_[A-Za-z0-9_]{1,250}$/.test(id)) {
    return NextResponse.json({ error: "Identifiant Stripe invalide." }, { status: 400 });
  }
  const read = await retrieveStripeObject(id);
  if (!read.ok) return NextResponse.json({ error: MESSAGES[read.reason] }, { status: 502 });
  return NextResponse.json({ object: read.data });
}
