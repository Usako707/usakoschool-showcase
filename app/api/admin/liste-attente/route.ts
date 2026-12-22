import { NextRequest, NextResponse } from "next/server";

import { requireAdminRead } from "@/lib/admin/admin-session";
import { countWaitlistByLevel, listWaitlist } from "@/lib/packs/level-waitlist";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const refus = await requireAdminRead(request);
  if (refus) return refus;

  const params = request.nextUrl.searchParams;
  const level = params.get("niveau") ?? undefined;
  const newsletterOnly = params.get("lettre") === "1";

  const [entries, counts] = await Promise.all([
    listWaitlist({ level, newsletterOnly }),
    countWaitlistByLevel(),
  ]);

  return NextResponse.json({ entries, counts });
}
