import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireTeacherUser } from "@/lib/teacher-access";
import { sponsorTeacher } from "@/lib/teacher-verification";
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
    return NextResponse.json({ error: "Saisis l'email de connexion du compte à parrainer." }, { status: 400 });
  }

  const result = await sponsorTeacher(auth.userId, parsed.data.email);

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result);
}
