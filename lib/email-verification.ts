import { createHash, randomInt, timingSafeEqual } from "node:crypto";

import { accountEmailIsVerified, claimableEmail } from "@/lib/auth/email-verified";
import { prisma } from "@/lib/db";
import { checkRateLimit, recordRateLimit } from "@/lib/rate-limit";
import { deliverVerificationCode } from "@/lib/verification-mail";

// Confirmation de l'adresse de connexion par un code à 6 chiffres.
// Une fois confirmée, les achats faits sans compte avec cette adresse
// sont rattachés au compte et visibles dans Mes achats.

const CODE_TTL_MS = 15 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;

export const EMAIL_VERIFICATION_SELECT = {
  id: true,
  email: true,
  emailVerifiedAt: true,
  verifiedAt: true,
  verificationMethod: true,
  verificationEmail: true,
} as const;

function hashCode(userId: bigint, code: string) {
  const pepper = process.env.AUTH_SECRET ?? "verification";
  return createHash("sha256").update(`${pepper}:email:${userId.toString()}:${code}`).digest("hex");
}

function codesMatch(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function failure(error: string, status: number) {
  return { error, status } as const;
}

function toUserId(userId: bigint | string | null | undefined): bigint | null {
  if (typeof userId === "bigint") return userId;
  if (typeof userId === "string" && /^\d{1,19}$/.test(userId)) return BigInt(userId);
  return null;
}

// E-mail du compte s'il est confirmé, sinon null.
export async function verifiedEmailForAccount(
  userId: bigint | string | null | undefined,
  sessionEmail: string | null | undefined,
): Promise<string | null> {
  const id = toUserId(userId);
  if (id === null || !sessionEmail) return null;
  const user = await prisma.user.findUnique({ where: { id }, select: EMAIL_VERIFICATION_SELECT });
  return claimableEmail(user, sessionEmail);
}

export async function isAccountEmailVerified(userId: bigint | string): Promise<boolean> {
  const id = toUserId(userId);
  if (id === null) return false;
  const user = await prisma.user.findUnique({ where: { id }, select: EMAIL_VERIFICATION_SELECT });
  return user ? accountEmailIsVerified(user) : false;
}

export async function sendEmailVerificationCode(params: { userId: bigint; ipAddress?: string }) {
  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    select: EMAIL_VERIFICATION_SELECT,
  });
  if (!user) return failure("Session invalide.", 401);
  if (accountEmailIsVerified(user)) return failure("Ton adresse est déjà confirmée.", 409);

  const quota = await checkRateLimit({
    action: "email_code",
    userId: user.id,
    ipAddress: params.ipAddress,
  });
  if (!quota.ok) return failure(quota.error, quota.status);

  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const delivered = await deliverVerificationCode(user.email, code, {
    subject: "Confirme ton adresse Usako School",
    text: [
      "Bonjour,",
      "",
      `Ton code pour confirmer ton adresse est ${code}. Il expire dans 15 minutes.`,
      "",
      "Une fois ton adresse confirmée, tes achats faits sans compte apparaissent dans Mes achats.",
      "",
      "Si tu n'as rien demandé, tu peux ignorer ce message.",
      "",
      "Usako School",
    ].join("\n"),
  });
  if (!delivered.ok) return failure(delivered.error, 503);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        emailCodeHash: hashCode(user.id, code),
        emailCodeExpiresAt: new Date(Date.now() + CODE_TTL_MS),
        emailCodeAttempts: 0,
      },
    });
    await recordRateLimit(tx, {
      action: "email_code",
      userId: user.id,
      ipAddress: params.ipAddress,
    });
  });

  return { sent: true as const, email: user.email };
}

export async function confirmEmailVerificationCode(userId: bigint, rawCode: string) {
  const code = rawCode.trim();
  if (!/^\d{6}$/.test(code)) return failure("Le code doit contenir 6 chiffres.", 400);

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      ...EMAIL_VERIFICATION_SELECT,
      emailCodeHash: true,
      emailCodeExpiresAt: true,
      emailCodeAttempts: true,
    },
  });
  if (!user) return failure("Session invalide.", 401);
  if (accountEmailIsVerified(user)) return { verified: true as const, email: user.email };
  if (!user.emailCodeHash || !user.emailCodeExpiresAt) {
    return failure("Demande un code avant de le saisir.", 400);
  }
  if (user.emailCodeAttempts >= MAX_CODE_ATTEMPTS) {
    return failure("Trop d'essais. Demande un nouveau code.", 429);
  }
  if (user.emailCodeExpiresAt.getTime() < Date.now()) {
    return failure("Ce code a expiré. Demande-en un nouveau.", 400);
  }
  if (!codesMatch(user.emailCodeHash, hashCode(user.id, code))) {
    const attempts = user.emailCodeAttempts + 1;
    const blocked = attempts >= MAX_CODE_ATTEMPTS;
    await prisma.user.update({
      where: { id: user.id },
      data: blocked
        ? { emailCodeAttempts: attempts, emailCodeHash: null, emailCodeExpiresAt: null }
        : { emailCodeAttempts: attempts },
    });
    return failure(
      blocked ? "Trop d'essais. Demande un nouveau code." : "Code incorrect.",
      blocked ? 429 : 400,
    );
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerifiedAt: new Date(),
      emailCodeHash: null,
      emailCodeExpiresAt: null,
      emailCodeAttempts: 0,
    },
  });
  return { verified: true as const, email: user.email };
}
