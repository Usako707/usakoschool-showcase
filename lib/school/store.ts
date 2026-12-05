import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/db";
import { deliverMail } from "@/lib/mail";
import { updateStripeSubscriptionQuantity } from "@/lib/payments/stripe";
import { periodEndFromSubscription } from "@/lib/premium/subscription";
import {
  canUseSchoolSubscription,
  countOccupiedSeats,
  extractSchoolSubscriptionId,
  isExplicitSchoolWebhookEvent,
  isSchoolSubscriptionActive,
  minSchoolSeats,
  nextSchoolSubscriptionState,
  normalizeSchoolName,
  parseOwnerTakesSeat,
  parseSchoolWebhookEvent,
  validateSeatCount,
  type SchoolApplyInput,
} from "@/lib/school/subscription";

type DbClient = Prisma.TransactionClient | typeof prisma;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function generateToken(): string {
  return randomBytes(24).toString("hex");
}

function generateInviteCode(): string {
  return randomBytes(16).toString("hex");
}

export async function findActiveSchoolMembershipForUser(
  userId: bigint,
  now = new Date(),
  db: DbClient = prisma,
) {
  const memberships = await db.schoolMember.findMany({
    where: { userId, status: "active" },
    include: {
      school: {
        include: {
          owner: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  for (const membership of memberships) {
    if (isSchoolSubscriptionActive(membership.school, now)) {
      return membership;
    }
  }
  return null;
}

export async function hasActiveSchoolPremium(
  userId: bigint,
  now = new Date(),
  db: DbClient = prisma,
): Promise<boolean> {
  const active = await findActiveSchoolMembershipForUser(userId, now, db);
  return active !== null;
}

export async function findOwnedSchoolSubscription(ownerUserId: bigint) {
  return prisma.schoolSubscription.findFirst({
    where: { ownerUserId },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    include: {
      members: {
        orderBy: [{ role: "desc" }, { createdAt: "asc" }],
        include: {
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              role: true,
            },
          },
        },
      },
    },
  });
}

export async function createOrUpdateDraftSchool(input: {
  ownerUserId: bigint;
  schoolName: string;
  seatCount: number;
  ownerTakesSeat?: unknown;
}): Promise<
  | {
      ok: true;
      school: {
        id: bigint;
        schoolName: string;
        seatCount: number;
        ownerTakesSeat: boolean;
        stripeCustomerId: string | null;
      };
    }
  | { ok: false; error: string; status: number }
> {
  const name = normalizeSchoolName(input.schoolName);
  if (!name) {
    return {
      ok: false,
      error: "Indique le nom de ton école (entre 2 et 160 caractères).",
      status: 400,
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: input.ownerUserId },
    select: { id: true, role: true, stripeCustomerId: true },
  });
  if (!user) {
    return { ok: false, error: "Compte introuvable.", status: 404 };
  }
  if (!canUseSchoolSubscription(user.role)) {
    return {
      ok: false,
      error: "L'offre École est réservée aux comptes enseignants (elle n'est pas disponible pour les comptes parents).",
      status: 403,
    };
  }

  const existing = await findOwnedSchoolSubscription(input.ownerUserId);
  if (existing && isSchoolSubscriptionActive(existing)) {
    return {
      ok: false,
      error: "Tu gères déjà un abonnement École actif. Modifie le nombre de sièges depuis ton tableau École.",
      status: 409,
    };
  }

  const ownerTakesSeat = parseOwnerTakesSeat(input.ownerTakesSeat);
  const occupied = existing ? countOccupiedSeats(existing.members) : 0;
  const reservedForOwner = ownerTakesSeat ? 1 : 0;
  const seatValidation = validateSeatCount(
    input.seatCount,
    Math.max(occupied, reservedForOwner),
    ownerTakesSeat,
  );
  if (!seatValidation.ok) {
    return { ok: false, error: seatValidation.error, status: 400 };
  }

  if (existing && existing.status === "inactive" && !existing.stripeSubscriptionId) {
    const updated = await prisma.schoolSubscription.update({
      where: { id: existing.id },
      data: {
        schoolName: name,
        seatCount: seatValidation.seatCount,
        ownerTakesSeat,
      },
      select: {
        id: true,
        schoolName: true,
        seatCount: true,
        ownerTakesSeat: true,
        stripeCustomerId: true,
      },
    });
    return {
      ok: true,
      school: {
        ...updated,
        stripeCustomerId: updated.stripeCustomerId ?? user.stripeCustomerId,
      },
    };
  }

  const created = await prisma.schoolSubscription.create({
    data: {
      ownerUserId: input.ownerUserId,
      schoolName: name,
      seatCount: seatValidation.seatCount,
      ownerTakesSeat,
      stripeCustomerId: user.stripeCustomerId,
      status: "inactive",
    },
    select: {
      id: true,
      schoolName: true,
      seatCount: true,
      ownerTakesSeat: true,
      stripeCustomerId: true,
    },
  });
  return { ok: true, school: created };
}

export async function isSchoolSubscriptionWebhookTarget(
  eventType: string,
  object: Record<string, unknown>,
): Promise<boolean> {
  if (isExplicitSchoolWebhookEvent(eventType, object)) {
    return true;
  }
  const subscriptionId = extractSchoolSubscriptionId(eventType, object);
  if (!subscriptionId) return false;
  const existing = await prisma.schoolSubscription.findUnique({
    where: { stripeSubscriptionId: subscriptionId },
    select: { id: true },
  });
  return existing !== null;
}

async function findSchoolForEvent(event: SchoolApplyInput) {
  if (event.schoolId) {
    const byId = await prisma.schoolSubscription.findUnique({
      where: { id: BigInt(event.schoolId) },
    });
    if (byId) return byId;
  }
  if (event.subscriptionId) {
    const bySub = await prisma.schoolSubscription.findUnique({
      where: { stripeSubscriptionId: event.subscriptionId },
    });
    if (bySub) return bySub;
  }
  return null;
}

export async function applySchoolEvent(
  event: SchoolApplyInput,
): Promise<{ ok: true } | { error: string }> {
  const school = await findSchoolForEvent(event);
  if (!school) return { error: "Abonnement École introuvable pour cet événement." };

  const next = nextSchoolSubscriptionState(
    {
      stripeCustomerId: school.stripeCustomerId,
      stripeSubscriptionId: school.stripeSubscriptionId,
      stripeSubscriptionItemId: school.stripeSubscriptionItemId,
      seatCount: school.seatCount,
      status: school.status,
      currentPeriodEnd: school.currentPeriodEnd,
    },
    event,
  );

  const shouldHaveInviteCode =
    !school.inviteCode &&
    isSchoolSubscriptionActive({ status: next.status, currentPeriodEnd: next.currentPeriodEnd });

  try {
    await prisma.$transaction(async (tx) => {
      await tx.schoolSubscription.update({
        where: { id: school.id },
        data: {
          stripeCustomerId: next.stripeCustomerId,
          stripeSubscriptionId: next.stripeSubscriptionId,
          stripeSubscriptionItemId: next.stripeSubscriptionItemId,
          seatCount: next.seatCount,
          status: next.status,
          currentPeriodEnd: next.currentPeriodEnd,
          ...(shouldHaveInviteCode ? { inviteCode: generateInviteCode() } : {}),
        },
      });

      await syncOwnerMembership(tx, school.id, school.ownerUserId, school.ownerTakesSeat);
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { error: "Conflit d'identifiant Stripe sur l'abonnement École." };
    }
    throw error;
  }

  return { ok: true };
}

export async function handleSchoolWebhookEvent(
  eventType: string,
  object: Record<string, unknown>,
  livemode: unknown,
  expectLive: boolean,
): Promise<{ status: number; body: { ok?: boolean; error?: string } }> {
  const parsed = parseSchoolWebhookEvent(eventType, object, livemode, expectLive);
  if (!parsed.ok) {
    if (parsed.ignore) return { status: 200, body: { ok: true } };
    return { status: 400, body: { error: parsed.error } };
  }
  const applied = await applySchoolEvent(parsed.data);
  if ("error" in applied) return { status: 400, body: { error: applied.error } };
  return { status: 200, body: { ok: true } };
}

export async function updateSchoolSeats(input: {
  ownerUserId: bigint;
  seatCount: unknown;
}): Promise<{ ok: true; seatCount: number } | { ok: false; error: string; status: number }> {
  const school = await findOwnedSchoolSubscription(input.ownerUserId);
  if (!school) {
    return { ok: false, error: "Aucun abonnement École trouvé.", status: 404 };
  }
  if (!isSchoolSubscriptionActive(school) || !school.stripeSubscriptionId) {
    return {
      ok: false,
      error: "L'abonnement École doit être actif pour modifier le nombre de sièges.",
      status: 409,
    };
  }
  if (school.status === "canceled") {
    return {
      ok: false,
      error: "Cet abonnement est résilié. Réactive-le depuis le portail Stripe avant de modifier les sièges.",
      status: 409,
    };
  }

  const occupied = countOccupiedSeats(school.members);
  const validation = validateSeatCount(input.seatCount, occupied, school.ownerTakesSeat);
  if (!validation.ok) {
    return { ok: false, error: validation.error, status: 400 };
  }

  if (validation.seatCount === school.seatCount) {
    return { ok: true, seatCount: school.seatCount };
  }

  const stripeUpdated = await updateStripeSubscriptionQuantity({
    subscriptionId: school.stripeSubscriptionId,
    itemId: school.stripeSubscriptionItemId,
    quantity: validation.seatCount,
  });

  const periodEnd = periodEndFromSubscription(stripeUpdated.raw);

  await prisma.schoolSubscription.update({
    where: { id: school.id },
    data: {
      seatCount: stripeUpdated.quantity,
      stripeSubscriptionItemId: stripeUpdated.itemId,
      status: stripeUpdated.status,
      ...(periodEnd ? { currentPeriodEnd: periodEnd } : {}),
    },
  });

  return { ok: true, seatCount: stripeUpdated.quantity };
}


async function syncOwnerMembership(
  tx: Prisma.TransactionClient,
  schoolId: bigint,
  ownerUserId: bigint,
  ownerTakesSeat: boolean,
) {
  const ownerMembership = await tx.schoolMember.findUnique({
    where: {
      schoolId_userId: {
        schoolId,
        userId: ownerUserId,
      },
    },
  });

  if (ownerTakesSeat) {
    if (!ownerMembership) {
      await tx.schoolMember.create({
        data: {
          schoolId,
          userId: ownerUserId,
          role: "owner",
          status: "active",
          joinedAt: new Date(),
        },
      });
      return;
    }
    if (ownerMembership.status !== "active" || ownerMembership.role !== "owner") {
      await tx.schoolMember.update({
        where: { id: ownerMembership.id },
        data: {
          role: "owner",
          status: "active",
          joinedAt: ownerMembership.joinedAt ?? new Date(),
        },
      });
    }
    return;
  }

  if (ownerMembership) {
    await tx.schoolMember.update({
      where: { id: ownerMembership.id },
      data: {
        role: "owner",
        status: "inactive",
        joinedAt: null,
      },
    });
  }
}

export async function setOwnerTakesSeat(input: {
  ownerUserId: bigint;
  takesSeat: boolean;
}): Promise<{ ok: true; ownerTakesSeat: boolean } | { ok: false; error: string; status: number }> {
  const school = await findOwnedSchoolSubscription(input.ownerUserId);
  if (!school) {
    return { ok: false, error: "Aucun abonnement École trouvé.", status: 404 };
  }
  if (!isSchoolSubscriptionActive(school)) {
    return {
      ok: false,
      error: "L'abonnement École doit être actif pour modifier ta place.",
      status: 409,
    };
  }

  if (input.takesSeat === school.ownerTakesSeat) {
    const alreadyActive = school.members.some(
      (member) => member.role === "owner" && member.status === "active",
    );
    if (input.takesSeat === alreadyActive) {
      return { ok: true, ownerTakesSeat: school.ownerTakesSeat };
    }
  }

  if (input.takesSeat) {
    if (school.seatCount < minSchoolSeats(true)) {
      return {
        ok: false,
        error:
          "Pour utiliser une place, il te faut au moins 2 sièges (la tienne et au moins une collègue). Ajoute d'abord un siège.",
        status: 409,
      };
    }
    const occupied = countOccupiedSeats(school.members);
    if (occupied >= school.seatCount) {
      return {
        ok: false,
        error:
          "Aucun siège n'est libre. Ajoute un siège ou retire une invitation avant de prendre une place.",
        status: 409,
      };
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.schoolSubscription.update({
      where: { id: school.id },
      data: { ownerTakesSeat: input.takesSeat },
    });
    await syncOwnerMembership(tx, school.id, school.ownerUserId, input.takesSeat);
  });

  return { ok: true, ownerTakesSeat: input.takesSeat };
}

export async function inviteColleagueByEmail(input: {
  ownerUserId: bigint;
  email: string;
  siteUrl: string;
}): Promise<
  | {
      ok: true;
      inviteUrl: string;
      mailSent: boolean;
      invitedEmail: string;
    }
  | { ok: false; error: string; status: number }
> {
  const normalizedEmail = input.email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalizedEmail) || normalizedEmail.length > 191) {
    return { ok: false, error: "Adresse e-mail invalide.", status: 400 };
  }

  const owner = await prisma.user.findUnique({
    where: { id: input.ownerUserId },
    select: { id: true, email: true, firstName: true, lastName: true },
  });
  if (!owner) {
    return { ok: false, error: "Compte introuvable.", status: 404 };
  }
  if (owner.email.toLowerCase() === normalizedEmail) {
    return {
      ok: false,
      error: "Tu fais déjà partie de l'école en tant que référente.",
      status: 400,
    };
  }

  const existingTargetUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true, role: true },
  });
  if (existingTargetUser && !canUseSchoolSubscription(existingTargetUser.role)) {
    return {
      ok: false,
      error:
        "Ce compte est un compte parent. L'abonnement École est réservé aux comptes enseignants.",
      status: 400,
    };
  }

  const school = await findOwnedSchoolSubscription(input.ownerUserId);
  if (!school || !isSchoolSubscriptionActive(school)) {
    return {
      ok: false,
      error: "Active d'abord l'abonnement École avant d'inviter des collègues.",
      status: 409,
    };
  }

  const alreadyMember = school.members.some(
    (member) =>
      member.invitedEmail?.toLowerCase() === normalizedEmail ||
      member.user?.email.toLowerCase() === normalizedEmail,
  );
  if (alreadyMember) {
    return {
      ok: false,
      error: "Cette adresse est déjà invitée ou membre de l'école.",
      status: 409,
    };
  }

  const occupied = countOccupiedSeats(school.members);
  if (occupied >= school.seatCount) {
    return {
      ok: false,
      error: `Tous les sièges (${occupied}/${school.seatCount}) sont occupés. Ajoute un siège pour inviter une collègue de plus.`,
      status: 409,
    };
  }

  const token = generateToken();
  try {
    await prisma.schoolMember.create({
      data: {
        schoolId: school.id,
        invitedEmail: normalizedEmail,
        inviteToken: token,
        role: "member",
        status: "pending",
        invitedByUserId: input.ownerUserId,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return {
        ok: false,
        error: "Cette adresse est déjà invitée ou membre de l'école.",
        status: 409,
      };
    }
    throw error;
  }

  const inviteUrl = `${input.siteUrl}/teacher/ecole/rejoindre?token=${token}`;
  const ownerDisplay =
    [owner.firstName, owner.lastName].filter(Boolean).join(" ") || owner.email;

  const mailResult = await deliverMail({
    to: normalizedEmail,
    subject: `Invitation à rejoindre l'école ${school.schoolName} sur UsakoSchool`,
    text: [
      `Bonjour,`,
      ``,
      `${ownerDisplay} t'invite à rejoindre l'abonnement École "${school.schoolName}" sur UsakoSchool.`,
      `Ton accès Premium enseignant sera activé dès que tu auras accepté l'invitation.`,
      ``,
      `Ouvre ce lien pour rejoindre l'école :`,
      inviteUrl,
      ``,
      `Si tu n'as pas encore de compte enseignant sur UsakoSchool, tu pourras le créer depuis ce lien avec ton adresse ${normalizedEmail}.`,
    ].join("\n"),
  }).catch(() => ({ ok: false as const, error: "Envoi impossible." }));

  return {
    ok: true,
    inviteUrl,
    mailSent: mailResult.ok,
    invitedEmail: normalizedEmail,
  };
}

export async function removeSchoolMember(input: {
  ownerUserId: bigint;
  memberId: bigint;
}): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const school = await findOwnedSchoolSubscription(input.ownerUserId);
  if (!school) {
    return { ok: false, error: "Abonnement École introuvable.", status: 404 };
  }
  const member = school.members.find((item) => item.id === input.memberId);
  if (!member) {
    return { ok: false, error: "Membre ou invitation introuvable.", status: 404 };
  }
  if (member.role === "owner") {
    return {
      ok: false,
      error: "La responsable de l'abonnement ne peut pas être retirée de l'école.",
      status: 400,
    };
  }

  await prisma.schoolMember.delete({ where: { id: member.id } });
  return { ok: true };
}

