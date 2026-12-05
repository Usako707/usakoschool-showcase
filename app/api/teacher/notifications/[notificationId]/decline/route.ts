import { NextRequest, NextResponse } from "next/server";

import { respondToNotification } from "@/lib/teacher-sharing";
import { requireTeacherUser } from "@/lib/teacher-access";
import { parseIdToBigInt } from "@/lib/student-profiles";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ notificationId: string }> },
) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const { notificationId: rawNotificationId } = await context.params;
  const notificationId = parseIdToBigInt(rawNotificationId);

  if (!notificationId) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const result = await respondToNotification({
    notificationId,
    actorUserId: auth.userId,
    accept: false,
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result);
}
