import { rm, stat } from "node:fs/promises";

import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/db";
import { hasActivePremiumGrant } from "@/lib/admin/grants";
import { isEffectivelyPremium } from "@/lib/premium/access";
import { isPremium } from "@/lib/premium/subscription";
import { hasActiveSchoolPremium } from "@/lib/school/store";
import { isManagedResourceFileUrl, resolveManagedResourcePath } from "@/lib/resource-file-storage";
import {
  countedLexiconAssetUrls,
  evaluateUploadQuota,
  shouldCountLexiconAsset,
  normalizeStoredByteSize,
  planBackfill,
  quotaBytesForAccount,
  shouldDropCatalogueLedgerRow,
  storageGaugeHint,
  storageGaugeLabel,
  uniqueCountedUrls,
  type FileClaim,
  type UploadQuotaDecision,
  type UploadQuotaSnapshot,
} from "@/lib/upload-quota";

type Db = Prisma.TransactionClient;

const TX_OPTIONS = { timeout: 20_000, maxWait: 5_000 };

function chunks<T>(items: readonly T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    groups.push(items.slice(index, index + size));
  }
  return groups;
}

function isUniqueConflict(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function pushClaim(target: Map<string, FileClaim[]>, claim: FileClaim) {
  const list = target.get(claim.fileUrl);
  if (list) {
    list.push(claim);
    return;
  }
  target.set(claim.fileUrl, [claim]);
}

export async function measureManagedFile(fileUrl: string): Promise<number> {
  const localPath = resolveManagedResourcePath(fileUrl);
  if (!localPath) {
    return 0;
  }

  try {
    const info = await stat(localPath);
    if (!info.isFile()) {
      return 0;
    }
    return normalizeStoredByteSize(info.size);
  } catch {
    return 0;
  }
}

async function readSnapshot(tx: Db, userId: bigint): Promise<UploadQuotaSnapshot | null> {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      uploadQuotaBytes: true,
      stripeCustomerId: true,
      stripeSubscriptionId: true,
      premiumStatus: true,
      premiumCurrentPeriodEnd: true,
    },
  });

  if (!user) {
    return null;
  }

  // Premium payé, offert, via un siège École, ou compte admin : même quota.
  const effectivePremium =
    isEffectivelyPremium({ role: user.role, stripePremium: isPremium(user) }) ||
    isEffectivelyPremium({
      role: user.role,
      grantPremium: hasActivePremiumGrant(
        await tx.adminGrant.findMany({
          where: { userId, kind: "premium", revokedAt: null },
          select: { kind: true, packId: true, expiresAt: true, revokedAt: true },
        }),
      ),
      schoolPremium: await hasActiveSchoolPremium(userId, new Date(), tx),
    });
  const quotaBytes = quotaBytesForAccount(user.uploadQuotaBytes, effectivePremium);
  const total = await tx.teacherStoredUpload.aggregate({
    where: { ownerUserId: userId },
    _sum: { byteSize: true },
  });
  const usedBytes = total._sum.byteSize ?? 0;

  return {
    usedBytes,
    quotaBytes,
    label: storageGaugeLabel(usedBytes, quotaBytes),
    hint: storageGaugeHint(usedBytes, quotaBytes),
  };
}

async function countContentReferences(db: Db, fileUrl: string) {
  const [assets, resources, topics] = await Promise.all([
    db.lexiconAsset.count({ where: { imageUrl: fileUrl } }),
    db.resource.count({ where: { fileUrl } }),
    db.forumTopic.count({ where: { attachmentUrl: fileUrl } }),
  ]);

  return assets + resources + topics;
}

async function dropUnreferencedLedger(db: Db, fileUrl: string) {
  const trimmed = fileUrl.trim();
  if (!isManagedResourceFileUrl(trimmed)) {
    return;
  }

  if ((await countContentReferences(db, trimmed)) > 0) {
    return;
  }

  await db.teacherStoredUpload.deleteMany({
    where: { fileUrl: trimmed },
  });
}

