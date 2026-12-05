import { NextRequest, NextResponse } from "next/server";

import { getVerificationStatus } from "@/lib/teacher-verification";
import { requireTeacherUser } from "@/lib/teacher-access";

export async function GET(request: NextRequest) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const result = await getVerificationStatus(auth.userId);

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result);
}
