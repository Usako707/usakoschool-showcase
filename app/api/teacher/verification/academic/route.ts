import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getForumClientIp } from "@/lib/forum";
import { requireTeacherUser } from "@/lib/teacher-access";
import { sendAcademicCode } from "@/lib/teacher-verification";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const schema = z.object({
  email: z.email().max(191),
});

export async function POST(request: NextRequest) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const parsed = schema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));

  if (!parsed.success) {
    return NextResponse.json({ error: "Saisis un email valide." }, { status: 400 });
  }

  const result = await sendAcademicCode({
    userId: auth.userId,
    email: parsed.data.email,
    ipAddress: getForumClientIp(request),
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    sent: true,
    email: result.email,
    message: "Code envoyé. Consulte cette boîte, elle peut être différente de ton email de connexion.",
  });
}
