import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/db";

/**
 * Durable quotas live in `rate_limit_events` (MySQL).
 * A short in-memory cooldown still filters forum bursts on one instance.
 * These rows are the hard stop shared by every server process.
 * Limits are school-sized: a teacher can share with a group, and several
 * accounts can be created from one school connection, without leaving the
 * door open to a flood.
 */

export type RateAction =
  | "share_send"
  | "contact_request"
  | "register"
  | "forum_topic"
  | "forum_comment"
  | "verification_code"
  | "email_code"
  | "proof_upload"
  | "sponsorship"
  | "resource_keep_copy"
  | "purchase_resend"
  | "level_waitlist"
  | "login_failure";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const LIMITS: Record<
  RateAction,
  {
    user?: { hour: number; day: number };
    ip?: { hour: number; day: number; minIntervalMs?: number };
    hourMessage: string;
    dayMessage: string;
    intervalMessage?: string;
  }
> = {
  share_send: {
    user: { hour: 30, day: 80 },
    hourMessage: "Tu as atteint la limite de partages pour cette heure. Réessaie plus tard.",
    dayMessage: "Tu as atteint la limite de partages pour aujourd'hui. Réessaie demain.",
  },
  contact_request: {
    user: { hour: 10, day: 25 },
    hourMessage:
      "Tu as atteint la limite de demandes de contact pour cette heure. Réessaie plus tard.",
    dayMessage: "Tu as atteint la limite de demandes de contact pour aujourd'hui. Réessaie demain.",
  },
  level_waitlist: {
    ip: { hour: 8, day: 20, minIntervalMs: 5_000 },
    hourMessage: "Trop de demandes depuis cette connexion. Réessaie plus tard.",
    dayMessage: "Trop de demandes depuis cette connexion aujourd'hui. Réessaie demain.",
    intervalMessage: "Patiente quelques secondes avant une nouvelle demande.",
  },
  register: {
    ip: { hour: 10, day: 30, minIntervalMs: 15_000 },
    hourMessage: "Trop d'inscriptions depuis cette connexion. Réessaie plus tard.",
    dayMessage: "Trop d'inscriptions depuis cette connexion aujourd'hui. Réessaie demain.",
    intervalMessage: "Patiente quelques secondes avant une nouvelle inscription.",
  },
  forum_topic: {
    user: { hour: 8, day: 20 },
    ip: { hour: 15, day: 40 },
    hourMessage: "Tu publies trop de sujets. Réessaie plus tard.",
    dayMessage: "Tu as atteint la limite de sujets pour aujourd'hui. Réessaie demain.",
  },
  forum_comment: {
    user: { hour: 40, day: 150 },
    ip: { hour: 80, day: 300 },
    hourMessage: "Tu publies trop de réponses. Réessaie plus tard.",
    dayMessage: "Tu as atteint la limite de réponses pour aujourd'hui. Réessaie demain.",
  },
  email_code: {
    user: { hour: 3, day: 8 },
    ip: { hour: 10, day: 20, minIntervalMs: 60_000 },
    hourMessage: "Tu as demandé trop de codes pour cette heure. Réessaie plus tard.",
    dayMessage: "Tu as demandé trop de codes pour aujourd'hui. Réessaie demain.",
    intervalMessage: "Patiente une minute avant un nouveau code.",
  },
  verification_code: {
    user: { hour: 3, day: 8 },
    ip: { hour: 10, day: 20, minIntervalMs: 60_000 },
    hourMessage: "Tu as demandé trop de codes pour cette heure. Réessaie plus tard.",
    dayMessage: "Tu as demandé trop de codes pour aujourd'hui. Réessaie demain.",
    intervalMessage: "Patiente une minute avant un nouveau code.",
  },
  proof_upload: {
    user: { hour: 2, day: 3 },
    hourMessage: "Tu as envoyé trop de justificatifs pour cette heure. Réessaie plus tard.",
    dayMessage: "Tu as envoyé trop de justificatifs pour aujourd'hui. Réessaie demain.",
  },
  sponsorship: {
    user: { hour: 3, day: 8 },
    hourMessage: "Tu as parrainé trop de comptes pour cette heure. Réessaie plus tard.",
    dayMessage: "Tu as atteint la limite de parrainages pour aujourd'hui. Réessaie demain.",
  },
  resource_keep_copy: {
    user: { hour: 20, day: 40 },
    hourMessage: "Tu as gardé trop de copies pour cette heure. Réessaie plus tard.",
    dayMessage: "Tu as atteint la limite de copies pour aujourd'hui. Réessaie demain.",
  },
  purchase_resend: {
    ip: { hour: 8, day: 20, minIntervalMs: 15_000 },
    hourMessage: "Tu as demandé trop de liens pour cette heure. Réessaie plus tard.",
    dayMessage: "Tu as demandé trop de liens pour aujourd'hui. Réessaie demain.",
    intervalMessage: "Patiente quelques secondes avant une nouvelle demande.",
  },
  // Échecs de connexion : par compte visé et par connexion internet.
  // Une connexion réussie n'est pas comptée.
  login_failure: {
    user: { hour: 15, day: 50 },
    ip: { hour: 30, day: 100 },
    hourMessage: "Trop d'essais de connexion. Patiente un peu avant de réessayer.",
    dayMessage: "Trop d'essais de connexion aujourd'hui. Réessaie demain.",
  },
};

