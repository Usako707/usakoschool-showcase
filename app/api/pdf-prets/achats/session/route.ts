import { NextRequest, NextResponse } from "next/server";

import { REQUEST_LIMITS, limitByIp } from "@/lib/http/request-limit";
import { findPurchasesByReference } from "@/lib/packs/ready-pdf-purchase-store";
import { isPurchaseReference } from "@/lib/packs/ready-pdf-purchases";

export const dynamic = "force-dynamic";

// Le numéro de paiement Stripe (cs_… ou pi_…) reste dans l'adresse de la page
// de retour, l'historique ou une capture d'écran. Il ne donne donc les liens
// de téléchargement que peu de temps après l'achat. Ensuite : l'e-mail reçu,
// « Mes achats » ou « Retrouver un achat ».
const REFERENCE_WINDOW_MS = 2 * 60 * 60 * 1000;

// Statut d'un paiement après retour de Stripe (sondage tant que le webhook n'a pas écrit).
// Un panier donne plusieurs achats (un par article) : tous sont renvoyés.
// L'adresse e-mail de l'acheteuse n'est jamais renvoyée.
export async function GET(request: NextRequest) {
  const limited = limitByIp(request, "purchase-session-ip", REQUEST_LIMITS.purchaseSessionByIp);
  if (limited) return limited;
  const sessionId = request.nextUrl.searchParams.get("id") ?? "";
  if (!isPurchaseReference(sessionId)) {
    return NextResponse.json({ status: "pending" });
  }
  const found = await findPurchasesByReference(sessionId);
  if (found.length === 0) return NextResponse.json({ status: "pending" });

  const now = Date.now();
  const recent = found.filter(
    (purchase) => now - new Date(purchase.createdAt).getTime() <= REFERENCE_WINDOW_MS,
  );
  if (recent.length === 0) return NextResponse.json({ status: "expire" });

  const purchases = recent.map((purchase) => {
    const { email: _email, ...rest } = purchase;
    void _email;
    return rest;
  });
  return NextResponse.json(
    { status: "ready", purchase: purchases[0], purchases },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
