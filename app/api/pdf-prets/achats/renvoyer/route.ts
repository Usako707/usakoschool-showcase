import { NextRequest, NextResponse } from "next/server";

import { getForumClientIp } from "@/lib/forum";
import { readJsonWithLimit } from "@/lib/http/body-size";
import { listPurchasesByEmail, sendPurchaseEmail } from "@/lib/packs/ready-pdf-purchase-store";
import {
  isPurchaseEmail,
  normalizePurchaseEmail,
  RESEND_PUBLIC_MESSAGE,
} from "@/lib/packs/ready-pdf-purchases";
import { prisma } from "@/lib/db";
import { checkRateLimit, recordRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// Renvoie des liens de téléchargement. La réponse est toujours la même phrase
// pour ne pas révéler si l'adresse a des achats.
export async function POST(request: NextRequest) {
  const read = await readJsonWithLimit(request, 64 * 1024);
  if (!read.ok) {
    return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });
  }
  const body = (read.data ?? null) as { email?: unknown } | null;
  const raw = typeof body?.email === "string" ? body.email : "";
  if (!isPurchaseEmail(raw)) {
    return NextResponse.json({ error: "Indique une adresse e-mail valide." }, { status: 400 });
  }

  const ipAddress = getForumClientIp(request);
  const limited = await checkRateLimit({ action: "purchase_resend", ipAddress });
  if (!limited.ok) {
    return NextResponse.json({ error: limited.error }, { status: limited.status });
  }
  await recordRateLimit(prisma, { action: "purchase_resend", ipAddress });

  const purchases = await listPurchasesByEmail(normalizePurchaseEmail(raw));
  if (purchases.length > 0) {
    await sendPurchaseEmail(purchases).catch((error) => {
      console.error(error instanceof Error ? error.message : "E-mail d'achat impossible");
    });
  }
  return NextResponse.json({ message: RESEND_PUBLIC_MESSAGE });
}
