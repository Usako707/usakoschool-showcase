import { NextRequest, NextResponse } from "next/server";

import { respondToPendingShare } from "@/lib/teacher-sharing";
import { requireTeacherUser } from "@/lib/teacher-access";
import { parseIdToBigInt } from "@/lib/student-profiles";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ shareId: string }> },
) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const { shareId: rawShareId } = await context.params;
  const shareId = parseIdToBigInt(rawShareId);

  if (!shareId) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const result = await respondToPendingShare({
    shareId,
    actorUserId: auth.userId,
    accept: false,
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result);
}
