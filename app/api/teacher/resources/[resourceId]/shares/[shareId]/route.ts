import { NextRequest, NextResponse } from "next/server";

import { deleteResourceShare } from "@/lib/teacher-sharing";
import { requireTeacherUser } from "@/lib/teacher-access";
import { parseIdToBigInt } from "@/lib/student-profiles";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ resourceId: string; shareId: string }> },
) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const { resourceId: rawResourceId, shareId: rawShareId } = await context.params;
  const resourceId = parseIdToBigInt(rawResourceId);
  const shareId = parseIdToBigInt(rawShareId);

  if (!resourceId || !shareId) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const result = await deleteResourceShare({
    resourceId,
    shareId,
    actorUserId: auth.userId,
    role: auth.session.role,
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result);
}