export async function rotateSchoolInviteCode(input: {
  ownerUserId: bigint;
  disable?: boolean;
}): Promise<{ ok: true; inviteCode: string | null } | { ok: false; error: string; status: number }> {
  const school = await findOwnedSchoolSubscription(input.ownerUserId);
  if (!school || !isSchoolSubscriptionActive(school)) {
    return {
      ok: false,
      error: "L'abonnement École doit être actif pour gérer le lien d'invitation.",
      status: 409,
    };
  }
  const nextCode = input.disable ? null : generateInviteCode();
  await prisma.schoolSubscription.update({
    where: { id: school.id },
    data: { inviteCode: nextCode },
  });
  return { ok: true, inviteCode: nextCode };
}

export async function leaveSchoolMembership(input: {
  userId: bigint;
  schoolId: bigint;
}): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const membership = await prisma.schoolMember.findUnique({
    where: { schoolId_userId: { schoolId: input.schoolId, userId: input.userId } },
  });
  if (!membership) {
    return { ok: false, error: "Tu ne fais pas partie de cette école.", status: 404 };
  }
  if (membership.role === "owner") {
    return {
      ok: false,
      error: "En tant que référente, résilie l'abonnement depuis le portail Stripe si tu veux l'arrêter.",
      status: 400,
    };
  }
  await prisma.schoolMember.delete({ where: { id: membership.id } });
  return { ok: true };
}

