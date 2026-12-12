import { Prisma } from "@prisma/client";

import { grantedPackIdsFor } from "@/lib/admin/grant-store";
import { accountEmailIsVerified } from "@/lib/auth/email-verified";
import { prisma } from "@/lib/db";
import { EMAIL_VERIFICATION_SELECT, verifiedEmailForAccount } from "@/lib/email-verification";
import { deliverMail } from "@/lib/mail";
import { isCartMetadata, parseCartWebhookEvent } from "@/lib/packs/ready-pdf-cart";
import { packPreviewUrls, parsePreviewKeys } from "@/lib/packs/ready-pdf-packs";
import {
  buildPurchaseEmail,
  createDownloadToken,
  DOWNLOAD_TOKEN_TTL_SECONDS,
  fileIsInGrantedPacks,
  normalizePurchaseEmail,
  ownedPacksFromPurchases,
  packsGrantedByPurchase,
  parseCompletedCheckoutSession,
  parseSucceededPaymentIntent,
  purchaseTitle,
  saveCheckoutPurchase,
  type ParsedCheckoutSession,
  type StripeCheckoutObject,
  type StripePaymentIntentObject,
  verifyDownloadToken,
} from "@/lib/packs/ready-pdf-purchases";

// Accès base des achats de packs PDF prêts à imprimer.
// Un achat est soit un pack seul (pack_id), soit le lot de tous les niveaux
// d'un groupe (bundle_group_id + une ligne par pack dans ready_pdf_pack_purchase_items).
// Les liens de téléchargement sont calculés ici : les clés privées des fichiers
// ne quittent jamais le serveur.

export type PurchaseFileLink = { id: string; name: string; url: string };
export type PurchasePackView = {
  id: string;
  slug: string;
  title: string;
  level: string;
  // Première image d'aperçu, la même que sur la fiche produit.
  coverUrl: string | null;
  files: PurchaseFileLink[];
};
export type PurchaseView = {
  id: string;
  email: string;
  createdAt: string;
  amountCents: number;
  // Titre de l'achat : "Pack (PS)" ou "Groupe (Les 3 niveaux)".
  title: string;
  bundle: boolean;
  // Pack offert par l'administration (pas de paiement Stripe).
  gift?: boolean;
  packs: PurchasePackView[];
};

function siteUrlFrom(base?: string): string {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "");
  return (base || fromEnv || "http://localhost:3000").replace(/\/$/, "");
}

export function downloadUrl(fileId: string, token: string, base?: string): string {
  const url = new URL(`/api/pdf-prets/telecharger/${fileId}`, siteUrlFrom(base));
  url.searchParams.set("jeton", token);
  return url.pathname + url.search;
}

type PackRow = {
  id: bigint;
  slug: string;
  title: string;
  level: string;
  previewKeys: unknown;
  files: { id: bigint; displayName: string; packId: bigint }[];
};

type PurchaseRow = {
  id: bigint;
  email: string;
  createdAt: Date;
  amountCents: number;
  packId: bigint | null;
  pack: PackRow | null;
  bundleGroup: { title: string } | null;
  items: { packId: bigint; sortOrder: number; pack: PackRow }[];
};

async function toPurchaseView(purchase: PurchaseRow, base?: string): Promise<PurchaseView> {
  const items = [...purchase.items].sort((a, b) => a.sortOrder - b.sortOrder);
  const granted = await packsGrantedByPurchase({
    packId: purchase.packId?.toString() ?? null,
    itemPackIds: items.map((item) => item.packId.toString()),
  });
  const token = createDownloadToken(purchase.id.toString());
  const packRows = purchase.pack ? [purchase.pack] : items.map((item) => item.pack);
  const packs = packRows.map((pack) => ({
    id: pack.id.toString(),
    slug: pack.slug,
    title: pack.title,
    level: pack.level,
    coverUrl: packPreviewUrls({ previewKeys: parsePreviewKeys(pack.previewKeys) })[0] ?? null,
    files: pack.files
      .filter((file) => fileIsInGrantedPacks({ packId: file.packId.toString() }, granted))
      .map((file) => ({
        id: file.id.toString(),
        name: file.displayName,
        url: downloadUrl(file.id.toString(), token, base),
      })),
  }));
  const bundle = purchase.pack === null;
  return {
    id: purchase.id.toString(),
    email: purchase.email,
    createdAt: purchase.createdAt.toISOString(),
    amountCents: purchase.amountCents,
    title: purchaseTitle({
      bundle,
      groupTitle: purchase.bundleGroup?.title ?? null,
      packs,
    }),
    bundle,
    packs,
  };
}

