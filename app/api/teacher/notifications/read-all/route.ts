import { NextRequest, NextResponse } from "next/server";

import { markAllNotificationsRead } from "@/lib/teacher-sharing";
import { requireTeacherUser } from "@/lib/teacher-access";

export async function POST(request: NextRequest) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const result = await markAllNotificationsRead(auth.userId);
  return NextResponse.json(result);
}
