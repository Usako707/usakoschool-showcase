import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { addContactGroupMember } from "@/lib/teacher-sharing";
import { requireTeacherUser } from "@/lib/teacher-access";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const addMemberSchema = z.object({
  userId: z.string().trim().min(1),
});

export async function POST(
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

  const parsedBody = addMemberSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));

  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  const memberUserId = parseIdToBigInt(parsedBody.data.userId);

  if (!memberUserId) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const result = await addContactGroupMember(auth.userId, groupId, memberUserId);

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result, { status: 201 });
}
