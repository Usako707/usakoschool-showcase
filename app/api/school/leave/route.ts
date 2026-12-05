import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { exceedsDeclaredBodySize, API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";
import { leaveSchoolMembership } from "@/lib/school/store";
import { parseIdToBigInt } from "@/lib/student-profiles";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }
  if (exceedsDeclaredBodySize(request, 16 * 1024)) {
    return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });
  }

  const userId = parseIdToBigInt(session.sub);
  const body = (await readJsonOrNull(request, API_JSON_MAX_BYTES)) as { schoolId?: unknown } | null;
  const schoolId = typeof body?.schoolId === "string" ? parseIdToBigInt(body.schoolId) : null;
  if (!userId || !schoolId) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const result = await leaveSchoolMembership({ userId, schoolId });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ left: true });
}
