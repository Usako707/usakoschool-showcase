import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { unlink } from "node:fs/promises";

import { Prisma } from "@prisma/client";

import { isAcademicEmail } from "@/lib/academic-domains";
import { prisma } from "@/lib/db";
import { checkRateLimit, recordRateLimit } from "@/lib/rate-limit";
import { resolveManagedResourcePath, isPrivateResourceFileUrl } from "@/lib/resource-file-storage";
import { forgetUnreferencedProofUpload } from "@/lib/upload-quota-store";
import {
  accountIsVerified,
  PARENT_EXPOSURE_MESSAGE,
  teacherExposureError,
} from "@/lib/access-policy";
import { deliverVerificationCode } from "@/lib/verification-mail";

export {
  accountIsVerified,
  EXPOSURE_MESSAGE,
  PARENT_EXPOSURE_MESSAGE,
  PUBLISH_MESSAGE,
  teacherExposureError,
} from "@/lib/access-policy";

/**
 * Verification blocks exposure, not personal work.
 * Packs, trombinoscope, print and the private vault stay open to every
 * signed-in account, including parents (homeschooling).
 * Shares, Tout le monde, contact discovery, private groups and forum
 * posts or replies require a verified teacher account. Parents never
 * get those exchanges. Admins count as verified.
 *
 * Codes live on the user row (hash, expiry, attempts). There is no second user table.
 * Without SMTP_HOST, development logs the code. Production refuses to pretend it was sent.
 */

export const TARGET_UNVERIFIED_MESSAGE = "Ce compte n'est pas encore vérifié.";

const CODE_TTL_MS = 15 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;

function personName(user: { email: string; firstName: string | null; lastName: string | null }) {
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  return name || user.email;
}

export async function assertTeacherExposure(userId: bigint, role: "teacher" | "parent" | "admin") {
  if (role === "admin") {
    return null;
  }

  if (role !== "teacher") {
    return { error: PARENT_EXPOSURE_MESSAGE, status: 403 as const };
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, verifiedAt: true },
  });

  const error = teacherExposureError(user?.role ?? role, user?.verifiedAt ?? null);
  if (error) {
    return { error, status: 403 as const };
  }

  return null;
}

function hashCode(userId: bigint, code: string) {
  const pepper = process.env.AUTH_SECRET ?? "verification";
  return createHash("sha256").update(`${pepper}:${userId.toString()}:${code}`).digest("hex");
}

function codesMatch(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);

  if (a.length !== b.length) {
    return false;
  }

  return timingSafeEqual(a, b);
}

function failure(error: string, status: number) {
  return { error, status } as const;
}

async function removeProofFile(fileUrl: string | null) {
  if (!fileUrl || !isPrivateResourceFileUrl(fileUrl)) {
    return;
  }

  const resolved = resolveManagedResourcePath(fileUrl);

  if (!resolved) {
    return;
  }

  await unlink(resolved).catch(() => {});
  await forgetUnreferencedProofUpload(fileUrl);
}

const clearedChallenge = {
  verificationCodeHash: null,
  verificationCodeExpiresAt: null,
  verificationCodeAttempts: 0,
  pendingProofUrl: null,
  pendingProofName: null,
  pendingProofNote: null,
  pendingProofSubmittedAt: null,
} as const;

export async function getVerificationStatus(userId: bigint) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      role: true,
      verifiedAt: true,
      verificationMethod: true,
      verificationEmail: true,
      pendingProofName: true,
      pendingProofNote: true,
      pendingProofSubmittedAt: true,
      sponsor: { select: { email: true, firstName: true, lastName: true } },
    },
  });

  if (!user) {
    return failure("Session invalide.", 401);
  }

  return {
    verified: accountIsVerified(user),
    verifiedAt: user.verifiedAt,
    method: user.role === "admin" ? ("admin" as const) : user.verificationMethod,
    verificationEmail: user.verificationEmail,
    loginEmail: user.email,
    proofPending: user.verifiedAt == null && user.pendingProofSubmittedAt != null,
    proof: user.pendingProofSubmittedAt
      ? {
          fileName: user.pendingProofName,
          schoolName: user.pendingProofNote,
          submittedAt: user.pendingProofSubmittedAt,
        }
      : null,
    sponsor: user.sponsor
      ? {
          email: user.sponsor.email,
          name: personName(user.sponsor),
        }
      : null,
  };
}

