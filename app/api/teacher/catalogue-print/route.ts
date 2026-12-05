import { NextRequest, NextResponse } from "next/server";

import { preparePrintImage } from "@/lib/images/print-image";
import { resolveSiteGalleryPath } from "@/lib/site-gallery";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const src = request.nextUrl.searchParams.get("src") ?? "";
  const filePath = resolveSiteGalleryPath(src);
  if (!filePath) {
    return NextResponse.json({ error: "Image catalogue introuvable." }, { status: 400 });
  }

  try {
    const image = await preparePrintImage(filePath);
    const copy = new ArrayBuffer(image.file.byteLength);
    new Uint8Array(copy).set(image.file);
    return new NextResponse(new Uint8Array(copy), {
      status: 200,
      headers: {
        "Content-Type": image.mimeType,
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Impossible de préparer l'image." }, { status: 500 });
  }
}
