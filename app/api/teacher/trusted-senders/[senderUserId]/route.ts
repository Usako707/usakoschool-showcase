import { NextRequest, NextResponse } from "next/server";

import { removeSenderTrust } from "@/lib/teacher-sharing";
import { requireTeacherUser } from "@/lib/teacher-access";
import { parseIdToBigInt } from "@/lib/student-profiles";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ senderUserId: string }> },
) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const { senderUserId: rawSenderUserId } = await context.params;
  const senderUserId = parseIdToBigInt(rawSenderUserId);

  if (!senderUserId) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const result = await removeSenderTrust(auth.userId, senderUserId);

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result);
}
