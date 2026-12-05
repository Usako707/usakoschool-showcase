import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { isAccountEmailVerified } from "@/lib/email-verification";
import { listPurchasesForAccount } from "@/lib/packs/ready-pdf-purchase-store";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.json({ error: "Connecte-toi pour voir tes achats." }, { status: 401 });
  }
  const [purchases, emailVerified] = await Promise.all([
    listPurchasesForAccount(BigInt(session.sub), session.email),
    isAccountEmailVerified(session.sub),
  ]);
  // emailVerified : sinon, Mes achats propose de confirmer l'adresse pour
  // retrouver les achats faits sans compte.
  return NextResponse.json({ purchases, emailVerified, email: session.email });
}
