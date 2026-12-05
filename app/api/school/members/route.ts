import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { exceedsDeclaredBodySize, API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";
import { siteUrlFromRequest } from "@/lib/http/site-url";
import { inviteColleagueByEmail } from "@/lib/school/store";
import { canUseSchoolSubscription } from "@/lib/school/subscription";
import { parseIdToBigInt } from "@/lib/student-profiles";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }
  if (!canUseSchoolSubscription(session.role)) {
    return NextResponse.json(
      { error: "L'offre École est réservée aux comptes enseignants." },
      { status: 403 },
    );
  }
  if (exceedsDeclaredBodySize(request, 16 * 1024)) {
    return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });
  }

  const userId = parseIdToBigInt(session.sub);
  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const body = (await readJsonOrNull(request, API_JSON_MAX_BYTES)) as { email?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email : "";

  const result = await inviteColleagueByEmail({
    ownerUserId: userId,
    email,
    siteUrl: siteUrlFromRequest(request),
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(
    {
      invitedEmail: result.invitedEmail,
      inviteUrl: result.inviteUrl,
      mailSent: result.mailSent,
    },
    { status: 201 },
  );
}
