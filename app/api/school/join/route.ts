import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { exceedsDeclaredBodySize, API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";
import { acceptSchoolInvitation } from "@/lib/school/store";
import { parseIdToBigInt } from "@/lib/student-profiles";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.json(
      { error: "Connecte-toi avec ton compte enseignant pour rejoindre l'école." },
      { status: 401 },
    );
  }
  if (exceedsDeclaredBodySize(request, 16 * 1024)) {
    return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });
  }

  const userId = parseIdToBigInt(session.sub);
  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const body = (await readJsonOrNull(request, API_JSON_MAX_BYTES)) as {
    token?: unknown;
    code?: unknown;
  } | null;

  const result = await acceptSchoolInvitation({
    userId,
    userEmail: session.email,
    userRole: session.role,
    token: typeof body?.token === "string" ? body.token : null,
    code: typeof body?.code === "string" ? body.code : null,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    joined: true,
    schoolName: result.schoolName,
    alreadyMember: result.alreadyMember,
  });
}