const PUBLIC_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "yahoo.com",
  "yahoo.fr",
  "orange.fr",
  "wanadoo.fr",
  "free.fr",
  "sfr.fr",
  "laposte.net",
  "icloud.com",
  "me.com",
  "proton.me",
  "protonmail.com",
  "gmx.fr",
  "gmx.com",
  "bbox.fr",
]);

const DOMAIN_DAILY_CAP = 12;

export function emailDomain(email: string) {
  const domain = email.toLowerCase().trim().split("@")[1] ?? "";
  return domain;
}

export async function assertEmailDomainQuota(email: string) {
  const domain = emailDomain(email);

  if (!domain || PUBLIC_EMAIL_DOMAINS.has(domain)) {
    return null;
  }

  const since = new Date(Date.now() - DAY_MS);
  const created = await prisma.user.count({
    where: {
      email: { endsWith: `@${domain}` },
      createdAt: { gte: since },
    },
  });

  if (created >= DOMAIN_DAILY_CAP) {
    return {
      error: "Trop de comptes créés pour ce domaine email aujourd'hui. Réessaie demain.",
      status: 429 as const,
    };
  }

  return null;
}

async function countSince(where: Prisma.RateLimitEventWhereInput, since: Date) {
  return prisma.rateLimitEvent.count({
    where: { ...where, createdAt: { gte: since } },
  });
}

export async function checkRateLimit(params: {
  action: RateAction;
  userId?: bigint;
  ipAddress?: string;
  amount?: number;
}) {
  const amount = params.amount ?? 1;
  const rule = LIMITS[params.action];
  const now = Date.now();

  await prisma.rateLimitEvent.deleteMany({
    where: { createdAt: { lt: new Date(now - 2 * DAY_MS) } },
  });

  if (rule.ip?.minIntervalMs && params.ipAddress) {
    const latest = await prisma.rateLimitEvent.findFirst({
      where: { action: params.action, ipAddress: params.ipAddress },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });

    if (latest && now - latest.createdAt.getTime() < rule.ip.minIntervalMs) {
      return {
        ok: false as const,
        error: rule.intervalMessage ?? rule.hourMessage,
        status: 429 as const,
      };
    }
  }

  const scopes: Array<{
    where: Prisma.RateLimitEventWhereInput;
    window: { hour: number; day: number };
  }> = [];

  if (rule.user && params.userId) {
    scopes.push({ where: { action: params.action, userId: params.userId }, window: rule.user });
  }

  if (rule.ip && params.ipAddress) {
    scopes.push({ where: { action: params.action, ipAddress: params.ipAddress }, window: rule.ip });
  }

  for (const scope of scopes) {
    const [hourCount, dayCount] = await Promise.all([
      countSince(scope.where, new Date(now - HOUR_MS)),
      countSince(scope.where, new Date(now - DAY_MS)),
    ]);

    if (hourCount + amount > scope.window.hour) {
      return { ok: false as const, error: rule.hourMessage, status: 429 as const };
    }

    if (dayCount + amount > scope.window.day) {
      return { ok: false as const, error: rule.dayMessage, status: 429 as const };
    }
  }

  return { ok: true as const };
}

export async function recordRateLimit(
  tx: Prisma.TransactionClient | typeof prisma,
  params: { action: RateAction; userId?: bigint; ipAddress?: string; amount?: number },
) {
  const amount = Math.max(1, params.amount ?? 1);
  await tx.rateLimitEvent.createMany({
    data: Array.from({ length: amount }, () => ({
      action: params.action,
      userId: params.userId,
      ipAddress: params.ipAddress ?? null,
    })),
  });
}
