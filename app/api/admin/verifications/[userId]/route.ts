import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { reviewSchoolProof } from "@/lib/teacher-verification";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const schema = z.object({
  decision: z.enum(["approve", "reject"]),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ userId: string }> },
) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (session.role !== "admin") {
    return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }

  const { userId: rawUserId } = await context.params;
  const userId = parseIdToBigInt(rawUserId);

  if (!userId) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const parsed = schema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));

  if (!parsed.success) {
    return NextResponse.json({ error: "Décision invalide." }, { status: 400 });
  }

  const result = await reviewSchoolProof({
    userId,
    approve: parsed.data.decision === "approve",
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result);
}