async function loadCatalogueImageUrls(db: Db, urls: readonly string[]): Promise<Set<string>> {
  const catalogueUrls = new Set<string>();
  if (urls.length === 0) {
    return catalogueUrls;
  }

  for (const group of chunks(urls, 100)) {
    const rows = await db.lexiconAsset.findMany({
      where: {
        imageUrl: { in: group },
        item: { pack: { isReadyMade: true } },
      },
      select: { imageUrl: true },
    });
    for (const row of rows) {
      const trimmed = row.imageUrl.trim();
      if (trimmed) {
        catalogueUrls.add(trimmed);
      }
    }
  }

  return catalogueUrls;
}

async function urlsUsedByResourceOrForum(db: Db, urls: readonly string[]): Promise<Set<string>> {
  const used = new Set<string>();
  if (urls.length === 0) {
    return used;
  }

  for (const group of chunks([...urls], 100)) {
    const [resources, topics] = await Promise.all([
      db.resource.findMany({
        where: { fileUrl: { in: group } },
        select: { fileUrl: true },
      }),
      db.forumTopic.findMany({
        where: { attachmentUrl: { in: group } },
        select: { attachmentUrl: true },
      }),
    ]);

    for (const row of resources) {
      used.add(row.fileUrl);
    }
    for (const row of topics) {
      if (row.attachmentUrl) {
        used.add(row.attachmentUrl);
      }
    }
  }

  return used;
}

async function isCatalogueManagedUrl(db: Db, fileUrl: string): Promise<boolean> {
  const trimmed = fileUrl.trim();
  if (!trimmed) {
    return false;
  }

  const catalogueAsset = await db.lexiconAsset.findFirst({
    where: {
      imageUrl: trimmed,
      item: { pack: { isReadyMade: true } },
    },
    select: { id: true },
  });

  return catalogueAsset != null;
}

async function dropCatalogueOnlyLedger(tx: Db, userId: bigint) {
  const ledger = await tx.teacherStoredUpload.findMany({
    where: { ownerUserId: userId },
    select: { fileUrl: true },
  });
  if (ledger.length === 0) {
    return;
  }

  const catalogueUrls = await loadCatalogueImageUrls(
    tx,
    ledger.map((row) => row.fileUrl),
  );
  if (catalogueUrls.size === 0) {
    return;
  }

  const keptByContent = await urlsUsedByResourceOrForum(tx, [...catalogueUrls]);
  const toDelete = [...catalogueUrls].filter((fileUrl) =>
    shouldDropCatalogueLedgerRow({
      isCatalogueUrl: true,
      usedByResource: keptByContent.has(fileUrl),
      usedByForumAttachment: keptByContent.has(fileUrl),
    }),
  );
  if (toDelete.length === 0) {
    return;
  }

  for (const group of chunks(toDelete, 100)) {
    await tx.teacherStoredUpload.deleteMany({
      where: { ownerUserId: userId, fileUrl: { in: group } },
    });
  }
}

