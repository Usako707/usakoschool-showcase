import { isGrantActive } from "@/lib/admin/grants";
import { prisma } from "@/lib/db";
import { isPremium, PREMIUM_AMOUNT_CENTS } from "@/lib/premium/subscription";

export type PackStat = {
  id: string;
  title: string;
  level: string;
  visible: boolean;
  priceCents: number | null;
  soldAlone: number;
  soldInBundle: number;
  revenueCents: number;
  gifted: number;
};

export async function loadAdminStats(now = new Date()) {
  const since30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const [
    roles,
    newUsers30,
    maybePremium,
    packs,
    purchasesAlone,
    bundleItems,
    revenue,
    revenue30,
    purchases30,
    grants,
  ] = await Promise.all([
    prisma.user.groupBy({ by: ["role"], _count: { _all: true } }),
    prisma.user.count({ where: { createdAt: { gte: since30 } } }),
    prisma.user.findMany({
      where: { premiumStatus: { in: ["active", "trialing", "past_due", "canceled"] } },
      select: {
        role: true,
        stripeCustomerId: true,
        stripeSubscriptionId: true,
        premiumStatus: true,
        premiumCurrentPeriodEnd: true,
      },
    }),
    prisma.readyPdfPack.findMany({
      select: { id: true, title: true, level: true, visible: true, priceCents: true },
    }),
    prisma.readyPdfPackPurchase.groupBy({
      by: ["packId"],
      where: { packId: { not: null } },
      _count: { _all: true },
      _sum: { amountCents: true },
    }),
    prisma.readyPdfPackPurchaseItem.groupBy({ by: ["packId"], _count: { _all: true } }),
    prisma.readyPdfPackPurchase.aggregate({ _sum: { amountCents: true }, _count: { _all: true } }),
    prisma.readyPdfPackPurchase.aggregate({
      where: { createdAt: { gte: since30 } },
      _sum: { amountCents: true },
    }),
    prisma.readyPdfPackPurchase.count({ where: { createdAt: { gte: since30 } } }),
    prisma.adminGrant.findMany({
      where: { revokedAt: null },
      select: { kind: true, packId: true, expiresAt: true, revokedAt: true, userId: true },
    }),
  ]);

  const roleCount = (role: string) => roles.find((row) => row.role === role)?._count._all ?? 0;
  const subscribers = maybePremium.filter((row) => isPremium(row, now));
  const activeGrants = grants.filter((grant) => isGrantActive(grant, now));
  const offeredPremiumUsers = new Set(
    activeGrants
      .filter((grant) => grant.kind === "premium")
      .map((grant) => grant.userId.toString()),
  );

  const alone = new Map(purchasesAlone.map((row) => [String(row.packId), row]));
  const inBundle = new Map(bundleItems.map((row) => [row.packId.toString(), row._count._all]));
  const gifted = new Map<string, number>();
  for (const grant of activeGrants) {
    if (grant.kind !== "pack" || grant.packId === null) continue;
    const key = grant.packId.toString();
    gifted.set(key, (gifted.get(key) ?? 0) + 1);
  }
  const packStats: PackStat[] = packs
    .map((pack) => {
      const key = pack.id.toString();
      const row = alone.get(key);
      return {
        id: key,
        title: pack.title,
        level: pack.level,
        visible: pack.visible,
        priceCents: pack.priceCents,
        soldAlone: row?._count._all ?? 0,
        soldInBundle: inBundle.get(key) ?? 0,
        revenueCents: row?._sum.amountCents ?? 0,
        gifted: gifted.get(key) ?? 0,
      };
    })
    .sort(
      (a, b) =>
        b.soldAlone + b.soldInBundle - (a.soldAlone + a.soldInBundle) ||
        b.revenueCents - a.revenueCents ||
        a.title.localeCompare(b.title),
    );

  return {
    users: {
      total: roleCount("teacher") + roleCount("parent") + roleCount("admin"),
      teachers: roleCount("teacher"),
      parents: roleCount("parent"),
      admins: roleCount("admin"),
      new30: newUsers30,
    },
    premium: {
      paying: subscribers.length,
      payingTeachers: subscribers.filter((row) => row.role === "teacher").length,
      payingParents: subscribers.filter((row) => row.role === "parent").length,
      pastDue: subscribers.filter((row) => row.premiumStatus === "past_due").length,
      cancelingAtPeriodEnd: subscribers.filter((row) => row.premiumStatus === "canceled").length,
      offered: offeredPremiumUsers.size,
      // Estimation : abonnés payants x prix mensuel TTC.
      monthlyCents: subscribers.length * PREMIUM_AMOUNT_CENTS,
    },
    packs: {
      online: packs.filter((pack) => pack.visible).length,
      hidden: packs.filter((pack) => !pack.visible).length,
      purchases: revenue._count._all,
      purchases30,
      revenueCents: revenue._sum.amountCents ?? 0,
      revenue30Cents: revenue30._sum.amountCents ?? 0,
      gifted: activeGrants.filter((grant) => grant.kind === "pack").length,
    },
    packStats,
  };
}
