import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { deleteContactGroup, updateContactGroup } from "@/lib/teacher-sharing";
import { requireTeacherUser } from "@/lib/teacher-access";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const updateGroupSchema = z.object({
  name: z.string().trim().min(2).max(120),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ groupId: string }> },
) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const { groupId: rawGroupId } = await context.params;
  const groupId = parseIdToBigInt(rawGroupId);

  if (!groupId) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const parsedBody = updateGroupSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));

  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  const result = await updateContactGroup(auth.userId, groupId, parsedBody.data.name);

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result);
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ groupId: string }> },
) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const { groupId: rawGroupId } = await context.params;
  const groupId = parseIdToBigInt(rawGroupId);

  if (!groupId) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const result = await deleteContactGroup(auth.userId, groupId);

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result);
}
