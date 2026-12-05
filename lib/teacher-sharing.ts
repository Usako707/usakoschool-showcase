import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/db";
import { checkRateLimit, recordRateLimit } from "@/lib/rate-limit";
import { canManageOwnedResource } from "@/lib/teacher-access";
import { accountIsVerified, EXPOSURE_MESSAGE, TARGET_UNVERIFIED_MESSAGE } from "@/lib/teacher-verification";
import { parseIdToBigInt } from "@/lib/student-profiles";

export type ResourceSort = "recent" | "name" | "fileType";

type Person = {
  id: bigint | string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  role?: "teacher" | "parent" | "admin";
};

const userSelect = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
} as const;

export function resourceVisibleToUser(userId: bigint): Prisma.ResourceWhereInput {
  return {
    OR: [
      {
        isPublished: true,
        author: { OR: [{ verifiedAt: { not: null } }, { role: "admin" }] },
      },
      { createdBy: userId },
      { shares: { some: { sharedWithUserId: userId, status: "accepted" } } },
    ],
  };
}

export function resourceOrderBy(sort: ResourceSort): Prisma.ResourceOrderByWithRelationInput[] {
  if (sort === "name") {
    return [{ title: "asc" }, { id: "asc" }];
  }

  if (sort === "fileType") {
    return [{ fileType: "asc" }, { title: "asc" }, { id: "asc" }];
  }

  return [{ publishedAt: "desc" }, { createdAt: "desc" }];
}

export function formatPersonName(user: {
  email: string;
  firstName: string | null;
  lastName: string | null;
}) {
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  return name || user.email;
}

export function toPublicUser(user: Person) {
  return {
    id: user.id.toString(),
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
  };
}

function failure(error: string, status: number) {
  return { error, status } as const;
}

function parseIdList(values: string[], label: string) {
  const ids: bigint[] = [];
  const seen = new Set<string>();

  for (const value of values) {
    const id = parseIdToBigInt(value);

    if (!id || id <= 0n) {
      return failure(`${label} invalide.`, 400);
    }

    const key = id.toString();

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    ids.push(id);
  }

  return { ids };
}

async function loadActor(userId: bigint) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: userSelect,
  });
}

function toDirectoryUser(user: Person & { role: "teacher" | "parent" | "admin"; verifiedAt: Date | null }) {
  return {
    ...toPublicUser(user),
    verified: accountIsVerified(user),
  };
}

export async function listContacts(userId: bigint) {
  const directorySelect = { ...userSelect, role: true, verifiedAt: true } as const;
  const [contacts, outgoingRequests] = await Promise.all([
    prisma.contact.findMany({
      where: { userId },
      orderBy: [{ contactUser: { lastName: "asc" } }, { contactUser: { email: "asc" } }],
      select: {
        createdAt: true,
        contactUser: { select: directorySelect },
      },
    }),
    prisma.contactRequest.findMany({
      where: { fromUserId: userId, status: "pending" },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        status: true,
        createdAt: true,
        toUser: { select: directorySelect },
      },
    }),
  ]);

  return {
    contacts: contacts.map((contact) => ({
      createdAt: contact.createdAt,
      user: toDirectoryUser(contact.contactUser),
    })),
    outgoingRequests: outgoingRequests.map((request) => ({
      id: request.id.toString(),
      status: request.status,
      createdAt: request.createdAt,
      user: toDirectoryUser(request.toUser),
    })),
  };
}

export async function createContactRequest(fromUserId: bigint, email: string) {
  const normalizedEmail = email.toLowerCase().trim();
  const target = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { ...userSelect, role: true, verifiedAt: true },
  });

  if (!target) {
    return failure("Aucun compte avec cet email.", 404);
  }

  if (target.id === fromUserId) {
    return failure("Tu ne peux pas t'ajouter toi-même.", 400);
  }

  if (target.role === "parent") {
    return failure("Ce compte ne peut pas recevoir de demandes de contact.", 400);
  }

  if (!accountIsVerified(target)) {
    return failure(TARGET_UNVERIFIED_MESSAGE, 403);
  }

  const [alreadyContact, existing, reverse, actor] = await Promise.all([
    prisma.contact.findUnique({
      where: { userId_contactUserId: { userId: fromUserId, contactUserId: target.id } },
      select: { id: true },
    }),
    prisma.contactRequest.findUnique({
      where: { fromUserId_toUserId: { fromUserId, toUserId: target.id } },
    }),
    prisma.contactRequest.findUnique({
      where: { fromUserId_toUserId: { fromUserId: target.id, toUserId: fromUserId } },
      select: { status: true },
    }),
    prisma.user.findUnique({
      where: { id: fromUserId },
      select: { ...userSelect, role: true, verifiedAt: true },
    }),
  ]);

  if (!actor) {
    return failure("Session invalide.", 401);
  }

  if (!accountIsVerified(actor)) {
    return failure(EXPOSURE_MESSAGE, 403);
  }

  if (alreadyContact || existing?.status === "accepted") {
    return failure("Ce contact est déjà dans ta liste.", 409);
  }

  if (reverse?.status === "pending") {
    return failure("Cette personne t'a déjà envoyé une demande. Réponds depuis Notifications.", 409);
  }

  if (existing?.status === "pending") {
    return failure("Demande déjà envoyée.", 409);
  }

  const quota = await checkRateLimit({ action: "contact_request", userId: fromUserId });
  if (!quota.ok) {
    return failure(quota.error, quota.status);
  }

  const actorName = formatPersonName(actor);

  const request = await prisma.$transaction(async (tx) => {
    const saved = existing
      ? await tx.contactRequest.update({
          where: { id: existing.id },
          data: { status: "pending" },
        })
      : await tx.contactRequest.create({
          data: {
            fromUserId,
            toUserId: target.id,
            status: "pending",
          },
        });

    await tx.notification.create({
      data: {
        userId: target.id,
        type: "contact_request",
        title: "Demande de contact",
        body: `${actorName} souhaite vous ajouter à ses contacts.`,
        actorUserId: fromUserId,
        contactRequestId: saved.id,
      },
    });

    await recordRateLimit(tx, { action: "contact_request", userId: fromUserId });

    return saved;
  });

  return {
    request: {
      id: request.id.toString(),
      status: request.status,
      createdAt: request.createdAt,
      user: toPublicUser(target),
    },
  };
}

