import { isGrantActive } from "@/lib/admin/grants";
import { prisma } from "@/lib/db";
import { renderStatsDay } from "@/lib/fiches/render-stats";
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

export type FicheStat = {
  tool: string;
  total: number;
  total30: number;
};

export type FicheRenderGroups = {
  fichesByTool: { tool: string; _sum: { total: number | null } }[];
  fichesByTool30: { tool: string; _sum: { total: number | null } }[];
  fichesByRole: { role: string; _sum: { total: number | null } }[];
  fichesByVariant: { variant: string; _sum: { total: number | null } }[];
};

/**
 * Lit les compteurs de fiches exportées. Si la table `fiche_render_daily`
 * manque ou si la requête échoue, renvoie des listes vides (donc des zéros à
 * l'affichage) : le tableau de bord admin ne doit jamais planter pour une
 * statistique. Le lecteur est remplaçable en test.
 */
export async function loadFicheRenderGroups(
  since30: Date,
  read: (since30: Date) => Promise<FicheRenderGroups> = readFicheRenderGroups,
): Promise<FicheRenderGroups> {
  try {
    return await read(since30);
  } catch (error) {
    console.error("Statistiques des fiches indisponibles :", error);
    return { fichesByTool: [], fichesByTool30: [], fichesByRole: [], fichesByVariant: [] };
  }
}

async function readFicheRenderGroups(since30: Date): Promise<FicheRenderGroups> {
  const [fichesByTool, fichesByTool30, fichesByRole, fichesByVariant] = await Promise.all([
    prisma.ficheRenderDaily.groupBy({ by: ["tool"], _sum: { total: true } }),
    prisma.ficheRenderDaily.groupBy({
      by: ["tool"],
      where: { day: { gte: renderStatsDay(since30) } },
      _sum: { total: true },
    }),
    prisma.ficheRenderDaily.groupBy({ by: ["role"], _sum: { total: true } }),
    prisma.ficheRenderDaily.groupBy({ by: ["variant"], _sum: { total: true } }),
  ]);
  return { fichesByTool, fichesByTool30, fichesByRole, fichesByVariant };
}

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
    ficheGroups,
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
    loadFicheRenderGroups(since30),
  ]);
  const { fichesByTool, fichesByTool30, fichesByRole, fichesByVariant } = ficheGroups;

  const roleCount = (role: string) => roles.find((row) => row.role === role)?._count._all ?? 0;
  const subscribers = maybePremium.filter((row) => isPremium(row, now));
  const activeGrants = grants.filter((grant) => isGrantActive(grant, now));
  const offeredPremiumUsers = new Set(
    activeGrants
      .filter((grant) => grant.kind === "premium")
      .map((grant) => grant.userId.toString()),
  );

  const sumOf = (rows: { _sum: { total: number | null } }[]) =>
    rows.reduce((acc, row) => acc + (row._sum.total ?? 0), 0);
  const tool30 = new Map(fichesByTool30.map((row) => [row.tool, row._sum.total ?? 0]));
  const ficheStats: FicheStat[] = fichesByTool
    .map((row) => ({
      tool: row.tool,
      total: row._sum.total ?? 0,
      total30: tool30.get(row.tool) ?? 0,
    }))
    .sort((a, b) => b.total - a.total || a.tool.localeCompare(b.tool));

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
    fiches: {
      total: sumOf(fichesByTool),
      total30: sumOf(fichesByTool30),
      eleve: fichesByVariant.find((row) => row.variant === "eleve")?._sum.total ?? 0,
      corrige: fichesByVariant.find((row) => row.variant === "corrige")?._sum.total ?? 0,
      byTeachers: fichesByRole.find((row) => row.role === "teacher")?._sum.total ?? 0,
      byParents: fichesByRole.find((row) => row.role === "parent")?._sum.total ?? 0,
    },
    ficheStats,
  };
}
