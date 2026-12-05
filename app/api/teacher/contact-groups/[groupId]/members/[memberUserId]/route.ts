import { NextRequest, NextResponse } from "next/server";

import { removeContactGroupMember } from "@/lib/teacher-sharing";
import { requireTeacherUser } from "@/lib/teacher-access";
import { parseIdToBigInt } from "@/lib/student-profiles";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ groupId: string; memberUserId: string }> },
) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const { groupId: rawGroupId, memberUserId: rawMemberUserId } = await context.params;
  const groupId = parseIdToBigInt(rawGroupId);
  const memberUserId = parseIdToBigInt(rawMemberUserId);

  if (!groupId || !memberUserId) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const result = await removeContactGroupMember(auth.userId, groupId, memberUserId);

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result);
}