export async function cancelContactRequest(fromUserId: bigint, requestId: bigint) {
  const request = await prisma.contactRequest.findUnique({
    where: { id: requestId },
  });

  if (!request || request.fromUserId !== fromUserId) {
    return failure("Demande introuvable.", 404);
  }

  if (request.status !== "pending") {
    return failure("Cette demande n'est plus en attente.", 409);
  }

  await prisma.$transaction([
    prisma.notification.deleteMany({
      where: { contactRequestId: request.id, type: "contact_request" },
    }),
    prisma.contactRequest.delete({ where: { id: request.id } }),
  ]);

  return { deleted: true as const };
}

export async function removeContact(userId: bigint, contactUserId: bigint) {
  const existing = await prisma.contact.findUnique({
    where: { userId_contactUserId: { userId, contactUserId } },
    select: { id: true },
  });

  if (!existing) {
    return failure("Contact introuvable.", 404);
  }

  await prisma.$transaction([
    prisma.contact.deleteMany({
      where: {
        OR: [
          { userId, contactUserId },
          { userId: contactUserId, contactUserId: userId },
        ],
      },
    }),
    prisma.contactGroupMember.deleteMany({
      where: {
        OR: [
          { userId: contactUserId, group: { ownerUserId: userId } },
          { userId, group: { ownerUserId: contactUserId } },
        ],
      },
    }),
  ]);

  return { deleted: true as const };
}

export async function listContactGroups(ownerUserId: bigint) {
  const groups = await prisma.contactGroup.findMany({
    where: { ownerUserId },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      createdAt: true,
      updatedAt: true,
      members: {
        orderBy: [{ user: { email: "asc" } }],
        select: {
          createdAt: true,
          user: { select: userSelect },
        },
      },
    },
  });

  return {
    groups: groups.map((group) => ({
      id: group.id.toString(),
      name: group.name,
      createdAt: group.createdAt,
      updatedAt: group.updatedAt,
      members: group.members.map((member) => ({
        createdAt: member.createdAt,
        user: toPublicUser(member.user),
      })),
    })),
  };
}

export async function createContactGroup(ownerUserId: bigint, name: string) {
  try {
    const created = await prisma.contactGroup.create({
      data: { ownerUserId, name },
      select: { id: true, name: true, createdAt: true, updatedAt: true },
    });

    return {
      group: {
        id: created.id.toString(),
        name: created.name,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
        members: [],
      },
    };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return failure("Tu as déjà un groupe avec ce nom.", 409);
    }

    throw error;
  }
}

export async function updateContactGroup(ownerUserId: bigint, groupId: bigint, name: string) {
  const existing = await prisma.contactGroup.findFirst({
    where: { id: groupId, ownerUserId },
    select: { id: true },
  });

  if (!existing) {
    return failure("Groupe introuvable.", 404);
  }

  try {
    const updated = await prisma.contactGroup.update({
      where: { id: groupId },
      data: { name },
      select: { id: true, name: true, updatedAt: true },
    });

    return {
      group: {
        id: updated.id.toString(),
        name: updated.name,
        updatedAt: updated.updatedAt,
      },
    };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return failure("Tu as déjà un groupe avec ce nom.", 409);
    }

    throw error;
  }
}

export async function deleteContactGroup(ownerUserId: bigint, groupId: bigint) {
  const existing = await prisma.contactGroup.findFirst({
    where: { id: groupId, ownerUserId },
    select: { id: true, name: true },
  });

  if (!existing) {
    return failure("Groupe introuvable.", 404);
  }

  await prisma.contactGroup.delete({ where: { id: existing.id } });

  return { deleted: true as const, name: existing.name };
}

