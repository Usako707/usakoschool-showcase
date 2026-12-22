import { NextRequest, NextResponse } from "next/server";

import { prisma } from "@/lib/db";
import { getForumClientIp } from "@/lib/forum";
import { readJsonWithLimit } from "@/lib/http/body-size";
import {
  isUpcomingLevel,
  isWaitlistEmail,
  joinLevelWaitlist,
  WAITLIST_PUBLIC_MESSAGE,
} from "@/lib/packs/level-waitlist";
import { checkRateLimit, recordRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// Inscription a l'alerte d'ouverture d'un niveau. La reponse est toujours la
// meme phrase pour ne pas reveler si l'adresse est deja inscrite.
export async function POST(request: NextRequest) {
  const read = await readJsonWithLimit(request, 16 * 1024);
  if (!read.ok) {
    return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });
  }
  const body = (read.data ?? null) as {
    email?: unknown;
    level?: unknown;
    newsletter?: unknown;
  } | null;

  const rawEmail = typeof body?.email === "string" ? body.email : "";
  if (!isWaitlistEmail(rawEmail)) {
    return NextResponse.json({ error: "Indique une adresse e-mail valide." }, { status: 400 });
  }

  const rawLevel = typeof body?.level === "string" ? body.level.trim().toUpperCase() : "";
  if (!isUpcomingLevel(rawLevel)) {
    return NextResponse.json({ error: "Ce niveau n'est pas sur la liste." }, { status: 400 });
  }

  const newsletterConsent = body?.newsletter === true;

  const ipAddress = getForumClientIp(request);
  const limited = await checkRateLimit({ action: "level_waitlist", ipAddress });
  if (!limited.ok) {
    return NextResponse.json({ error: limited.error }, { status: limited.status });
  }
  await recordRateLimit(prisma, { action: "level_waitlist", ipAddress });

  try {
    await joinLevelWaitlist({
      email: rawEmail,
      level: rawLevel,
      newsletterConsent,
      ipAddress,
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Liste d'attente indisponible");
    return NextResponse.json(
      { error: "La demande n'a pas pu être enregistrée. Réessaie dans un moment." },
      { status: 503 },
    );
  }

  return NextResponse.json({ message: WAITLIST_PUBLIC_MESSAGE });
}