export async function sendAcademicCode(params: {
  userId: bigint;
  email: string;
  ipAddress?: string;
}) {
  const email = params.email.toLowerCase().trim();

  if (!isAcademicEmail(email)) {
    return failure("Cette adresse n'est pas un email d'académie ou de education.gouv.fr.", 400);
  }

  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    select: { id: true, role: true, verifiedAt: true, email: true },
  });

  if (!user) {
    return failure("Session invalide.", 401);
  }

  if (accountIsVerified(user)) {
    return failure("Ton compte est déjà vérifié.", 409);
  }

  const [loginOwner, verificationOwner] = await Promise.all([
    prisma.user.findUnique({ where: { email }, select: { id: true } }),
    prisma.user.findUnique({ where: { verificationEmail: email }, select: { id: true } }),
  ]);

  if (loginOwner && loginOwner.id !== user.id) {
    return failure("Cet email est déjà utilisé par un compte.", 409);
  }

  if (verificationOwner && verificationOwner.id !== user.id) {
    return failure("Cet email académique est déjà lié à un compte.", 409);
  }

  const quota = await checkRateLimit({
    action: "verification_code",
    userId: user.id,
    ipAddress: params.ipAddress,
  });

  if (!quota.ok) {
    return failure(quota.error, quota.status);
  }

  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const delivered = await deliverVerificationCode(email, code);

  if (!delivered.ok) {
    return failure(delivered.error, 503);
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          verificationEmail: email,
          verificationCodeHash: hashCode(user.id, code),
          verificationCodeExpiresAt: new Date(Date.now() + CODE_TTL_MS),
          verificationCodeAttempts: 0,
        },
      });
      await recordRateLimit(tx, {
        action: "verification_code",
        userId: user.id,
        ipAddress: params.ipAddress,
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return failure("Cet email académique est déjà lié à un compte.", 409);
    }

    throw error;
  }

  return { sent: true as const, email };
}

export async function confirmAcademicCode(userId: bigint, rawCode: string) {
  const code = rawCode.trim();

  if (!/^\d{6}$/.test(code)) {
    return failure("Le code doit contenir 6 chiffres.", 400);
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      role: true,
      verifiedAt: true,
      verificationEmail: true,
      verificationCodeHash: true,
      verificationCodeExpiresAt: true,
      verificationCodeAttempts: true,
      pendingProofUrl: true,
    },
  });

  if (!user) {
    return failure("Session invalide.", 401);
  }

  if (accountIsVerified(user)) {
    return failure("Ton compte est déjà vérifié.", 409);
  }

  if (!user.verificationCodeHash || !user.verificationCodeExpiresAt || !user.verificationEmail) {
    return failure("Demande un code avant de le saisir.", 400);
  }

  if (user.verificationCodeAttempts >= MAX_CODE_ATTEMPTS) {
    return failure("Trop d'essais. Demande un nouveau code.", 429);
  }

  if (user.verificationCodeExpiresAt.getTime() < Date.now()) {
    return failure("Ce code a expiré. Demande-en un nouveau.", 400);
  }

  if (!codesMatch(user.verificationCodeHash, hashCode(user.id, code))) {
    const attempts = user.verificationCodeAttempts + 1;
    await prisma.user.update({
      where: { id: user.id },
      data:
        attempts >= MAX_CODE_ATTEMPTS
          ? {
              verificationCodeAttempts: attempts,
              verificationCodeHash: null,
              verificationCodeExpiresAt: null,
            }
          : { verificationCodeAttempts: attempts },
    });

    return failure(
      attempts >= MAX_CODE_ATTEMPTS ? "Trop d'essais. Demande un nouveau code." : "Code incorrect.",
      attempts >= MAX_CODE_ATTEMPTS ? 429 : 400,
    );
  }

  await removeProofFile(user.pendingProofUrl);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        verifiedAt: new Date(),
        verificationMethod: "academic_email",
        ...clearedChallenge,
        verificationEmail: user.verificationEmail,
      },
    });
    await tx.notification.create({
      data: {
        userId: user.id,
        type: "account_verified",
        title: "Compte vérifié",
        body: "Ton adresse académique est confirmée. Tu peux partager, publier et écrire sur le forum.",
      },
    });
  });

  return { verified: true as const, method: "academic_email" as const };
}

