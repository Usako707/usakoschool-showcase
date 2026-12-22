import { prisma } from "@/lib/db";
import { deliverMail } from "@/lib/mail";
import { buildLevelOpeningMail } from "@/lib/mail-template";
import { isUpcomingLevel } from "@/lib/packs/level-waitlist";

// Taille d'un envoi. Au-dela, l'administration rappelle le bouton : on evite
// de saturer le SMTP mutualise et de finir classe en courrier indesirable.
export const NOTIFY_BATCH_SIZE = 50;

export type NotifyResult = {
  sent: number;
  failed: number;
  remaining: number;
};

// Envoi d'essai : part vers une seule adresse et ne marque jamais personne.
export async function sendLevelOpeningPreview(params: {
  to: string;
  level: string;
  siteUrl: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const mail = buildLevelOpeningMail({ level: params.level, siteUrl: params.siteUrl });
  const delivery = await deliverMail({
    to: params.to,
    subject: `[Essai] ${mail.subject}`,
    text: mail.text,
    html: mail.html,
  });
  return delivery.ok ? { ok: true } : { ok: false, error: delivery.error };
}

// Previent ceux qui attendent ce niveau et ne l'ont pas encore ete. Une ligne
// n'est marquee que si son envoi a reussi : un echec laisse la personne dans
// la liste pour le prochain lot.
export async function notifyLevelWaitlist(params: {
  level: string;
  siteUrl: string;
}): Promise<NotifyResult> {
  if (!isUpcomingLevel(params.level)) {
    return { sent: 0, failed: 0, remaining: 0 };
  }

  const pending = await prisma.levelWaitlist.findMany({
    where: { level: params.level, notifiedAt: null },
    orderBy: { createdAt: "asc" },
    take: NOTIFY_BATCH_SIZE,
    select: { id: true, email: true },
  });

  const mail = buildLevelOpeningMail({ level: params.level, siteUrl: params.siteUrl });
  const delivres: bigint[] = [];
  let failed = 0;

  for (const row of pending) {
    const delivery = await deliverMail({
      to: row.email,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    });
    if (delivery.ok) {
      delivres.push(row.id);
    } else {
      failed += 1;
    }
  }

  if (delivres.length > 0) {
    await prisma.levelWaitlist.updateMany({
      where: { id: { in: delivres } },
      data: { notifiedAt: new Date() },
    });
  }

  const remaining = await prisma.levelWaitlist.count({
    where: { level: params.level, notifiedAt: null },
  });

  return { sent: delivres.length, failed, remaining };
}

export async function countPendingForLevel(level: string): Promise<number> {
  if (!isUpcomingLevel(level)) return 0;
  return prisma.levelWaitlist.count({ where: { level, notifiedAt: null } });
}
