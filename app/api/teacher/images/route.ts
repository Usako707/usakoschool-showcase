import { NextRequest, NextResponse } from "next/server";

import { requireAtelierUser } from "@/lib/teacher-access";
import { readFormDataWithLimit } from "@/lib/http/body-size";
import { TEACHER_IMAGE_MAX_BYTES } from "@/lib/teacher-images/format";
import { listStoredTeacherImages, uploadStoredTeacherImage } from "@/lib/teacher-images/store";
import { toClientImage } from "@/lib/teacher-images/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireAtelierUser(request);
  if ("error" in auth) {
    return auth.error;
  }

  const result = await listStoredTeacherImages(auth.userId);
  return NextResponse.json({ images: result.images.map(toClientImage) });
}

export async function POST(request: NextRequest) {
  const auth = await requireAtelierUser(request);
  if ("error" in auth) {
    return auth.error;
  }

  // Marge de 64 Ko pour l'enveloppe multipart.
  const read = await readFormDataWithLimit(request, TEACHER_IMAGE_MAX_BYTES + 64 * 1024);
  if (!read.ok && read.reason === "too_large") {
    return NextResponse.json({ error: "L'image dépasse 2 Mo." }, { status: 413 });
  }

  const form = read.ok ? read.form : null;
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Choisis une image." }, { status: 400 });
  }
  if (file.size > TEACHER_IMAGE_MAX_BYTES) {
    return NextResponse.json({ error: "L'image dépasse 2 Mo." }, { status: 400 });
  }

  const result = await uploadStoredTeacherImage(
    auth.userId,
    new Uint8Array(await file.arrayBuffer()),
  );
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ image: toClientImage(result.image) }, { status: 201 });
}
