import { NextRequest, NextResponse } from "next/server";

import { requireAtelierUser } from "@/lib/teacher-access";
import { deleteStoredTeacherImage, readStoredTeacherImage } from "@/lib/teacher-images/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ imageId: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const auth = await requireAtelierUser(request);
  if ("error" in auth) {
    return auth.error;
  }

  const { imageId } = await context.params;
  const result = await readStoredTeacherImage(auth.userId, imageId);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return new NextResponse(new Uint8Array(Buffer.from(result.image.bytes)), {
    status: 200,
    headers: {
      "Content-Type": result.image.mimeType,
      "Content-Length": String(result.image.bytes.byteLength),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `inline; filename="${result.image.fileName}"`,
    },
  });
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const auth = await requireAtelierUser(request);
  if ("error" in auth) {
    return auth.error;
  }

  const { imageId } = await context.params;
  const result = await deleteStoredTeacherImage(auth.userId, imageId);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result);
}
