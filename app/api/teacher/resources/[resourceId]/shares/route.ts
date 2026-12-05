import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { listResourceShares, replaceResourceShares } from "@/lib/teacher-sharing";
import { requireTeacherUser } from "@/lib/teacher-access";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const replaceSharesSchema = z.object({
  userIds: z.array(z.string().trim().min(1)).max(100),
  groupIds: z.array(z.string().trim().min(1)).max(50),
  emails: z.array(z.email().max(191)).max(30).optional(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ resourceId: string }> },
) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const { resourceId: rawResourceId } = await context.params;
  const resourceId = parseIdToBigInt(rawResourceId);

  if (!resourceId) {
    return NextResponse.json({ error: "Identifiant ressource invalide." }, { status: 400 });
  }

  const result = await listResourceShares(resourceId, auth.userId, auth.session.role);

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result);
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ resourceId: string }> },
) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const { resourceId: rawResourceId } = await context.params;
  const resourceId = parseIdToBigInt(rawResourceId);

  if (!resourceId) {
    return NextResponse.json({ error: "Identifiant ressource invalide." }, { status: 400 });
  }

  const parsedBody = replaceSharesSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));

  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  const result = await replaceResourceShares({
    resourceId,
    actorUserId: auth.userId,
    role: auth.session.role,
    userIds: parsedBody.data.userIds,
    groupIds: parsedBody.data.groupIds,
    emails: parsedBody.data.emails ?? [],
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result);
}