export async function addContactGroupMember(ownerUserId: bigint, groupId: bigint, memberUserId: bigint) {
  if (memberUserId === ownerUserId) {
    return failure("Le propriétaire du groupe n'a pas besoin d'en être membre.", 400);
  }

  const [group, contact, owner] = await Promise.all([
    prisma.contactGroup.findFirst({
      where: { id: groupId, ownerUserId },
      select: { id: true, name: true },
    }),
    prisma.contact.findUnique({
      where: { userId_contactUserId: { userId: ownerUserId, contactUserId: memberUserId } },
      select: { contactUser: { select: { ...userSelect, role: true, verifiedAt: true } } },
    }),
    loadActor(ownerUserId),
  ]);

  if (!group) {
    return failure("Groupe introuvable.", 404);
  }

  if (!contact || contact.contactUser.role === "parent") {
    return failure("Ce contact accepté est introuvable.", 400);
  }

  if (!accountIsVerified(contact.contactUser)) {
    return failure(TARGET_UNVERIFIED_MESSAGE, 403);
  }

  if (!owner) {
    return failure("Session invalide.", 401);
  }

  const alreadyMember = await prisma.contactGroupMember.findUnique({
    where: { groupId_userId: { groupId, userId: memberUserId } },
    select: { id: true },
  });

  if (alreadyMember) {
    return failure("Ce contact est déjà dans le groupe.", 409);
  }

  const ownerName = formatPersonName(owner);

  const previousGroupShares = await prisma.resourceShare.findMany({
    where: { sharedWithGroupId: groupId, sharedByUserId: ownerUserId },
    select: {
      resourceId: true,
      resource: { select: { title: true } },
    },
    distinct: ["resourceId"],
  });
  const existingForMember = previousGroupShares.length
    ? await prisma.resourceShare.findMany({
        where: {
          sharedWithUserId: memberUserId,
          resourceId: { in: previousGroupShares.map((share) => share.resourceId) },
        },
        select: { id: true, resourceId: true, status: true, sharedByUserId: true },
      })
    : [];
  const existingByResource = new Map(
    existingForMember.map((share) => [share.resourceId.toString(), share]),
  );

  const trust = await prisma.senderTrust.findUnique({
    where: {
      recipientUserId_senderUserId: { recipientUserId: memberUserId, senderUserId: ownerUserId },
    },
    select: { status: true },
  });
  const blocked = trust?.status === "blocked";
  const trusted = trust?.status === "trusted";
  const creates = blocked
    ? []
    : previousGroupShares.filter((share) => !existingByResource.has(share.resourceId.toString()));
  const reopens = blocked
    ? []
    : previousGroupShares.flatMap((share) => {
        const existing = existingByResource.get(share.resourceId.toString());
        if (!existing || existing.status !== "declined" || existing.sharedByUserId !== ownerUserId) {
          return [];
        }

        return [{ ...share, shareId: existing.id }];
      });
  const deliveryCount = creates.length + reopens.length;

  if (deliveryCount > 0) {
    const ownerAccount = await prisma.user.findUnique({
      where: { id: ownerUserId },
      select: { role: true, verifiedAt: true },
    });

    if (!ownerAccount || !accountIsVerified(ownerAccount)) {
      return failure(EXPOSURE_MESSAGE, 403);
    }

    const quota = await checkRateLimit({
      action: "share_send",
      userId: ownerUserId,
      amount: deliveryCount,
    });
    if (!quota.ok) {
      return failure(quota.error, quota.status);
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.contactGroupMember.create({
      data: { groupId, userId: memberUserId },
    });

    if (deliveryCount === 0) {
      return;
    }

    const respondedAt = trusted ? new Date() : null;
    const status = trusted ? ("accepted" as const) : ("pending" as const);

    if (creates.length > 0) {
      await tx.resourceShare.createMany({
        data: creates.map((share) => ({
          resourceId: share.resourceId,
          sharedByUserId: ownerUserId,
          sharedWithUserId: memberUserId,
          sharedWithGroupId: groupId,
          status,
          respondedAt,
        })),
      });
    }

    for (const share of reopens) {
      await tx.resourceShare.update({
        where: { id: share.shareId },
        data: {
          sharedByUserId: ownerUserId,
          sharedWithGroupId: groupId,
          status,
          respondedAt,
        },
      });
    }

    const delivered = [...creates, ...reopens];
    await tx.notification.createMany({
      data: delivered.map((share) => {
        const notice = shareNotice({
          trusted,
          actorName: ownerName,
          resourceTitle: share.resource.title,
          groupName: group.name,
        });

        return {
          userId: memberUserId,
          type: notice.type,
          title: notice.title,
          body: notice.body,
          actorUserId: ownerUserId,
          resourceId: share.resourceId,
        };
      }),
    });

    await recordRateLimit(tx, {
      action: "share_send",
      userId: ownerUserId,
      amount: deliveryCount,
    });
  });

  return { member: { user: toPublicUser(contact.contactUser) } };
}

export async function removeContactGroupMember(ownerUserId: bigint, groupId: bigint, memberUserId: bigint) {
  const group = await prisma.contactGroup.findFirst({
    where: { id: groupId, ownerUserId },
    select: { id: true },
  });

  if (!group) {
    return failure("Groupe introuvable.", 404);
  }

  const deleted = await prisma.contactGroupMember.deleteMany({
    where: { groupId, userId: memberUserId },
  });

  if (deleted.count === 0) {
    return failure("Membre introuvable dans ce groupe.", 404);
  }

  await prisma.resourceShare.deleteMany({
    where: {
      sharedWithGroupId: groupId,
      sharedWithUserId: memberUserId,
      status: "pending",
    },
  });

  return { deleted: true as const };
}