async function syncKnownUploads(tx: Db, userId: bigint) {
  const [resources, assets, topics, owner] = await Promise.all([
    tx.resource.findMany({
      where: { createdBy: userId },
      select: { fileUrl: true },
    }),
    tx.lexiconAsset.findMany({
      where: { createdBy: userId },
      select: {
        imageUrl: true,
        item: { select: { pack: { select: { isReadyMade: true } } } },
      },
    }),
    tx.forumTopic.findMany({
      where: { createdBy: userId, attachmentUrl: { not: null } },
      select: { attachmentUrl: true },
    }),
    tx.user.findUnique({
      where: { id: userId },
      select: { pendingProofUrl: true },
    }),
  ]);

  if (owner?.pendingProofUrl) {
    await dropUnreferencedLedger(tx, owner.pendingProofUrl);
  }

  await dropCatalogueOnlyLedger(tx, userId);

  const candidateAssetUrls = uniqueCountedUrls(assets.map((row) => row.imageUrl));
  const catalogueUrls = await loadCatalogueImageUrls(tx, candidateAssetUrls);
  const countedAssetUrls = countedLexiconAssetUrls(
    assets.map((row) => ({
      imageUrl: row.imageUrl,
      isReadyMadePack: row.item.pack.isReadyMade,
    })),
    catalogueUrls,
  );

  const candidateUrls = uniqueCountedUrls([
    ...resources.map((row) => row.fileUrl),
    ...countedAssetUrls,
    ...topics.map((row) => row.attachmentUrl ?? ""),
  ]);
  if (candidateUrls.length === 0) {
    return;
  }

  const known = new Set<string>();
  for (const group of chunks(candidateUrls, 100)) {
    const rows = await tx.teacherStoredUpload.findMany({
      where: { fileUrl: { in: group } },
      select: { fileUrl: true },
    });
    for (const row of rows) {
      known.add(row.fileUrl);
    }
  }

  const missing = candidateUrls.filter((url) => !known.has(url));
  if (missing.length === 0) {
    return;
  }

  const claimsByUrl = new Map<string, FileClaim[]>();
  for (const group of chunks(missing, 100)) {
    const [resourceClaims, assetClaims, topicClaims] = await Promise.all([
      tx.resource.findMany({
        where: { fileUrl: { in: group } },
        select: { fileUrl: true, createdBy: true, createdAt: true },
      }),
      tx.lexiconAsset.findMany({
        where: { imageUrl: { in: group } },
        select: {
          imageUrl: true,
          createdBy: true,
          createdAt: true,
          item: { select: { pack: { select: { isReadyMade: true } } } },
        },
      }),
      tx.forumTopic.findMany({
        where: { attachmentUrl: { in: group } },
        select: { attachmentUrl: true, createdBy: true, createdAt: true },
      }),
    ]);

    for (const row of resourceClaims) {
      pushClaim(claimsByUrl, {
        fileUrl: row.fileUrl,
        ownerUserId: row.createdBy,
        createdAt: row.createdAt,
      });
    }

    const claimCatalogueUrls = await loadCatalogueImageUrls(
      tx,
      assetClaims.map((row) => row.imageUrl),
    );
    for (const row of assetClaims) {
      if (
        !shouldCountLexiconAsset({
          imageUrl: row.imageUrl,
          isReadyMadePack: row.item.pack.isReadyMade,
          catalogueUrls: claimCatalogueUrls,
        })
      ) {
        continue;
      }
      pushClaim(claimsByUrl, {
        fileUrl: row.imageUrl,
        ownerUserId: row.createdBy,
        createdAt: row.createdAt,
      });
    }

    for (const row of topicClaims) {
      if (!row.attachmentUrl) {
        continue;
      }
      pushClaim(claimsByUrl, {
        fileUrl: row.attachmentUrl,
        ownerUserId: row.createdBy,
        createdAt: row.createdAt,
      });
    }
  }

  const sizes = new Map<string, number>();
  await Promise.all(
    missing.map(async (url) => {
      sizes.set(url, await measureManagedFile(url));
    }),
  );

  const inserts = planBackfill({
    candidateUrls: missing,
    knownUrls: known,
    claimsByUrl,
    sizes,
  });

  for (const row of inserts) {
    try {
      await tx.teacherStoredUpload.create({
        data: {
          ownerUserId: row.ownerUserId,
          fileUrl: row.fileUrl,
          byteSize: row.byteSize,
        },
      });
    } catch (error) {
      if (!isUniqueConflict(error)) {
        throw error;
      }
    }
  }
}

async function withLockedUser<T>(userId: bigint, run: (tx: Db) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    return run(tx);
  }, TX_OPTIONS);
}

function accountMissing(): UploadQuotaDecision {
  return {
    ok: false,
    error: "Compte introuvable.",
    status: 404,
    code: "ACCOUNT_NOT_FOUND",
  };
}

export async function readTeacherStorage(userId: bigint): Promise<UploadQuotaSnapshot | null> {
  return withLockedUser(userId, async (tx) => {
    await syncKnownUploads(tx, userId);
    return readSnapshot(tx, userId);
  });
}

export async function reserveStoredUpload(input: {
  userId: bigint;
  fileUrl: string;
  byteSize: number;
}): Promise<UploadQuotaDecision> {
  const fileUrl = input.fileUrl.trim();
  const byteSize = normalizeStoredByteSize(input.byteSize);

  return withLockedUser(input.userId, async (tx) => {
    await syncKnownUploads(tx, input.userId);
    const snapshot = await readSnapshot(tx, input.userId);
    if (!snapshot) {
      return accountMissing();
    }

    if (!isManagedResourceFileUrl(fileUrl)) {
      return { ok: true, ...snapshot };
    }

    const existing = await tx.teacherStoredUpload.findUnique({
      where: { fileUrl },
      select: { ownerUserId: true },
    });
    if (existing || byteSize <= 0) {
      return { ok: true, ...snapshot };
    }

    if (await isCatalogueManagedUrl(tx, fileUrl)) {
      return { ok: true, ...snapshot };
    }

    const decision = evaluateUploadQuota(snapshot.usedBytes, byteSize, snapshot.quotaBytes);
    if (!decision.ok) {
      return decision;
    }

    await tx.teacherStoredUpload.create({
      data: {
        ownerUserId: input.userId,
        fileUrl,
        byteSize,
      },
    });

    return decision;
  });
}

