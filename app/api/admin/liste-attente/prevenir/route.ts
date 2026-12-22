import { NextRequest, NextResponse } from "next/server";

import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/admin/grant-store";
import { requireAdminWrite } from "@/lib/admin/admin-session";
import { readJsonWithLimit } from "@/lib/http/body-size";
import { siteUrlFromRequest } from "@/lib/http/site-url";
import { isUpcomingLevel } from "@/lib/packs/level-waitlist";
import {
  countPendingForLevel,
  notifyLevelWaitlist,
  sendLevelOpeningPreview,
} from "@/lib/packs/level-waitlist-notify";

export const dynamic = "force-dynamic";

// Previent la liste d'attente d'un niveau. Deux modes : un essai vers la seule
// adresse de l'administratrice, et l'envoi reel.
export async function POST(request: NextRequest) {
  const guard = await requireAdminWrite(request);
  if ("denied" in guard) return guard.denied;

  const read = await readJsonWithLimit(request, 4 * 1024);
  if (!read.ok) {
    return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });
  }
  const body = (read.data ?? null) as { level?: unknown; essai?: unknown } | null;

  const level = typeof body?.level === "string" ? body.level.trim().toUpperCase() : "";
  if (!isUpcomingLevel(level)) {
    return NextResponse.json({ error: "Ce niveau n'est pas sur la liste." }, { status: 400 });
  }

  const siteUrl = siteUrlFromRequest(request);

  if (body?.essai === true) {
    const preview = await sendLevelOpeningPreview({
      to: guard.actor.email,
      level,
      siteUrl,
    });
    if (!preview.ok) {
      return NextResponse.json({ error: preview.error }, { status: 502 });
    }
    return NextResponse.json({
      essai: true,
      message: `Un exemplaire est parti vers ${guard.actor.email}. Personne d'autre n'a été prévenu.`,
    });
  }

  const attendus = await countPendingForLevel(level);
  if (attendus === 0) {
    return NextResponse.json({ error: "Personne n'attend ce niveau." }, { status: 400 });
  }

  const result = await notifyLevelWaitlist({ level, siteUrl });

  await prisma.$transaction(async (tx) => {
    await recordAudit(tx, guard.actor, {
      action: "level_waitlist_notify",
      details: {
        level,
        sent: result.sent,
        failed: result.failed,
        remaining: result.remaining,
      },
    });
  });

  return NextResponse.json({
    essai: false,
    ...result,
    message:
      result.remaining > 0
        ? `${result.sent} personne(s) prévenue(s). Il en reste ${result.remaining} : relance le bouton.`
        : `${result.sent} personne(s) prévenue(s). La liste du ${level} est vide.`,
  });
}