function toPublicNotification(notification: {
  id: bigint;
  type:
    | "contact_request"
    | "contact_accepted"
    | "contact_declined"
    | "resource_shared"
    | "resource_share_request"
    | "resource_share_accepted"
    | "account_verified";
  title: string;
  body: string | null;
  readAt: Date | null;
  createdAt: Date;
  actor: Person | null;
  contactRequest: { id: bigint; status: "pending" | "accepted" | "declined" } | null;
  resource: { id: bigint; title: string } | null;
}) {
  return {
    id: notification.id.toString(),
    type: notification.type,
    title: notification.title,
    body: notification.body,
    readAt: notification.readAt,
    createdAt: notification.createdAt,
    actor: notification.actor ? toPublicUser(notification.actor) : null,
    contactRequest: notification.contactRequest
      ? {
          id: notification.contactRequest.id.toString(),
          status: notification.contactRequest.status,
        }
      : null,
    resource: notification.resource
      ? {
          id: notification.resource.id.toString(),
          title: notification.resource.title,
        }
      : null,
  };
}

const notificationSelect = {
  id: true,
  type: true,
  title: true,
  body: true,
  readAt: true,
  createdAt: true,
  actor: { select: userSelect },
  contactRequest: { select: { id: true, status: true } },
  resource: { select: { id: true, title: true } },
} as const;

export async function listNotifications(
  userId: bigint,
  options: { limit: number; unreadOnly: boolean },
) {
  const where: Prisma.NotificationWhereInput = {
    userId,
    ...(options.unreadOnly ? { readAt: null } : {}),
  };

  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: options.limit,
      select: notificationSelect,
    }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);

  return {
    unreadCount,
    notifications: notifications.map(toPublicNotification),
  };
}

export async function countUnreadNotifications(userId: bigint) {
  const unreadCount = await prisma.notification.count({
    where: { userId, readAt: null },
  });

  return { unreadCount };
}

export async function markNotificationRead(userId: bigint, notificationId: bigint) {
  const existing = await prisma.notification.findFirst({
    where: { id: notificationId, userId },
    select: { id: true, readAt: true },
  });

  if (!existing) {
    return failure("Notification introuvable.", 404);
  }

  if (!existing.readAt) {
    await prisma.notification.update({
      where: { id: existing.id },
      data: { readAt: new Date() },
    });
  }

  return { read: true as const };
}

export async function markAllNotificationsRead(userId: bigint) {
  const result = await prisma.notification.updateMany({
    where: { userId, readAt: null },
    data: { readAt: new Date() },
  });

  return { updated: result.count };
}

export async function respondToContactRequest(params: {
  notificationId: bigint;
  actorUserId: bigint;
  accept: boolean;
}) {
  const notification = await prisma.notification.findFirst({
    where: { id: params.notificationId, userId: params.actorUserId },
    select: {
      id: true,
      type: true,
      readAt: true,
      contactRequest: true,
    },
  });

  if (!notification || notification.type !== "contact_request" || !notification.contactRequest) {
    return failure("Notification introuvable.", 404);
  }

  const request = notification.contactRequest;

  if (request.toUserId !== params.actorUserId) {
    return failure("Action non autorisée.", 403);
  }

  if (request.status !== "pending") {
    return failure("Cette demande n'est plus en attente.", 409);
  }

  const actor = await loadActor(params.actorUserId);

  if (!actor) {
    return failure("Session invalide.", 401);
  }

  const actorName = formatPersonName(actor);
  const fromUserId = request.fromUserId;

  await prisma.$transaction(async (tx) => {
    await tx.contactRequest.update({
      where: { id: request.id },
      data: { status: params.accept ? "accepted" : "declined" },
    });

    if (params.accept) {
      await tx.contact.createMany({
        data: [
          { userId: fromUserId, contactUserId: params.actorUserId },
          { userId: params.actorUserId, contactUserId: fromUserId },
        ],
        skipDuplicates: true,
      });

      await tx.contactRequest.updateMany({
        where: {
          fromUserId: params.actorUserId,
          toUserId: fromUserId,
          status: "pending",
        },
        data: { status: "accepted" },
      });
    }

    await tx.notification.updateMany({
      where: {
        contactRequestId: request.id,
        userId: params.actorUserId,
        readAt: null,
      },
      data: { readAt: new Date() },
    });

    await tx.notification.create({
      data: {
        userId: fromUserId,
        type: params.accept ? "contact_accepted" : "contact_declined",
        title: params.accept ? "Contact accepté" : "Contact refusé",
        body: params.accept
          ? `${actorName} a accepté votre demande de contact.`
          : `${actorName} a refusé votre demande de contact.`,
        actorUserId: params.actorUserId,
        contactRequestId: request.id,
      },
    });
  });

  return { status: params.accept ? ("accepted" as const) : ("declined" as const) };
}

type ShareStatus = "pending" | "accepted" | "declined";