export async function claimManagedUpload(
  userId: bigint,
  fileUrl: string,
): Promise<UploadQuotaDecision> {
  try {
    return await reserveStoredUpload({
      userId,
      fileUrl,
      byteSize: await measureManagedFile(fileUrl),
    });
  } catch (error) {
    console.error("[storage] verification du quota impossible", error);
    return {
      ok: false,
      error: "Impossible de vérifier l'espace de fichiers. Réessaie dans un instant.",
      status: 503,
      code: "UPLOAD_QUOTA_UNAVAILABLE",
    };
  }
}

export async function forgetUnreferencedProofUpload(fileUrl: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await dropUnreferencedLedger(tx, fileUrl);
  }, TX_OPTIONS);
}

export async function releaseUnusedManagedUpload(fileUrl: string): Promise<boolean> {
  const trimmed = fileUrl.trim();
  if (!isManagedResourceFileUrl(trimmed)) {
    return false;
  }

  const [assets, resources, topics] = await Promise.all([
    prisma.lexiconAsset.count({ where: { imageUrl: trimmed } }),
    prisma.resource.count({ where: { fileUrl: trimmed } }),
    prisma.forumTopic.count({ where: { attachmentUrl: trimmed } }),
  ]);

  if (assets + resources + topics > 0) {
    return false;
  }

  const localPath = resolveManagedResourcePath(trimmed);
  if (!localPath) {
    return false;
  }

  try {
    await rm(localPath, { force: true });
  } catch {
    return false;
  }

  await releaseStoredUpload(trimmed);
  return true;
}

export async function releaseStoredUpload(fileUrl: string): Promise<void> {
  const trimmed = fileUrl.trim();
  if (!trimmed) {
    return;
  }

  await prisma.teacherStoredUpload.deleteMany({
    where: { fileUrl: trimmed },
  });
}

/**
 * Vrai si ce fichier privé a été envoyé par ce compte.
 * Une ressource ou un sujet du forum ne peut pointer que vers un fichier de
 * son autrice : sinon, connaître le chemin d'un fichier privé suffirait à le
 * récupérer en le joignant à son propre sujet ou à sa propre ressource.
 * Sans trace dans le registre des envois (fichier ancien), le fichier est
 * refusé dès qu'une ressource, un sujet ou une image d'un autre compte l'utilise,
 * ou si c'est un justificatif de vérification.
 */
export async function managedUploadOwnedBy(userId: bigint, fileUrl: string): Promise<boolean> {
  const trimmed = fileUrl.trim();
  if (!isManagedResourceFileUrl(trimmed)) {
    return false;
  }

  const ledger = await prisma.teacherStoredUpload.findUnique({
    where: { fileUrl: trimmed },
    select: { ownerUserId: true },
  });
  if (ledger) {
    return ledger.ownerUserId === userId;
  }

  // Les justificatifs de vérification ne sont pas dans le registre : ils ne
  // deviennent jamais une ressource ni une pièce jointe.
  const [resources, topics, assets, proofs] = await Promise.all([
    prisma.resource.count({ where: { fileUrl: trimmed, createdBy: { not: userId } } }),
    prisma.forumTopic.count({ where: { attachmentUrl: trimmed, createdBy: { not: userId } } }),
    prisma.lexiconAsset.count({ where: { imageUrl: trimmed, createdBy: { not: userId } } }),
    prisma.user.count({ where: { pendingProofUrl: trimmed } }),
  ]);
  return resources + topics + assets + proofs === 0;
}

export const FOREIGN_UPLOAD_MESSAGE = "Ce fichier n'a pas été envoyé depuis ton compte.";
