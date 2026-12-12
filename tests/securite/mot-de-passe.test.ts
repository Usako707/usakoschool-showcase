import assert from "node:assert/strict";
import test from "node:test";

import { changePassword, type ChangePasswordStore } from "@/lib/auth/change-password";
import { passwordSchema } from "@/lib/auth/password-rules";
import {
  FORGOT_PASSWORD_NEUTRAL_MESSAGE,
  RESET_TOKEN_TTL_MS,
  completePasswordReset,
  generateResetToken,
  hashResetToken,
  isPlausibleResetToken,
  requestPasswordReset,
  type ResetStore,
} from "@/lib/auth/password-reset";
import { registerSchema } from "@/lib/auth/schemas";

// Base factice qui reproduit le contrat de ResetStore (lib/auth/password-reset.ts) :
// un jeton ne sert qu'une fois, avant son expiration ; un nouveau lien remplace
// l'ancien ; un changement de mot de passe incremente la version de session.
type Row = { userId: bigint; expiresAt: Date; usedAt: Date | null };

function fakeStore() {
  const users = new Map<
    string,
    { id: bigint; email: string; passwordHash: string; sessionVersion: number }
  >();
  const tokens = new Map<string, Row>();
  users.set("alice@example.com", {
    id: 1n,
    email: "alice@example.com",
    passwordHash: "ancien",
    sessionVersion: 3,
  });
  const store: ResetStore = {
    async findUserByEmail(email) {
      const user = users.get(email);
      return user ? { id: user.id, email: user.email } : null;
    },
    async replaceToken({ userId, tokenHash, expiresAt }) {
      for (const [hash, row] of tokens)
        if (row.userId === userId && !row.usedAt) tokens.delete(hash);
      tokens.set(tokenHash, { userId, expiresAt, usedAt: null });
    },
    async redeemToken({ tokenHash, passwordHash, now }) {
      const row = tokens.get(tokenHash);
      if (!row || row.usedAt || row.expiresAt.getTime() <= now.getTime()) return null;
      row.usedAt = now;
      for (const user of users.values()) {
        if (user.id === row.userId) {
          user.passwordHash = passwordHash;
          user.sessionVersion += 1;
        }
      }
      return { userId: row.userId };
    },
  };
  return { store, users, tokens };
}

function mailbox() {
  const sent: Array<{ to: string; subject: string; text: string }> = [];
  return {
    sent,
    sendMail: async (message: { to: string; subject: string; text: string }) => {
      sent.push(message);
      return { ok: true };
    },
  };
}

function tokenFromMail(text: string): string {
  const match = text.match(/token=([A-Za-z0-9_-]+)/);
  assert.ok(match, "le lien doit contenir le jeton");
  return match[1];
}

const SITE = "https://usakoschool.example";

test("le jeton est aleatoire, long, et seule son empreinte est stockee", async () => {
  const a = generateResetToken();
  const b = generateResetToken();
  assert.notEqual(a.token, b.token);
  assert.ok(isPlausibleResetToken(a.token));
  assert.equal(a.tokenHash, hashResetToken(a.token));
  assert.notEqual(a.tokenHash, a.token);

  const { store, tokens } = fakeStore();
  const box = mailbox();
  await requestPasswordReset({ store, sendMail: box.sendMail, siteUrl: SITE }, "alice@example.com");
  const token = tokenFromMail(box.sent[0].text);
  assert.ok(!tokens.has(token), "le jeton en clair ne doit pas etre en base");
  assert.ok(tokens.has(hashResetToken(token)));
});

test("le lien envoye pointe vers la page de reinitialisation du site", async () => {
  const { store } = fakeStore();
  const box = mailbox();
  const outcome = await requestPasswordReset(
    { store, sendMail: box.sendMail, siteUrl: SITE },
    "  Alice@Example.com ",
  );
  assert.equal(outcome, "sent");
  assert.equal(box.sent.length, 1);
  assert.equal(box.sent[0].to, "alice@example.com");
  assert.ok(box.sent[0].text.includes(`${SITE}/reinitialiser-mot-de-passe?token=`));
  assert.ok(!/[\u2013\u2014]/.test(box.sent[0].text + box.sent[0].subject));
});

test("le jeton est a usage unique", async () => {
  const { store, users } = fakeStore();
  const box = mailbox();
  await requestPasswordReset({ store, sendMail: box.sendMail, siteUrl: SITE }, "alice@example.com");
  const token = tokenFromMail(box.sent[0].text);
  const deps = { store, hashPassword: async (p: string) => `hash:${p}` };

  const first = await completePasswordReset(deps, token, "nouveau-mdp-1");
  assert.equal(first.ok, true);
  assert.equal(users.get("alice@example.com")?.passwordHash, "hash:nouveau-mdp-1");

  const second = await completePasswordReset(deps, token, "autre-mdp-2");
  assert.equal(second.ok, false);
  assert.equal(users.get("alice@example.com")?.passwordHash, "hash:nouveau-mdp-1");
});

test("le jeton expire au bout d'une heure", async () => {
  const { store, users } = fakeStore();
  const box = mailbox();
  const t0 = new Date("2026-12-07T10:00:00Z");
  await requestPasswordReset(
    { store, sendMail: box.sendMail, siteUrl: SITE, now: () => t0 },
    "alice@example.com",
  );
  assert.equal(RESET_TOKEN_TTL_MS, 60 * 60 * 1000);
  const token = tokenFromMail(box.sent[0].text);
  const hashPassword = async (p: string) => `hash:${p}`;

  const late = await completePasswordReset(
    { store, hashPassword, now: () => new Date(t0.getTime() + RESET_TOKEN_TTL_MS) },
    token,
    "nouveau-mdp-1",
  );
  assert.equal(late.ok, false, "pile a l'heure limite, le lien est refuse");
  assert.equal(users.get("alice@example.com")?.passwordHash, "ancien");

  const inTime = await completePasswordReset(
    { store, hashPassword, now: () => new Date(t0.getTime() + RESET_TOKEN_TTL_MS - 1000) },
    token,
    "nouveau-mdp-1",
  );
  assert.equal(inTime.ok, true);
});

