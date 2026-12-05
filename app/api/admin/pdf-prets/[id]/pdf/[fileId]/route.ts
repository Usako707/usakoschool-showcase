import { NextRequest, NextResponse } from "next/server";

import { parsePackId, requireAdmin } from "@/lib/packs/ready-pdf-admin";
import { createReadyPdfDisk } from "@/lib/packs/ready-pdf-pack-files";
import { findReadyPdfPack } from "@/lib/packs/ready-pdf-pack-store";
import { slugify } from "@/lib/packs/ready-pdf-packs";

export const dynamic = "force-dynamic";

// Téléchargement d'un PDF privé d'un pack, réservé aux administrateurs.
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string; fileId: string }> },
) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const params = await context.params;
  const id = parsePackId(params.id);
  const pack = id === null ? null : await findReadyPdfPack(id);
  const file = pack?.files.find((item) => item.id === params.fileId);
  const bytes = file ? await createReadyPdfDisk().read(file.fileKey) : null;
  if (!pack || !file || !bytes) {
    return NextResponse.json({ error: "PDF introuvable." }, { status: 404 });
  }

  const fileName = `${slugify(file.name) || pack.slug}.pdf`;
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
