import { Prisma, type UserRole } from "@prisma/client";

import { isGrantActive } from "@/lib/admin/grants";
import { prisma } from "@/lib/db";
import { isPremium } from "@/lib/premium/subscription";

export const CLIENTS_PAGE_SIZE = 50;

const PREMIUM_FIELDS = {
  stripeCustomerId: true,
  stripeSubscriptionId: true,
  premiumStatus: true,
  premiumCurrentPeriodEnd: true,
} as const;

export type ClientFilter = "tous" | "abonnes" | "offerts" | "acheteurs";

export function parseClientFilter(raw: string | undefined): ClientFilter {
  return raw === "abonnes" || raw === "offerts" || raw === "acheteurs" ? raw : "tous";
}

export function parseRoleFilter(raw: string | undefined): UserRole | null {
  return raw === "teacher" || raw === "parent" || raw === "admin" ? raw : null;
}

export function roleLabel(role: string): string {
  if (role === "teacher") return "Maîtresse";
  if (role === "parent") return "Parent";
  if (role === "admin") return "Admin";
  return role;
}

// Statuts qui peuvent donner Premium (voir isPremium) : la base filtre large,
// isPremium tranche ensuite avec la date de fin de période.
const MAYBE_PREMIUM = ["active", "trialing", "past_due", "canceled"];

export async function listClients(input: {
  q: string;
  role: UserRole | null;
  filter: ClientFilter;
  page: number;
}) {
  const q = input.q.trim().slice(0, 120);
  const and: Prisma.UserWhereInput[] = [];
  if (q) {
    const byId = /^\d{1,19}$/.test(q) ? [{ id: BigInt(q) }] : [];
    and.push({
      OR: [
        ...byId,
        { email: { contains: q } },
        { firstName: { contains: q } },
        { lastName: { contains: q } },
        { stripeCustomerId: q },
        { stripeSubscriptionId: q },
      ],
    });
  }
  if (input.role) and.push({ role: input.role });
  if (input.filter === "abonnes") and.push({ premiumStatus: { in: MAYBE_PREMIUM } });
  if (input.filter === "acheteurs") and.push({ readyPdfPurchases: { some: {} } });
  if (input.filter === "offerts") {
    const ids = await prisma.adminGrant.findMany({
      where: { revokedAt: null },
      select: { userId: true },
      distinct: ["userId"],
    });
    and.push({ id: { in: ids.map((row) => row.userId) } });
  }
  const where: Prisma.UserWhereInput = and.length ? { AND: and } : {};
  const page = Math.max(1, Math.min(input.page, 10000));
  const [total, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * CLIENTS_PAGE_SIZE,
      take: CLIENTS_PAGE_SIZE,
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        createdAt: true,
        verifiedAt: true,
        ...PREMIUM_FIELDS,
        _count: { select: { readyPdfPurchases: true } },
      },
    }),
  ]);
  const grants = await prisma.adminGrant.findMany({
    where: { userId: { in: rows.map((row) => row.id) }, revokedAt: null },
    select: { userId: true, kind: true, packId: true, expiresAt: true, revokedAt: true },
  });
  const now = new Date();
  return {
    total,
    page,
    pages: Math.max(1, Math.ceil(total / CLIENTS_PAGE_SIZE)),
    rows: rows.map((row) => {
      const mine = grants.filter((grant) => grant.userId === row.id && isGrantActive(grant, now));
      return {
        ...row,
        premium: isPremium(row, now),
        offeredPremium: mine.some((grant) => grant.kind === "premium"),
        offeredPacks: mine.filter((grant) => grant.kind === "pack").length,
        purchases: row._count.readyPdfPurchases,
      };
    }),
  };
}

export async function getClientDetail(userId: bigint) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      role: true,
      createdAt: true,
      updatedAt: true,
      emailVerifiedAt: true,
      verifiedAt: true,
      verificationMethod: true,
      forumBanned: true,
      uploadQuotaBytes: true,
      adminNote: true,
      sponsoredByUserId: true,
      ...PREMIUM_FIELDS,
      _count: {
        select: {
          classrooms: true,
          studentProfiles: true,
          lexiconPacks: true,
          ficheCreations: true,
          forumTopics: true,
          forumComments: true,
        },
      },
    },
  });
  if (!user) return null;
  // Achats liés au compte, plus ceux faits sans compte avec la même adresse.
  const purchases = await prisma.readyPdfPackPurchase.findMany({
    where: { OR: [{ userId }, { email: user.email.toLowerCase() }] },
    orderBy: { createdAt: "desc" },
    take: 200,
    include: {
      pack: { select: { id: true, title: true, level: true } },
      bundleGroup: { select: { title: true } },
      items: { select: { pack: { select: { id: true, title: true, level: true } } } },
    },
  });
  const grants = await prisma.adminGrant.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
  const packIds = [...new Set(grants.map((grant) => grant.packId).filter((id) => id !== null))];
  const grantPacks = packIds.length
    ? await prisma.readyPdfPack.findMany({
        where: { id: { in: packIds as bigint[] } },
        select: { id: true, title: true, level: true },
      })
    : [];
  const audit = await prisma.adminAuditLog.findMany({
    where: { targetUserId: userId },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  const packs = await prisma.readyPdfPack.findMany({
    orderBy: [{ title: "asc" }, { level: "asc" }],
    select: { id: true, title: true, level: true, visible: true },
  });
  return {
    user,
    premium: isPremium(user),
    purchases,
    grants,
    grantPackNames: new Map(
      grantPacks.map((pack) => [pack.id.toString(), `${pack.title} (${pack.level})`]),
    ),
    audit,
    packs,
  };
}

export async function listPayments(page: number) {
  const size = 50;
  const safePage = Math.max(1, Math.min(page, 10000));
  const [total, purchases, subscribers] = await Promise.all([
    prisma.readyPdfPackPurchase.count(),
    prisma.readyPdfPackPurchase.findMany({
      orderBy: { createdAt: "desc" },
      skip: (safePage - 1) * size,
      take: size,
      include: {
        pack: { select: { title: true, level: true } },
        bundleGroup: { select: { title: true } },
        user: { select: { id: true, email: true, stripeCustomerId: true } },
      },
    }),
    prisma.user.findMany({
      where: { stripeSubscriptionId: { not: null } },
      orderBy: { premiumCurrentPeriodEnd: "desc" },
      take: 200,
      select: { id: true, email: true, role: true, ...PREMIUM_FIELDS },
    }),
  ]);
  return {
    total,
    page: safePage,
    pages: Math.max(1, Math.ceil(total / size)),
    purchases,
    subscribers,
  };
}

export async function listGrantsAndAudit() {
  const [grants, audit] = await Promise.all([
    prisma.adminGrant.findMany({ orderBy: { createdAt: "desc" }, take: 200 }),
    prisma.adminAuditLog.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
  ]);
  const userIds = [...new Set(grants.map((grant) => grant.userId))];
  const packIds = [...new Set(grants.map((grant) => grant.packId).filter((id) => id !== null))];
  const [users, packs] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, email: true, role: true },
    }),
    prisma.readyPdfPack.findMany({
      where: { id: { in: packIds as bigint[] } },
      select: { id: true, title: true, level: true },
    }),
  ]);
  return {
    grants,
    audit,
    users: new Map(users.map((user) => [user.id.toString(), user])),
    packs: new Map(packs.map((pack) => [pack.id.toString(), `${pack.title} (${pack.level})`])),
  };
}
