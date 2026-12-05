import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { confirmEmailVerificationCode } from "@/lib/email-verification";
import { attachPurchasesToUser } from "@/lib/packs/ready-pdf-purchase-store";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const schema = z.object({ code: z.string().max(12) });

// Vérifie le code reçu par e-mail, puis rattache les achats faits sans compte.
export async function POST(request: NextRequest) {
  const session = await getRequestSession(request);
  if (!session || !/^\d{1,19}$/.test(session.sub)) {
    return NextResponse.json({ error: "Connecte-toi pour confirmer ton adresse." }, { status: 401 });
  }
  const parsed = schema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));
  if (!parsed.success) {
    return NextResponse.json({ error: "Le code doit contenir 6 chiffres." }, { status: 400 });
  }
  const userId = BigInt(session.sub);
  const result = await confirmEmailVerificationCode(userId, parsed.data.code);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  const attached = await attachPurchasesToUser(userId, result.email);
  return NextResponse.json({ verified: true, attached });
}
