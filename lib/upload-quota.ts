import { isManagedResourceFileUrl } from "@/lib/resource-file-storage";

/** 50 Mo, compte gratuit. */
export const FREE_UPLOAD_QUOTA_BYTES = 50 * 1024 * 1024;

/** 1 Go, accordé automatiquement aux comptes Premium. */
export const PREMIUM_UPLOAD_QUOTA_BYTES = 1024 * 1024 * 1024;

const SIGNED_INT_MAX = 2_147_483_647;

export type FileClaim = {
  fileUrl: string;
  ownerUserId: bigint;
  createdAt: Date;
};

export type StoredUploadInsert = {
  fileUrl: string;
  ownerUserId: bigint;
  byteSize: number;
};

export type UploadQuotaSnapshot = {
  usedBytes: number;
  quotaBytes: number;
  label: string;
  hint: string | null;
};

export type UploadQuotaDecision =
  | ({ ok: true } & UploadQuotaSnapshot)
  | {
      ok: false;
      error: string;
      status: number;
      code: string;
    };

export function resolveUploadQuotaBytes(stored: bigint | number | null | undefined): number {
  if (stored == null) {
    return FREE_UPLOAD_QUOTA_BYTES;
  }

  const value = typeof stored === "bigint" ? Number(stored) : stored;
  if (!Number.isSafeInteger(value) || value < 0) {
    return FREE_UPLOAD_QUOTA_BYTES;
  }

  return value;
}

// Compte Premium : 1 Go. Sinon le quota stocké, en ignorant une ancienne
// valeur "Premium" écrite en base si l'abonnement n'est plus actif.
export function quotaBytesForAccount(
  stored: bigint | number | null | undefined,
  premium: boolean,
): number {
  if (premium) {
    return Math.max(PREMIUM_UPLOAD_QUOTA_BYTES, resolveUploadQuotaBytes(stored));
  }
  const value = resolveUploadQuotaBytes(stored);
  return value >= PREMIUM_UPLOAD_QUOTA_BYTES ? FREE_UPLOAD_QUOTA_BYTES : value;
}

export function normalizeStoredByteSize(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }

  return Math.min(Math.round(value), SIGNED_INT_MAX);
}

function formatFrenchQuantity(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  if (!Number.isFinite(rounded)) {
    return "0";
  }

  if (Number.isInteger(rounded)) {
    return String(Math.trunc(rounded));
  }

  const negative = rounded < 0;
  const [whole, fraction] = Math.abs(rounded).toFixed(1).split(".");
  return `${negative ? "-" : ""}${whole},${fraction}`;
}

export function formatByteSize(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  const mebi = 1024 * 1024;
  const gibi = 1024 * mebi;

  if (safe >= gibi) {
    return `${formatFrenchQuantity(safe / gibi)} Go`;
  }

  if (safe > 0 && safe < 0.1 * mebi) {
    return `${formatFrenchQuantity(safe / 1024)} Ko`;
  }

  return `${formatFrenchQuantity(safe / mebi)} Mo`;
}

export function storageGaugeLabel(usedBytes: number, quotaBytes: number): string {
  return `${formatByteSize(usedBytes)} sur ${formatByteSize(quotaBytes)}`;
}

export function storageGaugeHint(usedBytes: number, quotaBytes: number): string | null {
  if (quotaBytes <= 0) {
    return "Limite atteinte. L'offre Premium donnera plus d'espace.";
  }

  if (usedBytes < quotaBytes) {
    return null;
  }

  if (quotaBytes < PREMIUM_UPLOAD_QUOTA_BYTES) {
    return "Limite atteinte. L'offre Premium donnera plus d'espace.";
  }

  return "Limite atteinte.";
}

export function uploadQuotaRefusalMessage(quotaBytes: number): string {
  const limit = formatByteSize(quotaBytes);
  const kept = "Tes fichiers déjà envoyés restent disponibles.";

  if (quotaBytes < PREMIUM_UPLOAD_QUOTA_BYTES) {
    const premium = formatByteSize(PREMIUM_UPLOAD_QUOTA_BYTES);
    return `Ton espace de fichiers est plein (${limit}). ${kept} L'offre Premium donnera plus d'espace (${premium}).`;
  }

  return `Ton espace de fichiers est plein (${limit}). ${kept}`;
}

