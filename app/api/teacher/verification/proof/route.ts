import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireTeacherUser } from "@/lib/teacher-access";
import { submitSchoolProof } from "@/lib/teacher-verification";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const schema = z.object({
  fileUrl: z.string().trim().min(1).max(255),
  fileName: z.string().trim().min(1).max(180),
  schoolName: z.string().trim().min(2).max(120),
});

export async function POST(request: NextRequest) {
  const auth = await requireTeacherUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  const parsed = schema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Indique l'école et joins un justificatif PDF ou image." },
      { status: 400 },
    );
  }

  const result = await submitSchoolProof({
    userId: auth.userId,
    fileUrl: parsed.data.fileUrl,
    fileName: parsed.data.fileName,
    schoolName: parsed.data.schoolName,
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result, { status: 201 });
}