type ShareRow = {
  id: bigint;
  createdAt: Date;
  status: ShareStatus;
  respondedAt: Date | null;
  sharedWithUser: Person;
  sharedWithGroup: { id: bigint; name: string } | null;
};

function toPublicShare(share: ShareRow) {
  return {
    id: share.id.toString(),
    createdAt: share.createdAt,
    status: share.status,
    respondedAt: share.respondedAt,
    user: toPublicUser(share.sharedWithUser),
    group: share.sharedWithGroup
      ? { id: share.sharedWithGroup.id.toString(), name: share.sharedWithGroup.name }
      : null,
  };
}

const shareSelect = {
  id: true,
  createdAt: true,
  status: true,
  respondedAt: true,
  sharedWithUser: { select: userSelect },
  sharedWithGroup: { select: { id: true, name: true } },
} as const;

function sameId(left: bigint | null, right: bigint | null) {
  if (left === null || right === null) {
    return left === right;
  }

  return left === right;
}

function withLiveShareNotice(body: string) {
  const notice = " Elle suit les mises à jour, sauf si tu gardes une copie.";
  const room = Math.max(500 - notice.length, 0);
  return `${body.slice(0, room).trimEnd()}${notice}`;
}

function shareNotice(params: {
  trusted: boolean;
  actorName: string;
  resourceTitle: string;
  groupName: string | null;
}) {
  if (params.trusted) {
    const body = params.groupName
      ? `${params.actorName} a partagé « ${params.resourceTitle} » avec le groupe ${params.groupName}. Elle est dans ta bibliothèque.`
      : `${params.actorName} a partagé « ${params.resourceTitle} » avec toi. Elle est dans ta bibliothèque.`;

    return {
      type: "resource_shared" as const,
      title: "Ressource partagée",
      body: withLiveShareNotice(body),
    };
  }

  const body = params.groupName
    ? `${params.actorName} t'envoie « ${params.resourceTitle} » via le groupe ${params.groupName}. Accepte pour l'ajouter à ta bibliothèque.`
    : `${params.actorName} t'envoie « ${params.resourceTitle} ». Accepte pour l'ajouter à ta bibliothèque.`;

  return {
    type: "resource_share_request" as const,
    title: "Partage en attente",
    body: withLiveShareNotice(body),
  };
}

async function loadManagedResource(
  resourceId: bigint,
  actorUserId: bigint,
  role: "teacher" | "parent" | "admin",
) {
  const resource = await prisma.resource.findUnique({
    where: { id: resourceId },
    select: { id: true, title: true, createdBy: true },
  });

  if (!resource) {
    return failure("Ressource introuvable.", 404);
  }

  if (!canManageOwnedResource(role, resource.createdBy, actorUserId)) {
    return failure("Action non autorisée sur cette ressource.", 403);
  }

  return { resource };
}