const FILE_ORDER = { orderBy: [{ sortOrder: "asc" as const }, { id: "asc" as const }] };
const WITH_PACK = {
  pack: { include: { files: FILE_ORDER } },
  bundleGroup: { select: { title: true } },
  items: { include: { pack: { include: { files: FILE_ORDER } } } },
};

export async function recordCheckoutPurchase(
  parsed: ParsedCheckoutSession,
): Promise<{ created: boolean; purchaseId: string } | { error: string }> {
  return saveCheckoutPurchase(parsed, {
    findPackBySlug: async (slug) => {
      const pack = await prisma.readyPdfPack.findUnique({ where: { slug }, select: { id: true } });
      return pack ? { id: pack.id.toString() } : null;
    },
    findGroupBySlug: async (slug) => {
      const group = await prisma.readyPdfPackGroup.findUnique({
        where: { slug },
        select: { id: true },
      });
      return group ? { id: group.id.toString() } : null;
    },
    filterExistingPackIds: async (ids) => {
      const rows = await prisma.readyPdfPack.findMany({
        where: { id: { in: ids.map((id) => BigInt(id)) } },
        select: { id: true },
      });
      const existing = new Set(rows.map((row) => row.id.toString()));
      return ids.filter((id) => existing.has(id));
    },
    listOwnedPackIds: async ({ userId, email }) => [
      // Ici l'e-mail est celui du paiement : il ne sert qu'à éviter un droit en double.
      ...(await listOwnedPacksForAccount(userId, email, { paymentEmail: true })).keys(),
    ],
    findUserById: async (id) => {
      const user = await prisma.user.findUnique({
        where: { id: BigInt(id) },
        select: { id: true },
      });
      return user ? { id: user.id.toString() } : null;
    },
    // Achat sans compte : rattaché au compte de même adresse seulement si
    // cette adresse est confirmée. Sinon il sera rattaché après confirmation.
    findUserByEmail: async (email) => {
      const user = await prisma.user.findUnique({
        where: { email },
        select: EMAIL_VERIFICATION_SELECT,
      });
      return user && accountEmailIsVerified(user) ? { id: user.id.toString() } : null;
    },
    createPurchase: async (data) => {
      try {
        const created = await prisma.readyPdfPackPurchase.create({
          data: {
            stripeSessionId: data.stripeSessionId,
            packId: data.packId ? BigInt(data.packId) : null,
            bundleGroupId: data.bundleGroupId ? BigInt(data.bundleGroupId) : null,
            email: data.email,
            userId: data.userId ? BigInt(data.userId) : null,
            amountCents: data.amountCents,
            items: data.itemPackIds?.length
              ? {
                  create: data.itemPackIds.map((packId, index) => ({
                    packId: BigInt(packId),
                    sortOrder: (index + 1) * 10,
                  })),
                }
              : undefined,
          },
          select: { id: true },
        });
        return { id: created.id.toString() };
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const existing = await prisma.readyPdfPackPurchase.findUnique({
            where: { stripeSessionId: data.stripeSessionId },
            select: { id: true },
          });
          if (existing) return { duplicateId: existing.id.toString() };
        }
        throw error;
      }
    },
  });
}

