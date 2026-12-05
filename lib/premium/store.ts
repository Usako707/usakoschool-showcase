import { Prisma } from "@prisma/client";

import { hasPremiumGrant } from "@/lib/admin/grant-store";
import { prisma } from "@/lib/db";
import { isEffectivelyPremium } from "@/lib/premium/access";
import { hasActiveSchoolPremium } from "@/lib/school/store";
import {
  isPremium,
  nextPremiumAccount,
  parsePremiumWebhookEvent,
  type PremiumAccount,
  type PremiumApplyInput,
} from "@/lib/premium/subscription";

export type PremiumUserFields = PremiumAccount & { id: bigint };

const PREMIUM_SELECT = {
  id: true,
  stripeCustomerId: true,
  stripeSubscriptionId: true,
  premiumStatus: true,
  premiumCurrentPeriodEnd: true,
} as const;

function asAccount(row: PremiumAccount): PremiumAccount {
  return {
    stripeCustomerId: row.stripeCustomerId,
    stripeSubscriptionId: row.stripeSubscriptionId,
    premiumStatus: row.premiumStatus,
    premiumCurrentPeriodEnd: row.premiumCurrentPeriodEnd,
  };
}

export function isPremiumUser(row: PremiumAccount | null | undefined, now = new Date()): boolean {
  if (!row) return false;
  return isPremium(row, now);
}

export type EffectivePremiumAccount = PremiumAccount & { role?: string | null };

async function roleForEffectivePremium(
  userId: bigint,
  row: EffectivePremiumAccount | null | undefined,
): Promise<string | null | undefined> {
  if (row && "role" in row) return row.role;
  const found = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  return found?.role;
}

export async function hasEffectivePremium(
  userId: bigint,
  row: EffectivePremiumAccount | null | undefined,
  now = new Date(),
): Promise<boolean> {
  const role = await roleForEffectivePremium(userId, row);
  if (isEffectivelyPremium({ role, stripePremium: isPremiumUser(row, now) })) {
    return true;
  }
  return isEffectivelyPremium({
    role,
    schoolPremium: await hasActiveSchoolPremium(userId, now),
    grantPremium: await hasPremiumGrant(userId, now),
  });
}

/**
 * Droit Premium d'une personne connectée, calculé côté serveur à partir de la base
 * (rôle admin, abonnement Stripe, siège École ou Premium offert).
 * Un compte introuvable n'a jamais Premium.
 */
export async function userHasEffectivePremium(userId: bigint, now = new Date()): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      stripeCustomerId: true,
      stripeSubscriptionId: true,
      premiumStatus: true,
      premiumCurrentPeriodEnd: true,
    },
  });
  if (!user) return false;
  return hasEffectivePremium(userId, user, now);
}

export async function findPremiumAccountByUserId(
  userId: bigint,
): Promise<PremiumUserFields | null> {
  return prisma.user.findUnique({
    where: { id: userId },
    select: PREMIUM_SELECT,
  });
}

async function findUserForEvent(event: PremiumApplyInput): Promise<PremiumUserFields | null> {
  if (event.userId) {
    const byId = await prisma.user.findUnique({
      where: { id: BigInt(event.userId) },
      select: PREMIUM_SELECT,
    });
    if (byId) return byId;
  }
  if (event.subscriptionId) {
    const bySub = await prisma.user.findUnique({
      where: { stripeSubscriptionId: event.subscriptionId },
      select: PREMIUM_SELECT,
    });
    if (bySub) return bySub;
  }
  if (event.customerId) {
    return prisma.user.findUnique({
      where: { stripeCustomerId: event.customerId },
      select: PREMIUM_SELECT,
    });
  }
  return null;
}

// Applique un événement d'abonnement au compte concerné. Rejouer le même
// événement écrit les mêmes valeurs : aucun second abonnement n'est créé.
export async function applyPremiumEvent(
  event: PremiumApplyInput,
): Promise<{ ok: true } | { error: string }> {
  const user = await findUserForEvent(event);
  if (!user) return { error: "Compte introuvable pour cet abonnement." };

  const next = nextPremiumAccount(asAccount(user), event);

  // Le client Stripe est déjà rattaché à un autre compte : on n'écrase pas.
  if (next.stripeCustomerId && next.stripeCustomerId !== user.stripeCustomerId) {
    const taken = await prisma.user.findUnique({
      where: { stripeCustomerId: next.stripeCustomerId },
      select: { id: true },
    });
    if (taken && taken.id !== user.id) {
      return { error: "Client Stripe déjà rattaché à un autre compte." };
    }
  }
  if (next.stripeSubscriptionId && next.stripeSubscriptionId !== user.stripeSubscriptionId) {
    const taken = await prisma.user.findUnique({
      where: { stripeSubscriptionId: next.stripeSubscriptionId },
      select: { id: true },
    });
    if (taken && taken.id !== user.id) {
      return { error: "Abonnement Stripe déjà rattaché à un autre compte." };
    }
  }

  try {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        stripeCustomerId: next.stripeCustomerId,
        stripeSubscriptionId: next.stripeSubscriptionId,
        premiumStatus: next.premiumStatus,
        premiumCurrentPeriodEnd: next.premiumCurrentPeriodEnd,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { error: "Conflit d'identifiant Stripe." };
    }
    throw error;
  }
  return { ok: true };
}

export async function handlePremiumWebhookEvent(
  eventType: string,
  object: Record<string, unknown>,
  livemode: unknown,
  expectLive: boolean,
): Promise<{ status: number; body: { ok?: boolean; error?: string } }> {
  const parsed = parsePremiumWebhookEvent(eventType, object, livemode, expectLive);
  if (!parsed.ok) {
    if (parsed.ignore) return { status: 200, body: { ok: true } };
    return { status: 400, body: { error: parsed.error } };
  }
  const applied = await applyPremiumEvent(parsed.data);
  if ("error" in applied) return { status: 400, body: { error: applied.error } };
  return { status: 200, body: { ok: true } };
}
