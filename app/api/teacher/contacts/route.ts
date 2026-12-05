import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { createContactRequest, listContacts } from "@/lib/teacher-sharing";
import { requireTeacherUser } from "@/lib/teacher-access";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const createContactSchema = z.object({
  email: z.email().max(191),
});

export async function GET(request: NextRequest) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const payload = await listContacts(auth.userId);
  return NextResponse.json(payload);
}

export async function POST(request: NextRequest) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const parsedBody = createContactSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));

  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  const result = await createContactRequest(auth.userId, parsedBody.data.email);

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result, { status: 201 });
}
