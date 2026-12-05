import { NextResponse } from "next/server";

import { createReadyPdfDisk } from "@/lib/packs/ready-pdf-pack-files";
import { UPLOADED_PREVIEW_NAME } from "@/lib/packs/ready-pdf-packs";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

// Aperçus publics des packs PDF. Seuls les noms apercu-... sont servis, jamais un PDF.
export async function GET(_request: Request, context: { params: Promise<{ file: string }> }) {
  const { file } = await context.params;
  if (!UPLOADED_PREVIEW_NAME.test(file)) {
    return NextResponse.json({ error: "Aperçu introuvable." }, { status: 404 });
  }
  const bytes = await createReadyPdfDisk().read(file);
  if (!bytes) return NextResponse.json({ error: "Aperçu introuvable." }, { status: 404 });

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": TYPES[file.slice(file.lastIndexOf(".") + 1)] ?? "application/octet-stream",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