export async function getSchoolInvitationPreview(input: {
  token?: string | null;
  code?: string | null;
}) {
  const token = input.token?.trim() || null;
  const code = input.code?.trim() || null;

  if (token) {
    const invite = await prisma.schoolMember.findUnique({
      where: { inviteToken: token },
      include: {
        school: {
          include: {
            members: { select: { status: true } },
            owner: { select: { firstName: true, lastName: true, email: true } },
          },
        },
      },
    });
    if (!invite) return null;
    const occupied = countOccupiedSeats(invite.school.members);
    return {
      kind: "token" as const,
      schoolId: invite.school.id.toString(),
      schoolName: invite.school.schoolName,
      ownerName:
        [invite.school.owner.firstName, invite.school.owner.lastName].filter(Boolean).join(" ") ||
        invite.school.owner.email,
      invitedEmail: invite.invitedEmail,
      schoolActive: isSchoolSubscriptionActive(invite.school),
      seatCount: invite.school.seatCount,
      occupiedSeats: occupied,
      hasAvailableSeat: invite.status === "pending" || occupied < invite.school.seatCount,
    };
  }

  if (code) {
    const school = await prisma.schoolSubscription.findUnique({
      where: { inviteCode: code },
      include: {
        members: { select: { status: true } },
        owner: { select: { firstName: true, lastName: true, email: true } },
      },
    });
    if (!school) return null;
    const occupied = countOccupiedSeats(school.members);
    return {
      kind: "code" as const,
      schoolId: school.id.toString(),
      schoolName: school.schoolName,
      ownerName:
        [school.owner.firstName, school.owner.lastName].filter(Boolean).join(" ") ||
        school.owner.email,
      invitedEmail: null,
      schoolActive: isSchoolSubscriptionActive(school),
      seatCount: school.seatCount,
      occupiedSeats: occupied,
      hasAvailableSeat: occupied < school.seatCount,
    };
  }

  return null;
}

