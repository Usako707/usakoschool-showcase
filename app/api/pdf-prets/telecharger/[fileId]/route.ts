import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { createReadyPdfDisk } from "@/lib/packs/ready-pdf-pack-files";
import { authorizePdfFileDownload } from "@/lib/packs/ready-pdf-purchase-store";
import { slugify } from "@/lib/packs/ready-pdf-packs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Téléchargement d'un PDF acheté : jeton signé, ou compte propriétaire de l'achat.
// Le nom interne du fichier n'est jamais renvoyé.
export async function GET(request: NextRequest, context: { params: Promise<{ fileId: string }> }) {
  const { fileId } = await context.params;
  const token = request.nextUrl.searchParams.get("jeton");
  const session = await getRequestSession(request);
  const allowed = await authorizePdfFileDownload({
    fileId,
    token,
    userId: session?.sub ?? null,
    email: session?.email ?? null,
  });
  if ("error" in allowed) {
    return NextResponse.json({ error: allowed.error }, { status: allowed.status });
  }

  const bytes = await createReadyPdfDisk().read(allowed.fileKey);
  if (!bytes) return NextResponse.json({ error: "Fichier introuvable." }, { status: 404 });

  const fileName = `${slugify(allowed.downloadName) || "pack"}.pdf`;
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
