import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { sendEmailVerificationCode } from "@/lib/email-verification";
import { getForumClientIp } from "@/lib/forum";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Envoie un code à l'adresse de connexion pour la confirmer.
export async function POST(request: NextRequest) {
  const session = await getRequestSession(request);
  if (!session || !/^\d{1,19}$/.test(session.sub)) {
    return NextResponse.json({ error: "Connecte-toi pour confirmer ton adresse." }, { status: 401 });
  }
  const result = await sendEmailVerificationCode({
    userId: BigInt(session.sub),
    ipAddress: getForumClientIp(request),
  });
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({
    sent: true,
    message: `Code envoyé à ${result.email}. Pense à regarder dans les indésirables.`,
  });
}
