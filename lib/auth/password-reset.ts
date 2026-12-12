import { createHash, randomBytes } from "node:crypto";

import { buildResetMail } from "@/lib/mail-template";

// Mot de passe oublie : jeton aleatoire envoye par e-mail, a usage unique,
// valable 1 heure. Seule son empreinte SHA-256 est gardee en base : une fuite
// de la table ne permet pas de se servir des liens.
//
// Ce fichier ne touche ni la base ni le reseau : tout passe par `store` et
// `sendMail`, ce qui permet de le tester (tests/securite/mot-de-passe.test.ts).

export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
export const RESET_PATH = "/reinitialiser-mot-de-passe";

/** Reponse unique a la demande, que le compte existe ou non. */
export const FORGOT_PASSWORD_NEUTRAL_MESSAGE =
  "Si un compte existe avec cette adresse, tu vas recevoir un e-mail avec un lien pour choisir un nouveau mot de passe. Le lien est valable 1 heure. Pense à regarder tes courriers indésirables.";

export const RESET_LINK_INVALID_MESSAGE =
  "Ce lien n'est plus valable (il a peut-être déjà servi ou il a expiré). Demande un nouveau lien.";

export type ResetUser = { id: bigint; email: string };

export interface ResetStore {
  findUserByEmail(email: string): Promise<ResetUser | null>;
  /** Remplace les liens non utilises du compte par celui-ci. */
  replaceToken(input: { userId: bigint; tokenHash: string; expiresAt: Date }): Promise<void>;
  /**
   * Utilise le jeton, en une seule operation atomique : il doit exister, ne
   * pas avoir servi et ne pas etre expire. Si oui, enregistre le nouveau mot
   * de passe, invalide toutes les sessions ouvertes du compte et supprime les
   * autres liens. Renvoie le numero du compte, ou null si le jeton est refuse.
   */
  redeemToken(input: {
    tokenHash: string;
    passwordHash: string;
    now: Date;
  }): Promise<{ userId: bigint } | null>;
}

export function hashResetToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateResetToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashResetToken(token) };
}

/** 32 octets en base64url = 43 caracteres. Evite une requete pour une valeur absurde. */
export function isPlausibleResetToken(token: unknown): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);
}

export function buildResetMailText(link: string): { subject: string; text: string; html: string } {
  return buildResetMail(link);
}

export type RequestResetOutcome = "sent" | "no_account" | "mail_failed" | "no_site_url";

/**
 * Prepare et envoie le lien. Le resultat sert aux journaux du serveur et aux
 * tests : la reponse donnee a la visiteuse est toujours la meme.
 */
export async function requestPasswordReset(
  deps: {
    store: ResetStore;
    sendMail: (message: {
      to: string;
      subject: string;
      text: string;
      html?: string;
    }) => Promise<{ ok: boolean; error?: string }>;
    /** Adresse publique du site (sans « / » final), ou null si inconnue. */
    siteUrl: string | null;
    now?: () => Date;
  },
  email: string,
): Promise<RequestResetOutcome> {
  const now = deps.now ?? (() => new Date());
  const user = await deps.store.findUserByEmail(email.toLowerCase().trim());
  if (!user) return "no_account";
  if (!deps.siteUrl) return "no_site_url";

  const { token, tokenHash } = generateResetToken();
  await deps.store.replaceToken({
    userId: user.id,
    tokenHash,
    expiresAt: new Date(now().getTime() + RESET_TOKEN_TTL_MS),
  });

  const link = `${deps.siteUrl}${RESET_PATH}?token=${token}`;
  const result = await deps.sendMail({ to: user.email, ...buildResetMailText(link) });
  return result.ok ? "sent" : "mail_failed";
}

export type CompleteResetResult = { ok: true; userId: bigint } | { ok: false };

export async function completePasswordReset(
  deps: {
    store: ResetStore;
    hashPassword: (password: string) => Promise<string>;
    now?: () => Date;
  },
  token: unknown,
  newPassword: string,
): Promise<CompleteResetResult> {
  if (!isPlausibleResetToken(token)) return { ok: false };
  const now = deps.now ?? (() => new Date());
  const passwordHash = await deps.hashPassword(newPassword);
  const redeemed = await deps.store.redeemToken({
    tokenHash: hashResetToken(token),
    passwordHash,
    now: now(),
  });
  return redeemed ? { ok: true, userId: redeemed.userId } : { ok: false };
}