export function evaluateUploadQuota(
  usedBytes: number,
  incomingBytes: number,
  quotaBytes: number,
): UploadQuotaDecision {
  const used = Number.isFinite(usedBytes) ? Math.max(0, Math.round(usedBytes)) : 0;
  const incoming = normalizeStoredByteSize(incomingBytes);
  const quota = resolveUploadQuotaBytes(quotaBytes);
  const snapshot = (nextUsed: number): UploadQuotaDecision => ({
    ok: true,
    usedBytes: nextUsed,
    quotaBytes: quota,
    label: storageGaugeLabel(nextUsed, quota),
    hint: storageGaugeHint(nextUsed, quota),
  });

  if (incoming <= 0) {
    return snapshot(used);
  }

  if (used + incoming > quota) {
    return {
      ok: false,
      error: uploadQuotaRefusalMessage(quota),
      status: 413,
      code: "UPLOAD_QUOTA_EXCEEDED",
    };
  }

  return snapshot(used + incoming);
}

/** Justificatif de verification : hors quota, jamais refuse pour cette raison. */
export function isVerificationUploadPurpose(value: unknown): boolean {
  return value === "verification";
}

export function isCatalogueQuotaUrl(fileUrl: string, catalogueUrls: ReadonlySet<string>): boolean {
  const trimmed = fileUrl.trim();
  return trimmed.length > 0 && catalogueUrls.has(trimmed);
}

/** Image d'un pack prefait, ou URL catalogue reutilisee sur une copie personnelle. */
export function shouldCountLexiconAsset(input: {
  imageUrl: string;
  isReadyMadePack: boolean;
  catalogueUrls: ReadonlySet<string>;
}): boolean {
  if (input.isReadyMadePack) {
    return false;
  }

  return !isCatalogueQuotaUrl(input.imageUrl, input.catalogueUrls);
}

export function countedLexiconAssetUrls(
  assets: readonly { imageUrl: string; isReadyMadePack: boolean }[],
  catalogueUrls: ReadonlySet<string>,
): string[] {
  return uniqueCountedUrls(
    assets
      .filter((asset) => shouldCountLexiconAsset({ ...asset, catalogueUrls }))
      .map((asset) => asset.imageUrl),
  );
}

/**
 * Une ligne de journal dont l'URL est celle d'un pack prefait doit disparaitre,
 * meme si une copie personnelle reutilise le meme fichier. Une ressource ou
 * une piece jointe de forum sur cette URL reste comptee.
 */
export function shouldDropCatalogueLedgerRow(input: {
  isCatalogueUrl: boolean;
  usedByResource: boolean;
  usedByForumAttachment: boolean;
}): boolean {
  if (!input.isCatalogueUrl) {
    return false;
  }

  return !input.usedByResource && !input.usedByForumAttachment;
}

export function uniqueCountedUrls(urls: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const url of urls) {
    const trimmed = url.trim();
    if (!trimmed || seen.has(trimmed) || !isManagedResourceFileUrl(trimmed)) {
      continue;
    }

    seen.add(trimmed);
    result.push(trimmed);
  }

  return result;
}

export function earliestOwner(claims: readonly FileClaim[]): FileClaim | null {
  let best: FileClaim | null = null;

  for (const claim of claims) {
    if (!best) {
      best = claim;
      continue;
    }

    const delta = claim.createdAt.getTime() - best.createdAt.getTime();
    if (delta < 0 || (delta === 0 && claim.ownerUserId < best.ownerUserId)) {
      best = claim;
    }
  }

  return best;
}

export function planBackfill(input: {
  candidateUrls: readonly string[];
  knownUrls: ReadonlySet<string>;
  claimsByUrl: ReadonlyMap<string, readonly FileClaim[]>;
  sizes: ReadonlyMap<string, number>;
  excludedUrls?: ReadonlySet<string>;
}): StoredUploadInsert[] {
  const inserts: StoredUploadInsert[] = [];
  const seen = new Set<string>();
  const excluded = input.excludedUrls ?? new Set<string>();

  for (const url of uniqueCountedUrls(input.candidateUrls)) {
    if (seen.has(url) || input.knownUrls.has(url) || excluded.has(url)) {
      continue;
    }

    seen.add(url);
    const owner = earliestOwner(input.claimsByUrl.get(url) ?? []);
    if (!owner) {
      continue;
    }

    const byteSize = normalizeStoredByteSize(input.sizes.get(url) ?? 0);
    if (byteSize <= 0) {
      continue;
    }

    inserts.push({
      fileUrl: url,
      ownerUserId: owner.ownerUserId,
      byteSize,
    });
  }

  return inserts;
}
