import { NextRequest, NextResponse } from "next/server";

import { createStoredCreation, listStoredCreations } from "@/lib/fiches/creations-store";
import { requireAtelierUser } from "@/lib/teacher-access";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

export async function GET(request: NextRequest) {
  const auth = await requireAtelierUser(request);
  if ("error" in auth) {
    return auth.error;
  }

  const result = await listStoredCreations(auth.userId, request.nextUrl.searchParams.get("tool"));
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result);
}

export async function POST(request: NextRequest) {
  const auth = await requireAtelierUser(request);
  if ("error" in auth) {
    return auth.error;
  }

  const result = await createStoredCreation(auth.userId, await readJsonOrNull(request, API_JSON_MAX_BYTES));
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result, { status: 201 });
}