export async function submitSchoolProof(params: {
  userId: bigint;
  fileUrl: string;
  fileName: string;
  schoolName: string;
}) {
  const schoolName = params.schoolName.trim();

  if (schoolName.length < 2 || schoolName.length > 120) {
    return failure("Indique le nom de l'école (2 à 120 caractères).", 400);
  }

  if (!isPrivateResourceFileUrl(params.fileUrl) || !resolveManagedResourcePath(params.fileUrl)) {
    return failure("Le justificatif doit provenir de l'envoi sécurisé.", 400);
  }

  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    select: { id: true, role: true, verifiedAt: true, pendingProofUrl: true },
  });

  if (!user) {
    return failure("Session invalide.", 401);
  }

  if (accountIsVerified(user)) {
    return failure("Ton compte est déjà vérifié.", 409);
  }

  const quota = await checkRateLimit({ action: "proof_upload", userId: user.id });

  if (!quota.ok) {
    return failure(quota.error, quota.status);
  }

  const previousUrl = user.pendingProofUrl;
  const fileName = params.fileName.trim().slice(0, 180) || "justificatif";

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        pendingProofUrl: params.fileUrl,
        pendingProofName: fileName,
        pendingProofNote: schoolName,
        pendingProofSubmittedAt: new Date(),
      },
    });
    await recordRateLimit(tx, { action: "proof_upload", userId: user.id });
  });

  await forgetUnreferencedProofUpload(params.fileUrl);

  if (previousUrl && previousUrl !== params.fileUrl) {
    await removeProofFile(previousUrl);
  }

  return { pending: true as const };
}

export async function sponsorTeacher(sponsorUserId: bigint, email: string) {
  const normalized = email.toLowerCase().trim();
  const sponsor = await prisma.user.findUnique({
    where: { id: sponsorUserId },
    select: {
      id: true,
      role: true,
      verifiedAt: true,
      firstName: true,
      lastName: true,
      email: true,
    },
  });

  if (!sponsor) {
    return failure("Session invalide.", 401);
  }

  if (!accountIsVerified(sponsor)) {
    return failure("Seule une enseignante vérifiée peut parrainer.", 403);
  }

  const target = await prisma.user.findUnique({
    where: { email: normalized },
    select: { id: true, role: true, verifiedAt: true },
  });

  if (!target) {
    return failure("Aucun compte avec cet email.", 404);
  }

  if (target.id === sponsor.id) {
    return failure("Tu ne peux pas te parrainer toi-même.", 400);
  }

  if (target.role === "parent") {
    return failure("Ce compte ne peut pas être parrainé.", 400);
  }

  if (accountIsVerified(target)) {
    return failure("Ce compte est déjà vérifié.", 409);
  }

  const quota = await checkRateLimit({ action: "sponsorship", userId: sponsor.id });

  if (!quota.ok) {
    return failure(quota.error, quota.status);
  }

  const sponsorName = personName(sponsor);

  const outcome = await prisma.$transaction(async (tx) => {
    const fresh = await tx.user.findUnique({
      where: { id: target.id },
      select: { verifiedAt: true, role: true, pendingProofUrl: true },
    });

    if (!fresh || accountIsVerified(fresh)) {
      return { kind: "already" as const, proofUrl: null };
    }

    await tx.user.update({
      where: { id: target.id },
      data: {
        verifiedAt: new Date(),
        verificationMethod: "sponsorship",
        sponsoredByUserId: sponsor.id,
        verificationEmail: null,
        ...clearedChallenge,
      },
    });
    await tx.notification.create({
      data: {
        userId: target.id,
        type: "account_verified",
        title: "Compte vérifié",
        body: `${sponsorName} a vérifié ton compte par parrainage. Tu peux partager, publier et écrire sur le forum.`.slice(
          0,
          500,
        ),
        actorUserId: sponsor.id,
      },
    });
    await recordRateLimit(tx, { action: "sponsorship", userId: sponsor.id });

    return { kind: "ok" as const, proofUrl: fresh.pendingProofUrl };
  });

  if (outcome.kind === "already") {
    return failure("Ce compte est déjà vérifié.", 409);
  }

  await removeProofFile(outcome.proofUrl);

  return { verified: true as const, method: "sponsorship" as const };
}

