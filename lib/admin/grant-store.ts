import { Prisma } from "@prisma/client";

import {
  activeGrantedPackIds,
  grantExpiry,
  hasActivePremiumGrant,
  type GrantInput,
} from "@/lib/admin/grants";
import { prisma } from "@/lib/db";
import { isPremium, type PremiumAccount } from "@/lib/premium/subscription";

export type AdminActor = { id: bigint; email: string; ipAddress: string | null };

const GRANT_ROW = { kind: true, packId: true, expiresAt: true, revokedAt: true } as const;

async function grantRowsFor(userId: bigint) {
  return prisma.adminGrant.findMany({
    where: { userId, revokedAt: null },
    select: GRANT_ROW,
  });
}

export async function hasPremiumGrant(userId: bigint, now = new Date()): Promise<boolean> {
  return hasActivePremiumGrant(await grantRowsFor(userId), now);
}

// Premium réel : abonnement Stripe en cours, ou Premium offert par l'administration.
export async function hasPremiumAccess(
  userId: bigint,
  account: PremiumAccount | null | undefined,
  now = new Date(),
): Promise<boolean> {
  if (account && isPremium(account, now)) return true;
  return hasPremiumGrant(userId, now);
}

export async function grantedPackIdsFor(userId: bigint, now = new Date()): Promise<string[]> {
  return activeGrantedPackIds(await grantRowsFor(userId), now);
}

export function parseUserId(raw: string | null | undefined): bigint | null {
  return raw && /^\d{1,19}$/.test(raw) ? BigInt(raw) : null;
}

export async function recordAudit(
  tx: Prisma.TransactionClient,
  actor: AdminActor,
  entry: {
    action: string;
    targetUserId?: bigint | null;
    targetEmail?: string | null;
    details: Record<string, string | number | boolean | null>;
  },
) {
  await tx.adminAuditLog.create({
    data: {
      actorId: actor.id,
      actorEmail: actor.email.slice(0, 191),
      action: entry.action,
      targetUserId: entry.targetUserId ?? null,
      targetEmail: entry.targetEmail?.slice(0, 191) ?? null,
      details: entry.details,
      ipAddress: actor.ipAddress?.slice(0, 64) ?? null,
    },
  });
}

export type GrantResult =
  | { ok: true; grantId: string }
  | { ok: false; error: string; status: number };

export async function createAdminGrant(
  actor: AdminActor,
  target: { id: bigint; email: string },
  input: GrantInput,
): Promise<GrantResult> {
  let packTitle: string | null = null;
  if (input.kind === "pack" && input.packId !== null) {
    const pack = await prisma.readyPdfPack.findUnique({
      where: { id: input.packId },
      select: { title: true, level: true },
    });
    if (!pack) return { ok: false, error: "Ce pack n'existe pas.", status: 404 };
    packTitle = `${pack.title} (${pack.level})`;
    const already = await prisma.adminGrant.findFirst({
      where: { userId: target.id, kind: "pack", packId: input.packId, revokedAt: null },
      select: { id: true, expiresAt: true },
    });
    if (already && (!already.expiresAt || already.expiresAt > new Date())) {
      return { ok: false, error: "Ce pack est déjà offert à ce compte.", status: 409 };
    }
  }
  const expiresAt = grantExpiry(input.days);
  const grant = await prisma.$transaction(async (tx) => {
    const created = await tx.adminGrant.create({
      data: {
        userId: target.id,
        kind: input.kind,
        packId: input.packId,
        expiresAt,
        reason: input.reason,
        grantedById: actor.id,
      },
      select: { id: true },
    });
    await recordAudit(tx, actor, {
      action: input.kind === "premium" ? "grant_premium" : "grant_pack",
      targetUserId: target.id,
      targetEmail: target.email,
      details: {
        grantId: created.id.toString(),
        packId: input.packId?.toString() ?? null,
        packTitle,
        expiresAt: expiresAt?.toISOString() ?? null,
        reason: input.reason,
      },
    });
    return created;
  });
  return { ok: true, grantId: grant.id.toString() };
}

export async function revokeAdminGrant(
  actor: AdminActor,
  grantId: bigint,
  reason: string,
  confirmEmail: (targetEmail: string) => boolean,
): Promise<GrantResult> {
  const grant = await prisma.adminGrant.findUnique({ where: { id: grantId } });
  if (!grant) return { ok: false, error: "Accès introuvable.", status: 404 };
  if (grant.revokedAt) return { ok: false, error: "Cet accès est déjà retiré.", status: 409 };
  const target = await prisma.user.findUnique({
    where: { id: grant.userId },
    select: { email: true },
  });
  const targetEmail = target?.email ?? "";
  if (!confirmEmail(targetEmail)) {
    return {
      ok: false,
      error: "Recopie exactement l'adresse e-mail du compte pour confirmer.",
      status: 400,
    };
  }
  await prisma.$transaction(async (tx) => {
    const updated = await tx.adminGrant.updateMany({
      where: { id: grantId, revokedAt: null },
      data: { revokedAt: new Date(), revokedById: actor.id, revokeReason: reason },
    });
    if (updated.count !== 1) throw new Error("Accès déjà retiré");
    await recordAudit(tx, actor, {
      action: "revoke_grant",
      targetUserId: grant.userId,
      targetEmail,
      details: {
        grantId: grant.id.toString(),
        kind: grant.kind,
        packId: grant.packId?.toString() ?? null,
        reason,
      },
    });
  });
  return { ok: true, grantId: grant.id.toString() };
}
