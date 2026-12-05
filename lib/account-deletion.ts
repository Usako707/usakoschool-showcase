import { unlink } from "node:fs/promises";

import { prisma } from "@/lib/db";
import { isManagedResourceFileUrl, resolveManagedResourcePath } from "@/lib/resource-file-storage";
import { deleteStoredTeacherImage, listStoredTeacherImages } from "@/lib/teacher-images/store";
import { releaseUnusedManagedUpload } from "@/lib/upload-quota-store";
import { cancelStripeSubscription, isStripeConfigured } from "@/lib/payments/stripe";

// Suppression d'un compte à sa demande (RGPD, droit à l'effacement).
//
// Supprimé : le compte, les profils d'élèves et les classes, les ressources,
// packs, images, créations, fichiers envoyés, sujets et réponses du forum,
// signalements, contacts, groupes, partages, notifications, justificatif.
//
// Gardé mais anonymisé : les achats rattachés au compte. Ce sont des pièces
// comptables (montant, date, pack, numéro Stripe) : l'adresse e-mail est
// remplacée et le lien avec le compte retiré. Les achats faits sans compte
// avec la même adresse ne sont pas touchés : ils appartiennent à la personne
// qui détient cette boîte mail (voir la vérification d'adresse, PR #66).

/** Adresse non distribuable (domaine réservé .invalid) mise sur les achats anonymisés. */
export const ANONYMIZED_PURCHASE_EMAIL = "compte-supprime@anonyme.invalid";

export type AccountDeletionResult =
  | { ok: true; anonymizedPurchases: number; removedFiles: number }
  | { ok: false; error: string; status: number };

export async function deleteUserAccount(userId: bigint): Promise<AccountDeletionResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      role: true,
      pendingProofUrl: true,
      stripeSubscriptionId: true,
      premiumStatus: true,
    },
  });
  if (!user) {
    return { ok: false, error: "Ce compte n'existe plus.", status: 404 };
  }
  // Les packs prêts et le catalogue appartiennent au compte admin : le
  // supprimer ici effacerait le contenu du site pour tout le monde.
  if (user.role === "admin") {
    return {
      ok: false,
      error: "Un compte administratrice ne peut pas être supprimé depuis cette page.",
      status: 403,
    };
  }

  // Arrêter l'abonnement Stripe avant d'effacer le compte, pour ne pas
  // laisser un prélèvement continuer sans titulaire.
  const openStatuses = new Set([
    "active",
    "trialing",
    "past_due",
    "unpaid",
    "incomplete",
    "paused",
  ]);
  const openSchoolSubs = await prisma.schoolSubscription.findMany({
    where: { ownerUserId: userId, stripeSubscriptionId: { not: null } },
    select: { stripeSubscriptionId: true, status: true },
  });
  const subscriptionsToCancel = [
    ...(user.stripeSubscriptionId && openStatuses.has(user.premiumStatus)
      ? [user.stripeSubscriptionId]
      : []),
    ...openSchoolSubs
      .filter((sub) => sub.stripeSubscriptionId && openStatuses.has(sub.status))
      .map((sub) => sub.stripeSubscriptionId as string),
  ];
  for (const subscriptionId of subscriptionsToCancel) {
    if (!isStripeConfigured()) {
      return {
        ok: false,
        error:
          "Impossible d'arrêter l'abonnement automatiquement. Annule-le d'abord depuis Gérer mon abonnement, puis réessaie.",
        status: 503,
      };
    }
    const cancelled = await cancelStripeSubscription(subscriptionId);
    if (!cancelled.ok) {
      return {
        ok: false,
        error:
          "Impossible d'arrêter l'abonnement automatiquement. Annule-le d'abord depuis Gérer mon abonnement, puis réessaie.",
        status: 502,
      };
    }
  }

  // Images personnelles : la ligne et le fichier.
  const { images } = await listStoredTeacherImages(userId);
  for (const image of images) {
    await deleteStoredTeacherImage(userId, image.id).catch(() => undefined);
  }

  // Fichiers privés à retirer du disque une fois les lignes supprimées.
  const [resources, topics, assets, uploads] = await Promise.all([
    prisma.resource.findMany({ where: { createdBy: userId }, select: { fileUrl: true } }),
    prisma.forumTopic.findMany({
      where: { createdBy: userId, attachmentUrl: { not: null } },
      select: { attachmentUrl: true },
    }),
    prisma.lexiconAsset.findMany({ where: { createdBy: userId }, select: { imageUrl: true } }),
    prisma.teacherStoredUpload.findMany({
      where: { ownerUserId: userId },
      select: { fileUrl: true },
    }),
  ]);
  const fileUrls = new Set<string>(
    [
      ...resources.map((row) => row.fileUrl),
      ...topics.map((row) => row.attachmentUrl ?? ""),
      ...assets.map((row) => row.imageUrl ?? ""),
      ...uploads.map((row) => row.fileUrl),
    ].filter((url) => url && isManagedResourceFileUrl(url)),
  );

  const anonymizedPurchases = await prisma.$transaction(async (tx) => {
    const purchases = await tx.readyPdfPackPurchase.updateMany({
      where: { userId },
      data: { userId: null, email: ANONYMIZED_PURCHASE_EMAIL },
    });
    // Lignes liées au compte sans suppression en cascade (onDelete: Restrict).
    await tx.forumReport.deleteMany({ where: { reporterId: userId } });
    await tx.forumComment.deleteMany({ where: { createdBy: userId } });
    await tx.forumTopic.deleteMany({ where: { createdBy: userId } });
    await tx.packPrintableExport.deleteMany({ where: { generatedBy: userId } });
    await tx.lexiconAsset.deleteMany({ where: { createdBy: userId } });
    await tx.lexiconPack.deleteMany({ where: { createdBy: userId } });
    await tx.resource.deleteMany({ where: { createdBy: userId } });
    // Accès offerts par l'administration (pas de relation Prisma, donc pas de cascade).
    // Le journal d'audit est gardé : il ne contient que l'identifiant et l'adresse.
    await tx.adminGrant.deleteMany({ where: { userId } });
    // Le reste part en cascade : profils d'élèves, classes, contacts, groupes,
    // partages, notifications, images, créations, registre des envois...
    await tx.user.delete({ where: { id: userId } });
    return purchases.count;
  });

  // Fichiers : seulement ceux que plus personne n'utilise (un pack copié par
  // une autre maîtresse peut garder la même image).
  let removedFiles = 0;
  for (const url of fileUrls) {
    if (await releaseUnusedManagedUpload(url).catch(() => false)) removedFiles += 1;
  }
  if (user.pendingProofUrl && isManagedResourceFileUrl(user.pendingProofUrl)) {
    const proofPath = resolveManagedResourcePath(user.pendingProofUrl);
    if (proofPath) {
      await unlink(proofPath)
        .then(() => {
          removedFiles += 1;
        })
        .catch(() => undefined);
    }
  }

  return { ok: true, anonymizedPurchases, removedFiles };
}
