import { NextRequest, NextResponse } from "next/server";

import { duplicateStoredCreation } from "@/lib/fiches/creations-store";
import { requireAtelierUser } from "@/lib/teacher-access";
import { parseIdToBigInt } from "@/lib/student-profiles";

type RouteContext = { params: Promise<{ creationId: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await requireAtelierUser(request);
  if ("error" in auth) {
    return auth.error;
  }

  const { creationId } = await context.params;
  const id = parseIdToBigInt(creationId);
  if (!id) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const result = await duplicateStoredCreation(auth.userId, id);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result, { status: 201 });
}