test("un nouveau lien remplace l'ancien", async () => {
  const { store } = fakeStore();
  const box = mailbox();
  const deps = { store, sendMail: box.sendMail, siteUrl: SITE };
  await requestPasswordReset(deps, "alice@example.com");
  await requestPasswordReset(deps, "alice@example.com");
  const [oldToken, newToken] = box.sent.map((m) => tokenFromMail(m.text));
  const complete = { store, hashPassword: async (p: string) => p };
  assert.equal((await completePasswordReset(complete, oldToken, "nouveau-mdp-1")).ok, false);
  assert.equal((await completePasswordReset(complete, newToken, "nouveau-mdp-1")).ok, true);
});

test("la reinitialisation invalide les sessions ouvertes (session_version + 1)", async () => {
  const { store, users } = fakeStore();
  const box = mailbox();
  await requestPasswordReset({ store, sendMail: box.sendMail, siteUrl: SITE }, "alice@example.com");
  const before = users.get("alice@example.com")!.sessionVersion;
  await completePasswordReset(
    { store, hashPassword: async (p) => p },
    tokenFromMail(box.sent[0].text),
    "nouveau-mdp-1",
  );
  assert.equal(users.get("alice@example.com")!.sessionVersion, before + 1);
});

test("un jeton invente ou mal forme est refuse sans toucher la base", async () => {
  const { store } = fakeStore();
  let hashed = 0;
  const deps = {
    store,
    hashPassword: async (p: string) => {
      hashed += 1;
      return p;
    },
  };
  assert.equal((await completePasswordReset(deps, "abc", "nouveau-mdp-1")).ok, false);
  assert.equal((await completePasswordReset(deps, undefined, "nouveau-mdp-1")).ok, false);
  assert.equal(hashed, 0);
  assert.equal(
    (await completePasswordReset(deps, generateResetToken().token, "nouveau-mdp-1")).ok,
    false,
  );
});

test("compte inconnu : aucun jeton, aucun e-mail", async () => {
  const { store, tokens } = fakeStore();
  const box = mailbox();
  const outcome = await requestPasswordReset(
    { store, sendMail: box.sendMail, siteUrl: SITE },
    "personne@example.com",
  );
  assert.equal(outcome, "no_account");
  assert.equal(box.sent.length, 0);
  assert.equal(tokens.size, 0);
});

test("sans SMTP (envoi en echec) la demande ne casse pas", async () => {
  const { store } = fakeStore();
  const outcome = await requestPasswordReset(
    {
      store,
      sendMail: async () => ({ ok: false, error: "L'envoi d'e-mail n'est pas disponible." }),
      siteUrl: SITE,
    },
    "alice@example.com",
  );
  assert.equal(outcome, "mail_failed");
});

test("memes regles de mot de passe qu'a l'inscription", () => {
  assert.equal(passwordSchema.safeParse("1234567").success, false);
  assert.equal(passwordSchema.safeParse("12345678").success, true);
  assert.equal(passwordSchema.safeParse("a".repeat(129)).success, false);
  const base = { email: "a@b.fr", role: "teacher" as const };
  assert.equal(registerSchema.safeParse({ ...base, password: "1234567" }).success, false);
  assert.equal(registerSchema.safeParse({ ...base, password: "12345678" }).success, true);
});

test("changer son mot de passe : mot de passe actuel exige, sessions des autres appareils fermees", async () => {
  let hash = "h:actuel-ok";
  let version = 2;
  const store: ChangePasswordStore = {
    async getPasswordHash(id) {
      return id === 1n ? hash : null;
    },
    async setPassword(_id, newHash) {
      hash = newHash;
      version += 1;
      return version;
    },
  };
  const deps = {
    store,
    compare: async (password: string, stored: string) => stored === `h:${password}`,
    hashPassword: async (password: string) => `h:${password}`,
  };

  assert.deepEqual(await changePassword(deps, 1n, "mauvais", "nouveau-mdp-1"), {
    ok: false,
    reason: "wrong_current",
  });
  assert.equal(hash, "h:actuel-ok");
  assert.deepEqual(await changePassword(deps, 1n, "actuel-ok", "actuel-ok"), {
    ok: false,
    reason: "same_password",
  });
  assert.deepEqual(await changePassword(deps, 9n, "x", "nouveau-mdp-1"), {
    ok: false,
    reason: "no_account",
  });
  assert.deepEqual(await changePassword(deps, 1n, "actuel-ok", "nouveau-mdp-1"), {
    ok: true,
    sessionVersion: 3,
  });
  assert.equal(hash, "h:nouveau-mdp-1");
});

test("la reponse neutre ne mentionne ni compte trouve ni compte absent", () => {
  assert.ok(FORGOT_PASSWORD_NEUTRAL_MESSAGE.startsWith("Si un compte existe"));
  assert.ok(!/[\u2013\u2014]/.test(FORGOT_PASSWORD_NEUTRAL_MESSAGE));
  assert.ok(!/\bvous\b/i.test(FORGOT_PASSWORD_NEUTRAL_MESSAGE));
});
