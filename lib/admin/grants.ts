// Règles des accès offerts par l'administration (sans base de données, testées).
// Toute la validation se fait ici, côté serveur : le formulaire n'est qu'une aide.

export type GrantKind = "premium" | "pack";

export const GRANT_KINDS: readonly GrantKind[] = ["premium", "pack"];

export const GRANT_REASON_MIN = 3;
export const GRANT_REASON_MAX = 240;
// Durée maximale d'un Premium offert : 3 ans. Au-delà, il faut renouveler.
export const GRANT_MAX_DAYS = 3 * 365;

export type GrantInput = {
  kind: GrantKind;
  packId: bigint | null;
  // Nombre de jours d'accès. null : sans limite (pack offert uniquement).
  days: number | null;
  reason: string;
};

export type GrantParse = { ok: true; value: GrantInput } | { ok: false; error: string };

const ID = /^\d{1,19}$/;

function cleanText(raw: unknown, max: number): string | null {
  if (typeof raw !== "string") return null;
  // Retire les caractères de contrôle et réduit les espaces.
  const text = raw
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length > max) return null;
  return text;
}

export function normalizeConfirmEmail(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

// Corps attendu : { kind, packId?, days?, reason, confirmEmail }.
// confirmEmail doit être exactement l'adresse du compte qui reçoit l'accès :
// c'est la confirmation qui évite d'offrir au mauvais compte.
export function parseGrantBody(body: unknown, targetEmail: string): GrantParse {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Demande invalide." };
  }
  const data = body as Record<string, unknown>;
  const allowed = new Set(["kind", "packId", "days", "reason", "confirmEmail"]);
  for (const key of Object.keys(data)) {
    if (!allowed.has(key)) return { ok: false, error: "Champ inattendu." };
  }
  const kind = data.kind;
  if (kind !== "premium" && kind !== "pack") {
    return { ok: false, error: "Type d'accès inconnu." };
  }

  let packId: bigint | null = null;
  if (kind === "pack") {
    const raw = typeof data.packId === "number" ? String(data.packId) : data.packId;
    if (typeof raw !== "string" || !ID.test(raw) || raw === "0") {
      return { ok: false, error: "Choisis un pack." };
    }
    packId = BigInt(raw);
  } else if (data.packId !== undefined && data.packId !== null && data.packId !== "") {
    return { ok: false, error: "Un Premium offert ne prend pas de pack." };
  }

  let days: number | null = null;
  if (data.days !== undefined && data.days !== null && data.days !== "") {
    const n = typeof data.days === "string" ? Number(data.days) : data.days;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > GRANT_MAX_DAYS) {
      return { ok: false, error: `Durée invalide (1 à ${GRANT_MAX_DAYS} jours).` };
    }
    days = n;
  }
  if (kind === "premium" && days === null) {
    return { ok: false, error: "Indique une durée pour le Premium offert." };
  }

  const reason = cleanText(data.reason, GRANT_REASON_MAX);
  if (!reason || reason.length < GRANT_REASON_MIN) {
    return {
      ok: false,
      error: `Indique une raison (${GRANT_REASON_MIN} à ${GRANT_REASON_MAX} caractères).`,
    };
  }

  const confirm = normalizeConfirmEmail(data.confirmEmail);
  if (!confirm || confirm !== targetEmail.trim().toLowerCase()) {
    return { ok: false, error: "Recopie exactement l'adresse e-mail du compte pour confirmer." };
  }

  return { ok: true, value: { kind, packId, days, reason } };
}

export type RevokeParse = { ok: true; reason: string } | { ok: false; error: string };

export function parseRevokeBody(body: unknown, targetEmail: string): RevokeParse {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Demande invalide." };
  }
  const data = body as Record<string, unknown>;
  for (const key of Object.keys(data)) {
    if (key !== "reason" && key !== "confirmEmail") return { ok: false, error: "Champ inattendu." };
  }
  const reason = cleanText(data.reason, GRANT_REASON_MAX);
  if (!reason || reason.length < GRANT_REASON_MIN) {
    return { ok: false, error: "Indique pourquoi tu retires cet accès." };
  }
  if (normalizeConfirmEmail(data.confirmEmail) !== targetEmail.trim().toLowerCase()) {
    return { ok: false, error: "Recopie exactement l'adresse e-mail du compte pour confirmer." };
  }
  return { ok: true, reason };
}

export function grantExpiry(days: number | null, now = new Date()): Date | null {
  if (days === null) return null;
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
}

export type GrantRow = {
  kind: string;
  packId: bigint | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
};

export function isGrantActive(grant: GrantRow, now = new Date()): boolean {
  if (grant.revokedAt) return false;
  if (grant.expiresAt && grant.expiresAt.getTime() <= now.getTime()) return false;
  return true;
}

export function hasActivePremiumGrant(grants: readonly GrantRow[], now = new Date()): boolean {
  return grants.some((grant) => grant.kind === "premium" && isGrantActive(grant, now));
}

export function activeGrantedPackIds(grants: readonly GrantRow[], now = new Date()): string[] {
  const ids = new Set<string>();
  for (const grant of grants) {
    if (grant.kind === "pack" && grant.packId !== null && isGrantActive(grant, now)) {
      ids.add(grant.packId.toString());
    }
  }
  return [...ids];
}

export function grantStatusLabel(grant: GrantRow, now = new Date()): string {
  if (grant.revokedAt) return "Retiré";
  if (grant.expiresAt && grant.expiresAt.getTime() <= now.getTime()) return "Expiré";
  return "Actif";
}
