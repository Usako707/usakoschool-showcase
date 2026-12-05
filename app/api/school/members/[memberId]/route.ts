import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { removeSchoolMember } from "@/lib/school/store";
import { canUseSchoolSubscription } from "@/lib/school/subscription";
import { parseIdToBigInt } from "@/lib/student-profiles";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ memberId: string }> },
) {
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
  const { memberId: rawMemberId } = await context.params;
  const memberId = parseIdToBigInt(rawMemberId);
  if (!userId || !memberId) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const result = await removeSchoolMember({ ownerUserId: userId, memberId });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ removed: true });
}
