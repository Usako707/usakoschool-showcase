import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { createContactGroup, listContactGroups } from "@/lib/teacher-sharing";
import { requireTeacherUser } from "@/lib/teacher-access";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const createGroupSchema = z.object({
  name: z.string().trim().min(2).max(120),
});

export async function GET(request: NextRequest) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const payload = await listContactGroups(auth.userId);
  return NextResponse.json(payload);
}

export async function POST(request: NextRequest) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const parsedBody = createGroupSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));

  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  const result = await createContactGroup(auth.userId, parsedBody.data.name);

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result, { status: 201 });
}
