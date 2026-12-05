import { NextRequest, NextResponse } from "next/server";

import { listPendingShares } from "@/lib/teacher-sharing";
import { requireTeacherUser } from "@/lib/teacher-access";

export async function GET(request: NextRequest) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const payload = await listPendingShares(auth.userId);
  return NextResponse.json(payload);
}