export async function listPendingProofs() {
  const rows = await prisma.user.findMany({
    where: { verifiedAt: null, pendingProofSubmittedAt: { not: null } },
    orderBy: { pendingProofSubmittedAt: "asc" },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      pendingProofName: true,
      pendingProofNote: true,
      pendingProofSubmittedAt: true,
    },
  });

  return {
    proofs: rows.map((row) => ({
      userId: row.id.toString(),
      email: row.email,
      name: personName(row),
      fileName: row.pendingProofName,
      schoolName: row.pendingProofNote,
      submittedAt: row.pendingProofSubmittedAt,
    })),
  };
}

export async function reviewSchoolProof(params: { userId: bigint; approve: boolean }) {
  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    select: {
      id: true,
      role: true,
      verifiedAt: true,
      pendingProofUrl: true,
      pendingProofSubmittedAt: true,
    },
  });

  if (!user || !user.pendingProofSubmittedAt || user.verifiedAt) {
    return failure("Aucun justificatif en attente pour ce compte.", 404);
  }

  if (!params.approve) {
    await removeProofFile(user.pendingProofUrl);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        pendingProofUrl: null,
        pendingProofName: null,
        pendingProofNote: null,
        pendingProofSubmittedAt: null,
      },
    });

    return { status: "rejected" as const };
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        verifiedAt: new Date(),
        verificationMethod: "school_proof",
        verificationCodeHash: null,
        verificationCodeExpiresAt: null,
        verificationCodeAttempts: 0,
        pendingProofSubmittedAt: null,
      },
    });
    await tx.notification.create({
      data: {
        userId: user.id,
        type: "account_verified",
        title: "Compte vérifié",
        body: "Ton justificatif a été accepté. Tu peux partager, publier et écrire sur le forum.",
      },
    });
  });

  return { status: "approved" as const };
}

export async function readPendingProofPath(userId: bigint) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { pendingProofUrl: true, pendingProofName: true },
  });

  if (!user?.pendingProofUrl) {
    return failure("Justificatif introuvable.", 404);
  }

  const resolved = resolveManagedResourcePath(user.pendingProofUrl);

  if (!resolved) {
    return failure("Justificatif introuvable.", 404);
  }

  return { path: resolved, fileName: user.pendingProofName || "justificatif" };
}

// Action de l'administration sur le badge « Enseignant vérifié » d'un compte enseignant.
// Valider : le compte devient vérifié, comme après une vérification acceptée.
// Retirer : le compte revient exactement à l'état d'un compte jamais vérifié
// (verifiedAt, méthode, adresse académique, parrain et justificatif effacés),
// et il peut refaire une vérification ensuite.
export async function setTeacherBadgeByAdmin(params: {
  userId: bigint;
  action: "validate" | "remove";
  actorUserId: bigint;
}) {
  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    select: { id: true, role: true, verifiedAt: true, pendingProofUrl: true },
  });

  if (!user) {
    return failure("Compte introuvable.", 404);
  }

  if (user.role !== "teacher") {
    return failure("Le badge ne concerne que les comptes enseignant.", 400);
  }

  if (params.action === "validate") {
    if (user.verifiedAt) {
      return failure("Ce compte a déjà le badge.", 409);
    }

    await removeProofFile(user.pendingProofUrl);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          verifiedAt: new Date(),
          // Pas de nouvelle valeur d'enum : une validation par l'administration
          // se reconnaît à un compte vérifié sans méthode.
          verificationMethod: null,
          verificationEmail: null,
          sponsoredByUserId: null,
          ...clearedChallenge,
        },
      });
      await tx.notification.create({
        data: {
          userId: user.id,
          type: "account_verified",
          title: "Compte vérifié",
          body: "L'administration a validé ton badge Enseignant vérifié. Tu peux partager, publier et écrire sur le forum.",
          actorUserId: params.actorUserId,
        },
      });
    });

    return { status: "validated" as const };
  }

  if (!user.verifiedAt) {
    return failure("Ce compte n'a pas le badge.", 409);
  }

  await removeProofFile(user.pendingProofUrl);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        verifiedAt: null,
        verificationMethod: null,
        verificationEmail: null,
        sponsoredByUserId: null,
        ...clearedChallenge,
      },
    });
    await tx.notification.create({
      data: {
        userId: user.id,
        type: "account_verified",
        title: "Badge Enseignant vérifié retiré",
        body: "L'administration a retiré ton badge Enseignant vérifié. Tu peux refaire une vérification depuis ta page Vérification.",
        actorUserId: params.actorUserId,
      },
    });
  });

  return { status: "removed" as const };
}
