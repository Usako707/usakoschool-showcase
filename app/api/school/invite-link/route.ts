import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { siteUrlFromRequest } from "@/lib/http/site-url";
import { rotateSchoolInviteCode } from "@/lib/school/store";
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
  const userId = parseIdToBigInt(session.sub);
  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const result = await rotateSchoolInviteCode({ ownerUserId: userId, disable: false });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  const base = siteUrlFromRequest(request);
  return NextResponse.json({
    inviteUrl: result.inviteCode ? `${base}/teacher/ecole/rejoindre?code=${result.inviteCode}` : null,
  });
}

export async function DELETE(request: NextRequest) {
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
  const userId = parseIdToBigInt(session.sub);
  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const result = await rotateSchoolInviteCode({ ownerUserId: userId, disable: true });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ inviteUrl: null });
}