export async function acceptSchoolInvitation(input: {
  userId: bigint;
  userEmail: string;
  userRole: string;
  token?: string | null;
  code?: string | null;
}): Promise<
  | { ok: true; schoolName: string; alreadyMember: boolean }
  | { ok: false; error: string; status: number }
> {
  if (!canUseSchoolSubscription(input.userRole)) {
    return {
      ok: false,
      error:
        "Cette invitation est réservée aux comptes enseignants (elle n'est pas accessible aux comptes parents).",
      status: 403,
    };
  }

  const token = input.token?.trim() || null;
  const code = input.code?.trim() || null;
  const normalizedUserEmail = input.userEmail.trim().toLowerCase();

  if (!token && !code) {
    return { ok: false, error: "Lien d'invitation incomplet.", status: 400 };
  }

  return prisma.$transaction(async (tx) => {
    if (token) {
      const invite = await tx.schoolMember.findUnique({
        where: { inviteToken: token },
        include: { school: true },
      });
      if (!invite || invite.status !== "pending") {
        return {
          ok: false,
          error: "Cette invitation n'est plus valable ou a déjà été utilisée.",
          status: 404,
        };
      }
      if (!isSchoolSubscriptionActive(invite.school)) {
        return {
          ok: false,
          error: "L'abonnement de cette école n'est plus actif.",
          status: 409,
        };
      }
      if (invite.invitedEmail && invite.invitedEmail.toLowerCase() !== normalizedUserEmail) {
        return {
          ok: false,
          error: `Cette invitation a été envoyée à ${invite.invitedEmail}. Connecte-toi avec cette adresse pour l'accepter.`,
          status: 403,
        };
      }

      const already = await tx.schoolMember.findUnique({
        where: {
          schoolId_userId: { schoolId: invite.schoolId, userId: input.userId },
        },
      });
      if (already) {
        await tx.schoolMember.delete({ where: { id: invite.id } });
        return { ok: true, schoolName: invite.school.schoolName, alreadyMember: true };
      }

      await tx.schoolMember.update({
        where: { id: invite.id },
        data: {
          userId: input.userId,
          status: "active",
          joinedAt: new Date(),
          inviteToken: null,
        },
      });
      return { ok: true, schoolName: invite.school.schoolName, alreadyMember: false };
    }

    const school = await tx.schoolSubscription.findUnique({
      where: { inviteCode: code! },
      include: { members: { select: { id: true, userId: true, invitedEmail: true, status: true } } },
    });
    if (!school) {
      return { ok: false, error: "Ce lien d'invitation est invalide ou expiré.", status: 404 };
    }
    if (!isSchoolSubscriptionActive(school)) {
      return {
        ok: false,
        error: "L'abonnement de cette école n'est plus actif.",
        status: 409,
      };
    }

    const existingMember = school.members.find((member) => member.userId === input.userId);
    if (existingMember && existingMember.status === "active") {
      return { ok: true, schoolName: school.schoolName, alreadyMember: true };
    }

    const pendingEmailRow = school.members.find(
      (member) =>
        member.status === "pending" &&
        member.invitedEmail?.toLowerCase() === normalizedUserEmail,
    );
    if (pendingEmailRow) {
      await tx.schoolMember.update({
        where: { id: pendingEmailRow.id },
        data: {
          userId: input.userId,
          status: "active",
          joinedAt: new Date(),
          inviteToken: null,
        },
      });
      return { ok: true, schoolName: school.schoolName, alreadyMember: false };
    }

    const occupied = countOccupiedSeats(school.members);
    if (occupied >= school.seatCount) {
      return {
        ok: false,
        error: `Tous les sièges de ${school.schoolName} (${occupied}/${school.seatCount}) sont déjà occupés. Demande à la référente d'ajouter un siège.`,
        status: 409,
      };
    }

    await tx.schoolMember.create({
      data: {
        schoolId: school.id,
        userId: input.userId,
        invitedEmail: normalizedUserEmail,
        role: "member",
        status: "active",
        joinedAt: new Date(),
      },
    });
    return { ok: true, schoolName: school.schoolName, alreadyMember: false };
  });
}