// Webhook Stripe : checkout.session.completed (paiement par redirection) et
// payment_intent.succeeded (formulaire de carte intégré) débloquent l'achat
// par le même chemin. Un événement rejoué ne crée jamais un second achat.
export async function handleCheckoutWebhookEvent(
  eventType: string,
  object: StripeCheckoutObject | StripePaymentIntentObject,
  livemode: unknown,
  expectLive: boolean,
): Promise<{ status: number; body: { ok?: boolean; error?: string } }> {
  if (isCartMetadata((object as { metadata?: unknown }).metadata)) {
    return handleCartWebhookEvent(
      eventType,
      object as Record<string, unknown>,
      livemode,
      expectLive,
    );
  }
  const parsed =
    eventType === "payment_intent.succeeded"
      ? parseSucceededPaymentIntent(
          eventType,
          object as StripePaymentIntentObject,
          livemode,
          expectLive,
        )
      : parseCompletedCheckoutSession(
          eventType,
          object as StripeCheckoutObject,
          livemode,
          expectLive,
        );
  if (!parsed.ok) {
    if (parsed.ignore) return { status: 200, body: { ok: true } };
    return { status: 400, body: { error: parsed.error } };
  }
  const recorded = await recordCheckoutPurchase(parsed.data);
  if ("error" in recorded) return { status: 400, body: { error: recorded.error } };
  if (recorded.created) {
    const purchase = await prisma.readyPdfPackPurchase.findUnique({
      where: { id: BigInt(recorded.purchaseId) },
      include: WITH_PACK,
    });
    if (purchase) {
      await sendPurchaseEmail([await toPurchaseView(purchase)]).catch((error) => {
        console.error(error instanceof Error ? error.message : "E-mail d'achat impossible");
      });
    }
  }
  return { status: 200, body: { ok: true } };
}

// Panier : un achat par ligne, chacun idempotent ("<paiement>:<N>" unique).
// Un seul e-mail avec tous les liens des achats créés par cet événement.
async function handleCartWebhookEvent(
  eventType: string,
  object: Record<string, unknown>,
  livemode: unknown,
  expectLive: boolean,
): Promise<{ status: number; body: { ok?: boolean; error?: string } }> {
  const parsed = parseCartWebhookEvent(eventType, object, livemode, expectLive);
  if (!parsed.ok) {
    if (parsed.ignore) return { status: 200, body: { ok: true } };
    return { status: 400, body: { error: parsed.error } };
  }
  const createdIds: bigint[] = [];
  for (const line of parsed.data) {
    const recorded = await recordCheckoutPurchase(line);
    if ("error" in recorded) return { status: 400, body: { error: recorded.error } };
    if (recorded.created) createdIds.push(BigInt(recorded.purchaseId));
  }
  if (createdIds.length > 0) {
    const rows = await prisma.readyPdfPackPurchase.findMany({
      where: { id: { in: createdIds } },
      include: WITH_PACK,
      orderBy: { id: "asc" },
    });
    const views = await Promise.all(rows.map((row) => toPurchaseView(row)));
    await sendPurchaseEmail(views).catch((error) => {
      console.error(error instanceof Error ? error.message : "E-mail d'achat impossible");
    });
  }
  return { status: 200, body: { ok: true } };
}

export async function sendPurchaseEmail(purchases: PurchaseView[]): Promise<void> {
  if (purchases.length === 0) return;
  const email = purchases[0].email;
  const mail = buildPurchaseEmail({
    packs: purchases.flatMap((purchase) =>
      purchase.packs.map((pack) => ({
        title: pack.title,
        level: pack.level,
        files: pack.files.map((file) => ({
          name: file.name,
          url: `${siteUrlFrom()}${file.url}`,
        })),
      })),
    ),
    siteUrl: siteUrlFrom(),
    hours: DOWNLOAD_TOKEN_TTL_SECONDS / 3600,
  });
  const result = await deliverMail({
    to: email,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });
  if (!result.ok) console.error(result.error);
}

// Achats d'un paiement : achat seul, ou une ligne par article d'un panier.
export async function findPurchasesByReference(reference: string): Promise<PurchaseView[]> {
  const rows = await prisma.readyPdfPackPurchase.findMany({
    where: {
      OR: [{ stripeSessionId: reference }, { stripeSessionId: { startsWith: `${reference}:` } }],
    },
    include: WITH_PACK,
    orderBy: { id: "asc" },
  });
  return Promise.all(rows.map((row) => toPurchaseView(row)));
}

