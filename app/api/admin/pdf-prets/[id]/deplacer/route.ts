import { NextRequest, NextResponse } from "next/server";

import { readJsonOrNull } from "@/lib/http/body-size";
import { parsePackId, requireAdmin } from "@/lib/packs/ready-pdf-admin";
import { moveReadyPdfPack } from "@/lib/packs/ready-pdf-pack-store";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const id = parsePackId((await context.params).id);
  const body = (await readJsonOrNull(request)) as { direction?: unknown } | null;
  if (id === null || (body?.direction !== "haut" && body?.direction !== "bas")) {
    return NextResponse.json({ error: "Données invalides." }, { status: 400 });
  }
  const moved = await moveReadyPdfPack(id, body.direction);
  if (!moved) return NextResponse.json({ error: "Déplacement impossible." }, { status: 400 });
  return NextResponse.json({ ok: true });
}
