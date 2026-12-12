import { NextResponse } from "next/server";

import { getClientIp } from "@/lib/http/client-ip";

// Limite de requetes en memoire du processus, par cle (adresse IP, IP + e-mail,
// compte...). Le site tourne dans un seul processus Node : cela suffit pour
// ralentir un script qui boucle. Un redemarrage remet les compteurs a zero.
// Les quotas durables (inscription, codes, echecs de connexion par compte)
// restent dans lib/rate-limit.ts (table rate_limit_events).

export type RequestLimit = {
  /** Nombre de requetes permises dans la fenetre. */
  max: number;
  /** Duree de la fenetre glissante, en millisecondes. */
  windowMs: number;
};

const MINUTE = 60_000;

export const REQUEST_LIMITS = {
  /** Toutes les tentatives de connexion d'une meme connexion internet (garde le processeur : bcrypt). */
  loginAttemptsByIp: { max: 40, windowMs: 15 * MINUTE },
  /** Echecs de connexion pour un meme e-mail depuis une meme connexion internet. */
  loginFailuresByIpEmail: { max: 8, windowMs: 15 * MINUTE },
  /** Demandes de lien de reinitialisation depuis une meme connexion internet. */
  forgotPasswordByIp: { max: 6, windowMs: 15 * MINUTE },
  /** Liens envoyes a une meme adresse (silencieux : meme reponse neutre). */
  forgotPasswordByEmail: { max: 3, windowMs: 60 * MINUTE },
  /** Essais de nouveau mot de passe avec un lien. */
  resetPasswordByIp: { max: 10, windowMs: 15 * MINUTE },
  /** Echecs du mot de passe actuel dans « Changer mon mot de passe ». */
  changePasswordFailuresByUser: { max: 6, windowMs: 15 * MINUTE },
  /** Formulaire de carte : creation et mise a jour des paiements (/api/pdf-prets/paiement). */
  paymentByIp: { max: 40, windowMs: 10 * MINUTE },
  /** Etape « payer » seule : limite les essais de cartes. */
  paymentConfirmByIp: { max: 10, windowMs: 15 * MINUTE },
  /** Panier : verification des prix (/api/pdf-prets/panier). */
  cartByIp: { max: 120, windowMs: 10 * MINUTE },
  /** Creation d'une session Stripe Checkout (packs, Premium, Ecole) ou d'un portail. */
  checkoutByIp: { max: 15, windowMs: 10 * MINUTE },
  /** Sondage de la page de retour apres paiement (15 essais, un toutes les 2 s). */
  purchaseSessionByIp: { max: 60, windowMs: 5 * MINUTE },
  /** Images du catalogue preparees pour l'impression (une planche Dobble en demande des dizaines). */
  cataloguePrintByIp: { max: 200, windowMs: MINUTE },
} satisfies Record<string, RequestLimit>;

const MAX_KEYS = 5000;

const buckets = new Map<string, number[]>();

function recent(bucketKey: string, windowMs: number, now: number): number[] {
  const times = (buckets.get(bucketKey) ?? []).filter((time) => now - time < windowMs);
  if (times.length === 0) buckets.delete(bucketKey);
  else buckets.set(bucketKey, times);
  return times;
}

function prune(windowMs: number, now: number) {
  if (buckets.size <= MAX_KEYS) return;
  for (const [key, times] of buckets) {
    if (times.every((time) => now - time >= windowMs)) buckets.delete(key);
  }
  // Dernier recours : ne jamais laisser la memoire grandir sans fin.
  if (buckets.size > MAX_KEYS * 2) buckets.clear();
}

export type LimitCheck = { ok: true } | { ok: false; retryAfterSeconds: number };

/** Regarde si la cle a encore de la place, sans rien compter. */
export function peekRequestSlot(
  name: string,
  key: string,
  limit: RequestLimit,
  now = Date.now(),
): LimitCheck {
  const times = recent(`${name}:${key}`, limit.windowMs, now);
  if (times.length < limit.max) return { ok: true };
  const retryAfterSeconds = Math.max(1, Math.ceil((times[0] + limit.windowMs - now) / 1000));
  return { ok: false, retryAfterSeconds };
}

/** Compte une requete pour la cle. Refuse (sans compter) si la fenetre est pleine. */
export function takeRequestSlot(
  name: string,
  key: string,
  limit: RequestLimit,
  now = Date.now(),
): LimitCheck {
  const check = peekRequestSlot(name, key, limit, now);
  if (!check.ok) return check;
  const bucketKey = `${name}:${key}`;
  const times = buckets.get(bucketKey) ?? [];
  times.push(now);
  buckets.set(bucketKey, times);
  prune(limit.windowMs, now);
  return { ok: true };
}

/** Efface le compteur d'une cle (ex. apres une connexion reussie). */
export function clearRequestSlots(name: string, key: string) {
  buckets.delete(`${name}:${key}`);
}

export function resetRequestLimits() {
  buckets.clear();
}

export const TOO_MANY_REQUESTS_MESSAGE =
  "Tu as fait beaucoup de demandes en peu de temps. Patiente un peu, puis réessaie.";

export function tooManyRequestsResponse(
  retryAfterSeconds: number,
  message = TOO_MANY_REQUESTS_MESSAGE,
): NextResponse {
  return NextResponse.json(
    { error: message },
    {
      status: 429,
      headers: { "Retry-After": String(retryAfterSeconds), "Cache-Control": "no-store" },
    },
  );
}

/**
 * Page HTML minimale pour les formulaires envoyes sans JavaScript
 * (le navigateur afficherait sinon du JSON brut).
 */
export function tooManyRequestsPage(
  retryAfterSeconds: number,
  message = TOO_MANY_REQUESTS_MESSAGE,
  backHref = "/",
): NextResponse {
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Un instant</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1rem;color:#1c2857"><h1>Un instant</h1><p>${message}</p><p><a href="${backHref}" style="color:#6b4d91;font-weight:700">Revenir au site</a></p></body></html>`;
  return new NextResponse(html, {
    status: 429,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Retry-After": String(retryAfterSeconds),
      "Cache-Control": "no-store",
    },
  });
}

/**
 * Raccourci pour une route : compte une requete pour l'adresse IP de la
 * cliente et renvoie la reponse 429 si la limite est atteinte, sinon null.
 */
export function limitByIp(
  request: Request,
  name: string,
  limit: RequestLimit,
  options: { html?: boolean; message?: string; backHref?: string } = {},
): NextResponse | null {
  const check = takeRequestSlot(name, getClientIp(request), limit);
  if (check.ok) return null;
  return options.html
    ? tooManyRequestsPage(check.retryAfterSeconds, options.message, options.backHref)
    : tooManyRequestsResponse(check.retryAfterSeconds, options.message);
}