export async function findPurchaseBySessionId(sessionId: string): Promise<PurchaseView | null> {
  const row = await prisma.readyPdfPackPurchase.findUnique({
    where: { stripeSessionId: sessionId },
    include: WITH_PACK,
  });
  return row ? toPurchaseView(row) : null;
}

// Rattache les achats faits sans compte, seulement si l'adresse du compte est confirmée.
export async function attachPurchasesToUser(userId: bigint, email: string): Promise<number> {
  const verified = await verifiedEmailForAccount(userId, email);
  if (!verified) return 0;
  const result = await prisma.readyPdfPackPurchase.updateMany({
    where: { userId: null, email: normalizePurchaseEmail(verified) },
    data: { userId },
  });
  return result.count;
}

export async function listPurchasesForAccount(
  userId: bigint,
  email: string,
): Promise<PurchaseView[]> {
  // Achats liés au compte, plus ceux faits sans compte si l'adresse est confirmée.
  const verified = await verifiedEmailForAccount(userId, email);
  if (verified) await attachPurchasesToUser(userId, verified);
  const rows = await prisma.readyPdfPackPurchase.findMany({
    where: verified
      ? { OR: [{ userId }, { email: normalizePurchaseEmail(verified) }] }
      : { userId },
    orderBy: { createdAt: "desc" },
    include: WITH_PACK,
  });
  const bought = await Promise.all(rows.map((row) => toPurchaseView(row)));
  return [...bought, ...(await listGiftViews(userId))].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

// Packs offerts par l'administration, montrés dans Mes achats comme un achat à 0 €.
// Les liens passent par la session (pas de jeton) : seul ce compte peut télécharger.
async function listGiftViews(userId: bigint): Promise<PurchaseView[]> {
  const now = new Date();
  const grants = await prisma.adminGrant.findMany({
    where: { userId, kind: "pack", revokedAt: null, packId: { not: null } },
    orderBy: { createdAt: "desc" },
    select: { id: true, packId: true, createdAt: true, expiresAt: true },
  });
  const active = grants.filter((grant) => !grant.expiresAt || grant.expiresAt > now);
  if (active.length === 0) return [];
  const packs = await prisma.readyPdfPack.findMany({
    where: { id: { in: active.map((grant) => grant.packId as bigint) } },
    include: { files: FILE_ORDER },
  });
  const byId = new Map(packs.map((pack) => [pack.id.toString(), pack]));
  const views: PurchaseView[] = [];
  for (const grant of active) {
    const pack = byId.get(String(grant.packId));
    if (!pack) continue;
    const packView = {
      id: pack.id.toString(),
      slug: pack.slug,
      title: pack.title,
      level: pack.level,
      coverUrl: packPreviewUrls({ previewKeys: parsePreviewKeys(pack.previewKeys) })[0] ?? null,
      files: pack.files.map((file) => ({
        id: file.id.toString(),
        name: file.displayName,
        url: `/api/pdf-prets/telecharger/${file.id.toString()}`,
      })),
    };
    views.push({
      id: `offert-${grant.id.toString()}`,
      email: "",
      createdAt: grant.createdAt.toISOString(),
      amountCents: 0,
      title: `${pack.title} (offert)`,
      bundle: false,
      gift: true,
      packs: [packView],
    });
  }
  return views;
}

export async function listPurchasesByEmail(email: string): Promise<PurchaseView[]> {
  const rows = await prisma.readyPdfPackPurchase.findMany({
    where: { email: normalizePurchaseEmail(email) },
    orderBy: { createdAt: "desc" },
    include: WITH_PACK,
  });
  return Promise.all(rows.map((row) => toPurchaseView(row)));
}

const GRANT_SELECT = { packId: true, items: { select: { packId: true } } };

function grantedPackIds(purchase: {
  packId: bigint | null;
  items: { packId: bigint }[];
}): Promise<string[]> {
  return packsGrantedByPurchase({
    packId: purchase.packId?.toString() ?? null,
    itemPackIds: purchase.items.map((item) => item.packId.toString()),
  });
}

export async function authorizePdfFileDownload(input: {
  fileId: string;
  token?: string | null;
  userId?: string | null;
  email?: string | null;
}): Promise<{ fileKey: string; downloadName: string } | { error: string; status: number }> {
  if (!/^\d{1,19}$/.test(input.fileId)) {
    return { error: "Fichier introuvable.", status: 404 };
  }
  const file = await prisma.readyPdfPackFile.findUnique({
    where: { id: BigInt(input.fileId) },
    select: { id: true, packId: true, fileKey: true, displayName: true },
  });
  if (!file) return { error: "Fichier introuvable.", status: 404 };

  const grantIds = new Set<string>();

  if (input.token) {
    const verified = verifyDownloadToken(input.token);
    if (!verified.ok) {
      return {
        error:
          verified.reason === "expire"
            ? "Ce lien a expiré. Demande-en un nouveau depuis la page pour retrouver un achat."
            : "Lien invalide.",
        status: 403,
      };
    }
    const purchase = await prisma.readyPdfPackPurchase.findUnique({
      where: { id: BigInt(verified.purchaseId) },
      select: GRANT_SELECT,
    });
    if (purchase) {
      for (const id of await grantedPackIds(purchase)) grantIds.add(id);
    }
  }

  if (input.userId && /^\d{1,19}$/.test(input.userId)) {
    const verified = await verifiedEmailForAccount(input.userId, input.email);
    if (verified) await attachPurchasesToUser(BigInt(input.userId), verified);
    const purchases = await prisma.readyPdfPackPurchase.findMany({
      where: {
        OR: [
          { userId: BigInt(input.userId) },
          verified ? { email: normalizePurchaseEmail(verified) } : undefined,
        ].filter(Boolean) as object[],
      },
      select: GRANT_SELECT,
    });
    for (const purchase of purchases) {
      for (const id of await grantedPackIds(purchase)) grantIds.add(id);
    }
    for (const id of await grantedPackIdsFor(BigInt(input.userId))) grantIds.add(id);
  }

  if (!fileIsInGrantedPacks({ packId: file.packId.toString() }, [...grantIds])) {
    return { error: "Téléchargement non autorisé.", status: 403 };
  }
  return { fileKey: file.fileKey, downloadName: file.displayName };
}

// Packs possédés par un compte (achats liés au compte ou à son e-mail), avec le
// montant payé pour les packs achetés seuls. Sert à masquer les boutons d'achat
// et à déduire du lot les packs déjà achetés.
export async function listOwnedPacksForAccount(
  userId: string | null,
  email: string | null,
  options: { paymentEmail?: boolean } = {},
): Promise<Map<string, number | null>> {
  const or: object[] = [];
  const hasAccount = Boolean(userId && /^\d{1,19}$/.test(userId));
  if (hasAccount) or.push({ userId: BigInt(userId as string) });
  // Avec un compte, l'e-mail ne compte que s'il est confirmé. Sans compte
  // (paiement en cours de traitement), c'est l'e-mail du paiement.
  const usableEmail =
    hasAccount && !options.paymentEmail ? await verifiedEmailForAccount(userId, email) : email;
  if (usableEmail) or.push({ email: normalizePurchaseEmail(usableEmail) });
  if (or.length === 0) return new Map();
  const rows = await prisma.readyPdfPackPurchase.findMany({
    where: { OR: or },
    select: { packId: true, amountCents: true, items: { select: { packId: true } } },
  });
  const owned = ownedPacksFromPurchases(
    rows.map((row) => ({
      packId: row.packId?.toString() ?? null,
      amountCents: row.amountCents,
      itemPackIds: row.items.map((item) => item.packId.toString()),
    })),
  );
  // Packs offerts par l'administration : possédés, sans montant payé (0 de déduction sur un lot).
  if (hasAccount) {
    for (const id of await grantedPackIdsFor(BigInt(userId as string))) {
      if (!owned.has(id)) owned.set(id, 0);
    }
  }
  return owned;
}
