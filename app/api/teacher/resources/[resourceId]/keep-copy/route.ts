import { NextRequest, NextResponse } from "next/server";

import { keepResourceCopy } from "@/lib/resource-keep-copy";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { requireTeacherUser } from "@/lib/teacher-access";

export const runtime = "nodejs";

export async function POST(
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

  const result = await keepResourceCopy({
    resourceId,
    actorUserId: auth.userId,
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(
    {
      resource: result.resource,
      message:
        "Copie enregistrée dans tes ressources. Les modifications de l'autrice ne la changent plus.",
    },
    { status: 201 },
  );
}