export async function listResourceShares(
  resourceId: bigint,
  actorUserId: bigint,
  role: "teacher" | "parent" | "admin",
) {
  const managed = await loadManagedResource(resourceId, actorUserId, role);

  if ("error" in managed) {
    return managed;
  }

  const shares = await prisma.resourceShare.findMany({
    where: { resourceId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: shareSelect,
  });

  return { shares: shares.map(toPublicShare) };
}

async function resolveShareEmails(actorUserId: bigint, emails: string[]) {
  const normalized = [...new Set(emails.map((email) => email.toLowerCase().trim()).filter(Boolean))];
  const users = [];

  for (const email of normalized) {
    const target = await prisma.user.findUnique({
      where: { email },
      select: { ...userSelect, role: true, verifiedAt: true },
    });

    if (!target) {
      return failure(`Aucun compte pour ${email}.`, 404);
    }

    if (target.id === actorUserId) {
      return failure("Tu ne peux pas partager une ressource avec toi-même.", 400);
    }

    if (target.role === "parent") {
      return failure(`Ce compte ne peut pas recevoir de partage (${email}).`, 400);
    }

    if (!accountIsVerified(target)) {
      return failure(`${TARGET_UNVERIFIED_MESSAGE} (${email})`, 403);
    }

    users.push(target);
  }

  return { users };
}

export async function replaceResourceShares(params: {
  resourceId: bigint;
  actorUserId: bigint;
  role: "teacher" | "parent" | "admin";
  userIds: string[];
  groupIds: string[];
  emails?: string[];
}) {
  const parsedUsers = parseIdList(params.userIds, "Destinataire");
  if ("error" in parsedUsers) {
    return parsedUsers;
  }

  const parsedGroups = parseIdList(params.groupIds, "Groupe");
  if ("error" in parsedGroups) {
    return parsedGroups;
  }

  const desiredUserIds = parsedUsers.ids;
  const desiredGroupIds = parsedGroups.ids;

  if (desiredUserIds.some((id) => id === params.actorUserId)) {
    return failure("Tu ne peux pas partager une ressource avec toi-même.", 400);
  }

  const managed = await loadManagedResource(params.resourceId, params.actorUserId, params.role);

  if ("error" in managed) {
    return managed;
  }

  const actor = await loadActor(params.actorUserId);

  if (!actor) {
    return failure("Session invalide.", 401);
  }

  const resolvedEmails = await resolveShareEmails(params.actorUserId, params.emails ?? []);
  if ("error" in resolvedEmails) {
    return resolvedEmails;
  }

  if (desiredUserIds.length > 0) {
    const recipients = await prisma.user.findMany({
      where: { id: { in: desiredUserIds } },
      select: { id: true, role: true, verifiedAt: true },
    });

    if (recipients.length !== desiredUserIds.length) {
      return failure("Destinataire introuvable.", 404);
    }

    if (recipients.some((recipient) => recipient.role === "parent")) {
      return failure("Ce compte ne peut pas recevoir de partage.", 400);
    }

    if (recipients.some((recipient) => !accountIsVerified(recipient))) {
      return failure(TARGET_UNVERIFIED_MESSAGE, 403);
    }
  }

  const groups = desiredGroupIds.length
    ? await prisma.contactGroup.findMany({
        where: { ownerUserId: params.actorUserId, id: { in: desiredGroupIds } },
        select: {
          id: true,
          name: true,
          members: { select: { userId: true } },
        },
        orderBy: { id: "asc" },
      })
    : [];

  if (groups.length !== desiredGroupIds.length) {
    return failure("Un des groupes est introuvable.", 400);
  }

  const directIds = new Set<string>([
    ...desiredUserIds.map((id) => id.toString()),
    ...resolvedEmails.users.map((user) => user.id.toString()),
  ]);
  const actorKey = params.actorUserId.toString();
  const groupForUser = new Map<string, { id: bigint; name: string }>();

  for (const group of groups) {
    for (const member of group.members) {
      const key = member.userId.toString();

      if (key === actorKey || directIds.has(key) || groupForUser.has(key)) {
        continue;
      }

      groupForUser.set(key, { id: group.id, name: group.name });
    }
  }

  const candidateIds = [...new Set([...directIds, ...groupForUser.keys()])].map((id) => BigInt(id));
  const [existing, trusts, profiles, actorAccount] = await Promise.all([
    prisma.resourceShare.findMany({
      where: { resourceId: params.resourceId },
      select: { id: true, sharedWithUserId: true, sharedWithGroupId: true, status: true },
    }),
    candidateIds.length
      ? prisma.senderTrust.findMany({
          where: { senderUserId: params.actorUserId, recipientUserId: { in: candidateIds } },
          select: { recipientUserId: true, status: true },
        })
      : Promise.resolve([]),
    candidateIds.length
      ? prisma.user.findMany({
          where: { id: { in: candidateIds } },
          select: { id: true, role: true, verifiedAt: true },
        })
      : Promise.resolve([]),
    prisma.user.findUnique({
      where: { id: params.actorUserId },
      select: { role: true, verifiedAt: true },
    }),
  ]);
  const verifiedTargets = new Set(profiles.filter((profile) => accountIsVerified(profile)).map((profile) => profile.id.toString()));
  const existingByUser = new Map(existing.map((share) => [share.sharedWithUserId.toString(), share]));
  const trustByRecipient = new Map(trusts.map((trust) => [trust.recipientUserId.toString(), trust.status]));

  if ([...directIds].some((id) => trustByRecipient.get(id) === "blocked")) {
    return failure("Une personne de ta sélection a bloqué tes partages. Retire-la pour enregistrer.", 400);
  }

  if ([...directIds].some((id) => !verifiedTargets.has(id))) {
    return failure(TARGET_UNVERIFIED_MESSAGE, 403);
  }

  const desiredKeys = new Set<string>(directIds);

  for (const [key, group] of groupForUser) {
    const blocked = trustByRecipient.get(key) === "blocked";
    const unverified = !verifiedTargets.has(key);

    if (!blocked && !unverified) {
      desiredKeys.add(key);
      continue;
    }

    if (existingByUser.get(key)?.status === "accepted") {
      desiredKeys.add(key);
      groupForUser.set(key, group);
    }
  }

  type Delivery =
    | { kind: "create" | "reopen"; userId: bigint; groupId: bigint | null; groupName: string | null; trusted: boolean }
    | { kind: "touch"; shareId: bigint; groupId: bigint | null };

  const deliveries: Delivery[] = [];

  for (const key of desiredKeys) {
    const current = existingByUser.get(key);
    const viaGroup = directIds.has(key) ? null : groupForUser.get(key) ?? null;
    const groupId = viaGroup?.id ?? null;
    const groupName = viaGroup?.name ?? null;
    const trusted = trustByRecipient.get(key) === "trusted";

    if (!current) {
      if (trustByRecipient.get(key) === "blocked") {
        continue;
      }

      deliveries.push({ kind: "create", userId: BigInt(key), groupId, groupName, trusted });
      continue;
    }

    if (current.status === "declined" && !directIds.has(key)) {
      continue;
    }

    if (current.status === "accepted" || current.status === "pending") {
      if (!sameId(current.sharedWithGroupId, groupId)) {
        deliveries.push({ kind: "touch", shareId: current.id, groupId });
      }
      continue;
    }

    deliveries.push({ kind: "reopen", userId: BigInt(key), groupId, groupName, trusted });
  }

  const keptIds = new Set<string>();

  for (const key of desiredKeys) {
    const current = existingByUser.get(key);
    if (!current) {
      continue;
    }

    if (current.status === "declined" && !directIds.has(key)) {
      keptIds.add(current.id.toString());
      continue;
    }

    keptIds.add(current.id.toString());
  }

  const staleIds = existing.filter((share) => !keptIds.has(share.id.toString())).map((share) => share.id);
  const billable = deliveries.filter((delivery) => delivery.kind === "create" || delivery.kind === "reopen");

  if (billable.length > 0) {
    if (!actorAccount || !accountIsVerified(actorAccount)) {
      return failure(EXPOSURE_MESSAGE, 403);
    }

    const quota = await checkRateLimit({
      action: "share_send",
      userId: params.actorUserId,
      amount: billable.length,
    });

    if (!quota.ok) {
      return failure(quota.error, quota.status);
    }
  }

  const actorName = formatPersonName(actor);
  const resourceTitle = managed.resource.title;

  await prisma.$transaction(async (tx) => {
    if (staleIds.length > 0) {
      const staleRecipients = existing
        .filter((share) => staleIds.some((id) => id === share.id))
        .map((share) => share.sharedWithUserId);

      await tx.notification.updateMany({
        where: {
          type: "resource_share_request",
          resourceId: params.resourceId,
          actorUserId: params.actorUserId,
          userId: { in: staleRecipients },
          readAt: null,
        },
        data: { readAt: new Date() },
      });
      await tx.resourceShare.deleteMany({ where: { id: { in: staleIds } } });
    }

    for (const delivery of deliveries) {
      if (delivery.kind === "touch") {
        await tx.resourceShare.update({
          where: { id: delivery.shareId },
          data: { sharedWithGroupId: delivery.groupId },
        });
        continue;
      }

      const status = delivery.trusted ? ("accepted" as const) : ("pending" as const);
      const respondedAt = delivery.trusted ? new Date() : null;

      if (delivery.kind === "create") {
        await tx.resourceShare.create({
          data: {
            resourceId: params.resourceId,
            sharedByUserId: params.actorUserId,
            sharedWithUserId: delivery.userId,
            sharedWithGroupId: delivery.groupId,
            status,
            respondedAt,
          },
        });
      } else {
        await tx.resourceShare.update({
          where: {
            resourceId_sharedWithUserId: {
              resourceId: params.resourceId,
              sharedWithUserId: delivery.userId,
            },
          },
          data: {
            sharedByUserId: params.actorUserId,
            sharedWithGroupId: delivery.groupId,
            status,
            respondedAt,
          },
        });
      }

      const notice = shareNotice({
        trusted: delivery.trusted,
        actorName,
        resourceTitle,
        groupName: delivery.groupName,
      });

      await tx.notification.create({
        data: {
          userId: delivery.userId,
          type: notice.type,
          title: notice.title,
          body: notice.body,
          actorUserId: params.actorUserId,
          resourceId: params.resourceId,
        },
      });
    }

    if (billable.length > 0) {
      await recordRateLimit(tx, {
        action: "share_send",
        userId: params.actorUserId,
        amount: billable.length,
      });
    }
  });

  return listResourceShares(params.resourceId, params.actorUserId, params.role);
}

export async function deleteResourceShare(params: {
  resourceId: bigint;
  shareId: bigint;
  actorUserId: bigint;
  role: "teacher" | "parent" | "admin";
}) {
  const managed = await loadManagedResource(params.resourceId, params.actorUserId, params.role);

  if ("error" in managed) {
    return managed;
  }

  const share = await prisma.resourceShare.findFirst({
    where: { id: params.shareId, resourceId: params.resourceId },
    select: { id: true },
  });

  if (!share) {
    return failure("Partage introuvable.", 404);
  }

  await prisma.resourceShare.delete({ where: { id: share.id } });

  return { deleted: true as const, shareId: share.id.toString() };
}

export async function listPendingShares(userId: bigint) {
  const shares = await prisma.resourceShare.findMany({
    where: { sharedWithUserId: userId, status: "pending" },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      createdAt: true,
      status: true,
      sharedBy: { select: userSelect },
      sharedWithGroup: { select: { id: true, name: true } },
      resource: {
        select: { id: true, title: true, fileType: true, level: true, subject: true },
      },
    },
  });

  return {
    shares: shares.map((share) => ({
      id: share.id.toString(),
      createdAt: share.createdAt,
      status: share.status,
      sender: toPublicUser(share.sharedBy),
      group: share.sharedWithGroup
        ? { id: share.sharedWithGroup.id.toString(), name: share.sharedWithGroup.name }
        : null,
      resource: {
        id: share.resource.id.toString(),
        title: share.resource.title,
        fileType: share.resource.fileType,
        level: share.resource.level,
        subject: share.resource.subject,
      },
    })),
  };
}

