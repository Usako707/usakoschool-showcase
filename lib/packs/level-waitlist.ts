import { prisma } from "@/lib/db";
import { UPCOMING_PACK_LEVELS } from "@/lib/packs/ready-pdf-pack-filter";

export const WAITLIST_MAX_EMAIL_LENGTH = 191;

// Reponse unique quelle que soit l'issue : on ne revele jamais si une adresse
// est deja inscrite.
export const WAITLIST_PUBLIC_MESSAGE =
  "C'est noté. Tu recevras un e-mail dès que ce niveau sera en ligne.";

export function normalizeWaitlistEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isWaitlistEmail(raw: string): boolean {
  const email = normalizeWaitlistEmail(raw);
  return email.length <= WAITLIST_MAX_EMAIL_LENGTH && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function isUpcomingLevel(raw: string): raw is (typeof UPCOMING_PACK_LEVELS)[number] {
  return (UPCOMING_PACK_LEVELS as readonly string[]).includes(raw);
}

// Inscription idempotente : une meme adresse peut redemander le meme niveau
// sans creer de doublon. Le consentement a la lettre d'information ne se
// retire jamais tout seul : il ne passe de false a true que si la personne
// coche la case, jamais l'inverse par une seconde demande sans la case.
export async function joinLevelWaitlist(params: {
  email: string;
  level: string;
  newsletterConsent: boolean;
  ipAddress?: string | null;
}) {
  const email = normalizeWaitlistEmail(params.email);
  const consentIp = params.ipAddress ? params.ipAddress.slice(0, 64) : null;

  const existing = await prisma.levelWaitlist.findUnique({
    where: { email_level: { email, level: params.level } },
    select: { id: true, newsletterConsent: true },
  });

  if (!existing) {
    await prisma.levelWaitlist.create({
      data: {
        email,
        level: params.level,
        newsletterConsent: params.newsletterConsent,
        consentIp,
      },
    });
    return;
  }

  if (params.newsletterConsent && !existing.newsletterConsent) {
    await prisma.levelWaitlist.update({
      where: { id: existing.id },
      data: { newsletterConsent: true, consentAt: new Date(), consentIp },
    });
  }
}

export type WaitlistEntry = {
  email: string;
  level: string;
  newsletterConsent: boolean;
  consentAt: string;
  createdAt: string;
  notifiedAt: string | null;
};

export const WAITLIST_PAGE_SIZE = 200;

// Liste pour l'administration. Le niveau est verifie avant la requete : une
// valeur inventee ne descend jamais jusqu'a la base.
export async function listWaitlist(params?: { level?: string; newsletterOnly?: boolean }) {
  const where: { level?: string; newsletterConsent?: boolean } = {};
  if (params?.level && isUpcomingLevel(params.level)) where.level = params.level;
  if (params?.newsletterOnly) where.newsletterConsent = true;

  const rows = await prisma.levelWaitlist.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: WAITLIST_PAGE_SIZE,
    select: {
      email: true,
      level: true,
      newsletterConsent: true,
      consentAt: true,
      createdAt: true,
      notifiedAt: true,
    },
  });

  return rows.map(
    (row): WaitlistEntry => ({
      email: row.email,
      level: row.level,
      newsletterConsent: row.newsletterConsent,
      consentAt: row.consentAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
      notifiedAt: row.notifiedAt ? row.notifiedAt.toISOString() : null,
    }),
  );
}

// Un compte par niveau, le nombre restant a prevenir, et les accords a la
// lettre d'information. "pending" est le seul chiffre qui compte avant un
// envoi : les deja prevenus ne doivent jamais recevoir deux fois.
export async function countWaitlistByLevel() {
  const [groups, pendingGroups, newsletter] = await Promise.all([
    prisma.levelWaitlist.groupBy({ by: ["level"], _count: { _all: true } }),
    prisma.levelWaitlist.groupBy({
      by: ["level"],
      where: { notifiedAt: null },
      _count: { _all: true },
    }),
    prisma.levelWaitlist.count({ where: { newsletterConsent: true } }),
  ]);
  const byLevel: Record<string, number> = {};
  const pendingByLevel: Record<string, number> = {};
  for (const level of UPCOMING_PACK_LEVELS) {
    byLevel[level] = 0;
    pendingByLevel[level] = 0;
  }
  for (const group of groups) byLevel[group.level] = group._count._all;
  for (const group of pendingGroups) pendingByLevel[group.level] = group._count._all;
  const total = Object.values(byLevel).reduce((sum, count) => sum + count, 0);
  return { byLevel, pendingByLevel, newsletter, total };
}

// Une valeur qui commence par =, +, - ou @ est lue comme une formule par
// Excel et LibreOffice. On la neutralise avec une apostrophe.
export function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildWaitlistCsv(entries: WaitlistEntry[]): string {
  const header = ["E-mail", "Niveau", "Lettre d'information", "Date de l'accord", "Inscription"];
  const lines = [header.map(escapeCsvCell).join(";")];
  for (const entry of entries) {
    lines.push(
      [
        entry.email,
        entry.level,
        entry.newsletterConsent ? "oui" : "non",
        entry.consentAt.slice(0, 16).replace("T", " "),
        entry.createdAt.slice(0, 16).replace("T", " "),
      ]
        .map(escapeCsvCell)
        .join(";"),
    );
  }
  // Le BOM evite les accents casses a l'ouverture dans Excel.
  return `\ufeff${lines.join("\r\n")}\r\n`;
}
