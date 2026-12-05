import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireTeacherUser } from "@/lib/teacher-access";
import { confirmAcademicCode } from "@/lib/teacher-verification";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const schema = z.object({
  code: z.string().trim().regex(/^\d{6}$/),
});

export async function POST(request: NextRequest) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const parsed = schema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));

  if (!parsed.success) {
    return NextResponse.json({ error: "Le code doit contenir 6 chiffres." }, { status: 400 });
  }

  const result = await confirmAcademicCode(auth.userId, parsed.data.code);

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result);
}
