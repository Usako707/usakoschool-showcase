import { NextRequest, NextResponse } from "next/server";

import { deleteStoredCreation, updateStoredCreation } from "@/lib/fiches/creations-store";
import { requireAtelierUser } from "@/lib/teacher-access";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

type RouteContext = { params: Promise<{ creationId: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireAtelierUser(request);
  if ("error" in auth) {
    return auth.error;
  }

  const { creationId } = await context.params;
  const id = parseIdToBigInt(creationId);
  if (!id) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const result = await updateStoredCreation(
    auth.userId,
    id,
    await readJsonOrNull(request, API_JSON_MAX_BYTES),
  );
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result);
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const auth = await requireAtelierUser(request);
  if ("error" in auth) {
    return auth.error;
  }

  const { creationId } = await context.params;
  const id = parseIdToBigInt(creationId);
  if (!id) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const result = await deleteStoredCreation(auth.userId, id);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result);
}