async function markShareRequestRead(
  tx: Prisma.TransactionClient,
  params: { recipientUserId: bigint; senderUserId: bigint; resourceIds: bigint[] },
) {
  if (params.resourceIds.length === 0) {
    return;
  }

  await tx.notification.updateMany({
    where: {
      userId: params.recipientUserId,
      actorUserId: params.senderUserId,
      type: "resource_share_request",
      resourceId: { in: params.resourceIds },
      readAt: null,
    },
    data: { readAt: new Date() },
  });
}

export async function respondToPendingShare(params: {
  shareId: bigint;
  actorUserId: bigint;
  accept: boolean;
}) {
  const share = await prisma.resourceShare.findFirst({
    where: { id: params.shareId, sharedWithUserId: params.actorUserId },
    select: {
      id: true,
      status: true,
      resourceId: true,
      sharedByUserId: true,
      resource: { select: { title: true } },
    },
  });

  if (!share) {
    return failure("Partage introuvable.", 404);
  }

  if (share.status !== "pending") {
    return failure("Ce partage n'est plus en attente.", 409);
  }

  const actor = await loadActor(params.actorUserId);

  if (!actor) {
    return failure("Session invalide.", 401);
  }

  const actorName = formatPersonName(actor);
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    if (params.accept) {
      await tx.resourceShare.update({
        where: { id: share.id },
        data: { status: "accepted", respondedAt: now },
      });
      await tx.senderTrust.upsert({
        where: {
          recipientUserId_senderUserId: {
            recipientUserId: params.actorUserId,
            senderUserId: share.sharedByUserId,
          },
        },
        create: {
          recipientUserId: params.actorUserId,
          senderUserId: share.sharedByUserId,
          status: "trusted",
        },
        update: { status: "trusted" },
      });
      await tx.notification.create({
        data: {
          userId: share.sharedByUserId,
          type: "resource_share_accepted",
          title: "Partage accepté",
          body: `${actorName} a accepté « ${share.resource.title} ». Tes prochains envois arrivent directement dans sa bibliothèque.`.slice(0, 500),
          actorUserId: params.actorUserId,
          resourceId: share.resourceId,
        },
      });
      await markShareRequestRead(tx, {
        recipientUserId: params.actorUserId,
        senderUserId: share.sharedByUserId,
        resourceIds: [share.resourceId],
      });
      return;
    }

    const pending = await tx.resourceShare.findMany({
      where: {
        sharedByUserId: share.sharedByUserId,
        sharedWithUserId: params.actorUserId,
        status: "pending",
      },
      select: { id: true, resourceId: true },
    });

    await tx.resourceShare.updateMany({
      where: { id: { in: pending.map((item) => item.id) } },
      data: { status: "declined", respondedAt: now },
    });
    await tx.senderTrust.upsert({
      where: {
        recipientUserId_senderUserId: {
          recipientUserId: params.actorUserId,
          senderUserId: share.sharedByUserId,
        },
      },
      create: {
        recipientUserId: params.actorUserId,
        senderUserId: share.sharedByUserId,
        status: "blocked",
      },
      update: { status: "blocked" },
    });
    await markShareRequestRead(tx, {
      recipientUserId: params.actorUserId,
      senderUserId: share.sharedByUserId,
      resourceIds: pending.map((item) => item.resourceId),
    });
  });

  return {
    status: params.accept ? ("accepted" as const) : ("declined" as const),
    kind: "share" as const,
  };
}

