import { NextRequest, NextResponse } from "next/server";

import { RENDER_MAX_BODY_BYTES } from "@/lib/fiches/render";
import { renderFichePdfForUser } from "@/lib/fiches/render-server";
import { BODY_TOO_LARGE_MESSAGE, readJsonWithLimit } from "@/lib/http/body-size";
import { takeFicheRenderSlot } from "@/lib/http/render-limit";
import { requireAtelierUser } from "@/lib/teacher-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Export PDF d'une fiche de l'atelier. Le droit Premium est contrôlé ici, côté
// serveur, à chaque demande : voir lib/fiches/render.ts.
export async function POST(request: NextRequest) {
  const auth = await requireAtelierUser(request);
  if ("error" in auth) {
    return auth.error;
  }

  if (!takeFicheRenderSlot(auth.userId.toString())) {
    return NextResponse.json(
      { error: "Trop de PDF demandés d'un coup. Réessaie dans une minute." },
      { status: 429 },
    );
  }

  const read = await readJsonWithLimit(request, RENDER_MAX_BODY_BYTES);
  if (!read.ok) {
    return NextResponse.json(
      { error: read.reason === "too_large" ? BODY_TOO_LARGE_MESSAGE : "Demande illisible." },
      { status: read.reason === "too_large" ? 413 : 400 },
    );
  }

  const result = await renderFichePdfForUser(auth.userId, read.data);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return new NextResponse(new Uint8Array(result.bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(result.bytes.byteLength),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Fiche-Filename": result.fileName,
    },
  });
}
