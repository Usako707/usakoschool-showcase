import { NextRequest, NextResponse } from "next/server";

import { requireAdminRead } from "@/lib/admin/admin-session";
import { buildWaitlistCsv, listWaitlist } from "@/lib/packs/level-waitlist";

export const dynamic = "force-dynamic";

// Export CSV des inscriptions, pour un outil d'envoi d'e-mails.
export async function GET(request: NextRequest) {
  const refus = await requireAdminRead(request);
  if (refus) return refus;

  const params = request.nextUrl.searchParams;
  const entries = await listWaitlist({
    level: params.get("niveau") ?? undefined,
    newsletterOnly: params.get("lettre") === "1",
  });

  const jour = new Date().toISOString().slice(0, 10);
  return new NextResponse(buildWaitlistCsv(entries), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="liste-attente-${jour}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