export async function respondToNotification(params: {
  notificationId: bigint;
  actorUserId: bigint;
  accept: boolean;
}) {
  const notification = await prisma.notification.findFirst({
    where: { id: params.notificationId, userId: params.actorUserId },
    select: { id: true, type: true, resourceId: true, actorUserId: true },
  });

  if (!notification) {
    return failure("Notification introuvable.", 404);
  }

  if (notification.type === "contact_request") {
    const result = await respondToContactRequest(params);

    if ("error" in result) {
      return result;
    }

    return { status: result.status, kind: "contact" as const };
  }

  if (notification.type !== "resource_share_request" || !notification.resourceId || !notification.actorUserId) {
    return failure("Cette notification ne demande pas de réponse.", 400);
  }

  const share = await prisma.resourceShare.findFirst({
    where: {
      resourceId: notification.resourceId,
      sharedByUserId: notification.actorUserId,
      sharedWithUserId: params.actorUserId,
      status: "pending",
    },
    select: { id: true },
  });

  if (!share) {
    return failure("Ce partage n'est plus en attente.", 409);
  }

  return respondToPendingShare({
    shareId: share.id,
    actorUserId: params.actorUserId,
    accept: params.accept,
  });
}

export async function listSenderTrusts(userId: bigint) {
  const rows = await prisma.senderTrust.findMany({
    where: { recipientUserId: userId },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      status: true,
      updatedAt: true,
      sender: { select: userSelect },
    },
  });

  const toEntry = (row: (typeof rows)[number]) => ({
    id: row.id.toString(),
    status: row.status,
    updatedAt: row.updatedAt,
    user: toPublicUser(row.sender),
  });

  return {
    trusted: rows.filter((row) => row.status === "trusted").map(toEntry),
    blocked: rows.filter((row) => row.status === "blocked").map(toEntry),
  };
}

export async function removeSenderTrust(recipientUserId: bigint, senderUserId: bigint) {
  const deleted = await prisma.senderTrust.deleteMany({
    where: { recipientUserId, senderUserId },
  });

  if (deleted.count === 0) {
    return failure("Entrée introuvable.", 404);
  }

  return { deleted: true as const };
}
