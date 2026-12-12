import { createHmac, timingSafeEqual } from "node:crypto";

import { renderSchoolMail, sanitizeHeader, type SchoolMailBlock } from "@/lib/mail-template";
import { bundleLabel } from "@/lib/packs/ready-pdf-pack-groups";

// Achats des packs PDF prêts à imprimer : jetons de téléchargement, e-mail,
// et contrôle d'accès. Sans Prisma, pour rester testable.

export const DOWNLOAD_TOKEN_TTL_SECONDS = 48 * 60 * 60;
export const STRIPE_SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]+$/;
// PaymentIntent du formulaire de carte intégré (Payment Element).
// Ni l'un ni l'autre de ces identifiants n'autorise un mode : ils valident la
// forme, et c'est le champ livemode qui est comparé au mode de la clé secrète.
export const STRIPE_PAYMENT_INTENT_ID = /^pi_[A-Za-z0-9]+$/;
// Marque posée sur les PaymentIntent créés par le formulaire intégré.
// Les PaymentIntent créés par Stripe Checkout (redirection) ne l'ont pas :
// leur achat passe déjà par checkout.session.completed, jamais deux fois.
export const EMBEDDED_PAYMENT_SOURCE = "usakoschool_embedded";

// Identifiant accepté pour suivre un achat après paiement (Checkout ou intégré).
export function isPurchaseReference(raw: string): boolean {
  return STRIPE_SESSION_ID.test(raw) || STRIPE_PAYMENT_INTENT_ID.test(raw);
}
export const RESEND_PUBLIC_MESSAGE =
  "Si des achats existent pour cette adresse, un e-mail avec tes liens vient d'être envoyé.";

export function normalizePurchaseEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isPurchaseEmail(raw: string): boolean {
  const email = normalizePurchaseEmail(raw);
  return email.length <= 191 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Packs débloqués par un achat. Tous les contrôles d'accès (jeton, compte,
// téléchargement) passent par ici.
// - Pack acheté seul : packId.
// - Lot de tous les niveaux d'un groupe : packId vaut null et itemPackIds liste
//   les packs du groupe, figés au moment du paiement (table ready_pdf_pack_purchase_items).
//   La cliente garde donc ce qu'elle a payé, même si le groupe change ensuite.
// includes : ancien point d'extension (table d'inclusion par pack), toujours accepté.
export async function packsGrantedByPurchase(
  purchase: { packId: string | null; itemPackIds?: readonly string[] },
  includes?: { listIncludedPackIds(bundlePackId: string): Promise<string[]> },
): Promise<string[]> {
  const extra =
    purchase.packId !== null ? ((await includes?.listIncludedPackIds(purchase.packId)) ?? []) : [];
  const own = purchase.packId !== null ? [purchase.packId] : [];
  return [...new Set([...own, ...(purchase.itemPackIds ?? []), ...extra])];
}

// Liste des packs d'un lot, envoyée à Stripe dans metadata[bundle_pack_ids] ("12,13,14").
export const MAX_BUNDLE_PACKS = 12;

export function formatBundlePackIds(ids: readonly string[]): string {
  return ids.join(",");
}

export function parseBundlePackIds(raw: unknown): string[] | null {
  if (typeof raw !== "string" || raw.length > 400) return null;
  const ids = raw
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  // Un seul pack possible : lot complété par une cliente qui avait déjà les autres niveaux.
  if (ids.length < 1 || ids.length > MAX_BUNDLE_PACKS) return null;
  if (!ids.every((id) => /^\d{1,19}$/.test(id))) return null;
  const unique = [...new Set(ids)];
  return unique.length === ids.length ? unique : null;
}

export function fileIsInGrantedPacks(
  file: { packId: string },
  grantedPackIds: readonly string[],
): boolean {
  return grantedPackIds.includes(file.packId);
}

function tokenSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) throw new Error("AUTH_SECRET is missing.");
  return secret;
}

function signTokenBody(body: string): string {
  return createHmac("sha256", tokenSecret()).update(body).digest("base64url");
}

export type DownloadTokenPayload = { purchaseId: string; exp: number };

export function createDownloadToken(
  purchaseId: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  ttlSeconds = DOWNLOAD_TOKEN_TTL_SECONDS,
): string {
  const payload: DownloadTokenPayload = { purchaseId, exp: nowSeconds + ttlSeconds };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${signTokenBody(body)}`;
}

export function verifyDownloadToken(
  token: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): { ok: true; purchaseId: string } | { ok: false; reason: "invalide" | "expire" } {
  const sep = token.lastIndexOf(".");
  if (sep < 1) return { ok: false, reason: "invalide" };
  const body = token.slice(0, sep);
  const signature = token.slice(sep + 1);
  const expected = Buffer.from(signTokenBody(body));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return { ok: false, reason: "invalide" };
  }
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
      purchaseId?: unknown;
      exp?: unknown;
    };
    if (typeof payload.purchaseId !== "string" || !/^\d{1,19}$/.test(payload.purchaseId)) {
      return { ok: false, reason: "invalide" };
    }
    if (typeof payload.exp !== "number" || payload.exp <= nowSeconds) {
      return { ok: false, reason: "expire" };
    }
    return { ok: true, purchaseId: payload.purchaseId };
  } catch {
    return { ok: false, reason: "invalide" };
  }
}

export type ParsedCheckoutSession = {
  stripeSessionId: string;
  // Pack acheté seul (vide pour un lot).
  packSlug: string;
  // Lot de tous les niveaux : groupe et packs compris au moment du paiement.
  groupSlug?: string;
  bundlePackIds?: string[];
  email: string;
  userId: string | null;
  amountCents: number;
};

export type StripeCheckoutObject = {
  id?: unknown;
  livemode?: unknown;
  payment_status?: unknown;
  amount_total?: unknown;
  customer_email?: unknown;
  customer_details?: { email?: unknown } | null;
  client_reference_id?: unknown;
  metadata?: { pack_slug?: unknown; group_slug?: unknown; bundle_pack_ids?: unknown } | null;
};

export function parseCompletedCheckoutSession(
  eventType: string,
  session: StripeCheckoutObject,
  livemode: unknown,
  expectLive: boolean,
): { ok: true; data: ParsedCheckoutSession } | { ok: false; error: string; ignore?: boolean } {
  if (eventType !== "checkout.session.completed") {
    return { ok: false, error: "Événement ignoré.", ignore: true };
  }
  // Même contrôle que pour le PaymentIntent : l'événement et l'objet qu'il porte
  // doivent venir du même monde que la clé secrète.
  if (
    livemode !== expectLive ||
    (session.livemode !== undefined && session.livemode !== expectLive)
  ) {
    return { ok: false, error: "Mode Stripe inattendu." };
  }
  const stripeSessionId = typeof session.id === "string" ? session.id : "";
  if (!STRIPE_SESSION_ID.test(stripeSessionId)) {
    return { ok: false, error: "Session Stripe inconnue." };
  }
  if (session.payment_status && session.payment_status !== "paid") {
    return { ok: false, error: "Paiement non confirmé.", ignore: true };
  }
  const packSlug =
    typeof session.metadata?.pack_slug === "string" ? session.metadata.pack_slug : "";
  const groupSlug =
    typeof session.metadata?.group_slug === "string" ? session.metadata.group_slug : "";
  let bundlePackIds: string[] | null = null;
  if (!packSlug && groupSlug) {
    bundlePackIds = parseBundlePackIds(session.metadata?.bundle_pack_ids);
    if (!bundlePackIds) return { ok: false, error: "Packs du lot manquants dans la session." };
  } else if (!packSlug) {
    return { ok: false, error: "Pack manquant dans la session." };
  }
  const rawEmail =
    (typeof session.customer_details?.email === "string" && session.customer_details.email) ||
    (typeof session.customer_email === "string" && session.customer_email) ||
    "";
  if (!isPurchaseEmail(rawEmail)) return { ok: false, error: "E-mail manquant dans la session." };
  const amount =
    typeof session.amount_total === "number" && Number.isInteger(session.amount_total)
      ? session.amount_total
      : NaN;
  if (!Number.isInteger(amount) || amount <= 0 || amount > 1_000_000) {
    return { ok: false, error: "Montant invalide." };
  }
  const rawUser =
    typeof session.client_reference_id === "string" ? session.client_reference_id : "";
  const userId = /^\d{1,19}$/.test(rawUser) ? rawUser : null;
  const data: ParsedCheckoutSession = {
    stripeSessionId,
    packSlug,
    email: normalizePurchaseEmail(rawEmail),
    userId,
    amountCents: amount,
  };
  if (bundlePackIds) {
    data.groupSlug = groupSlug;
    data.bundlePackIds = bundlePackIds;
  }
  return { ok: true, data };
}

export type StripePaymentIntentObject = {
  id?: unknown;
  object?: unknown;
  status?: unknown;
  livemode?: unknown;
  amount_received?: unknown;
  currency?: unknown;
  receipt_email?: unknown;
  metadata?: {
    source?: unknown;
    pack_slug?: unknown;
    group_slug?: unknown;
    bundle_pack_ids?: unknown;
    email?: unknown;
    user_id?: unknown;
  } | null;
};

// payment_intent.succeeded du formulaire de carte intégré.
// Transformé en ParsedCheckoutSession pour réutiliser exactement le même
// enregistrement (saveCheckoutPurchase) que checkout.session.completed.
// L'identifiant du PaymentIntent prend la place de l'identifiant de session :
// la contrainte d'unicité rend le webhook idempotent.
export function parseSucceededPaymentIntent(
  eventType: string,
  intent: StripePaymentIntentObject,
  livemode: unknown,
  expectLive: boolean,
): { ok: true; data: ParsedCheckoutSession } | { ok: false; error: string; ignore?: boolean } {
  if (eventType !== "payment_intent.succeeded") {
    return { ok: false, error: "Événement ignoré.", ignore: true };
  }
  // PaymentIntent sans notre marque : créé par Stripe Checkout, déjà traité ailleurs.
  if (intent.metadata?.source !== EMBEDDED_PAYMENT_SOURCE) {
    return { ok: false, error: "Paiement hors formulaire intégré.", ignore: true };
  }
  // L'événement doit venir du même monde que la clé secrète.
  if (
    livemode !== expectLive ||
    (intent.livemode !== undefined && intent.livemode !== expectLive)
  ) {
    return { ok: false, error: "Mode Stripe inattendu." };
  }
  const id = typeof intent.id === "string" ? intent.id : "";
  if (!STRIPE_PAYMENT_INTENT_ID.test(id)) return { ok: false, error: "Paiement Stripe inconnu." };
  if (intent.status !== "succeeded") {
    return { ok: false, error: "Paiement non confirmé.", ignore: true };
  }
  if (typeof intent.currency === "string" && intent.currency.toLowerCase() !== "eur") {
    return { ok: false, error: "Devise inattendue." };
  }
  const session: StripeCheckoutObject = {
    id: expectLive ? "cs_live_placeholder" : "cs_test_placeholder",
    livemode: expectLive,
    payment_status: "paid",
    amount_total: intent.amount_received,
    customer_email:
      (typeof intent.metadata?.email === "string" && intent.metadata.email) ||
      (typeof intent.receipt_email === "string" && intent.receipt_email) ||
      "",
    client_reference_id: intent.metadata?.user_id,
    metadata: {
      pack_slug: intent.metadata?.pack_slug,
      group_slug: intent.metadata?.group_slug,
      bundle_pack_ids: intent.metadata?.bundle_pack_ids,
    },
  };
  const parsed = parseCompletedCheckoutSession(
    "checkout.session.completed",
    session,
    expectLive,
    expectLive,
  );
  if (!parsed.ok) return parsed;
  return { ok: true, data: { ...parsed.data, stripeSessionId: id } };
}

export type PurchaseEmailPack = {
  title: string;
  level: string;
  files: { name: string; url: string }[];
};

export const PURCHASE_EMAIL_SUBJECT = "Tes PDF Usako School sont prêts";

export function buildPurchaseEmail(input: {
  packs: PurchaseEmailPack[];
  siteUrl: string;
  hours: number;
}): { subject: string; text: string; html: string } {
  const blocks: SchoolMailBlock[] = [
    { type: "paragraph", text: "Bonjour," },
    { type: "paragraph", text: "Merci pour ton achat sur Usako School." },
    {
      type: "paragraph",
      text: `Voici tes liens de téléchargement (valables ${input.hours} heures) :`,
    },
  ];
  for (const pack of input.packs) {
    blocks.push({ type: "heading", text: `${pack.title} (${pack.level})` });
    for (const file of pack.files) {
      blocks.push({ type: "button", label: file.name, href: file.url });
    }
  }
  blocks.push(
    { type: "note", text: "Si un lien a expiré, tu peux en demander de nouveaux ici :" },
    {
      type: "button",
      label: "Demander de nouveaux liens",
      href: `${input.siteUrl}/retrouver-achat`,
    },
    {
      type: "note",
      text: "Tu as un compte ? Connecte-toi pour retrouver tes PDF dans Mes achats. Pas encore de compte ? Crée-le gratuitement avec cette adresse :",
    },
    { type: "button", label: "Créer un compte", href: `${input.siteUrl}/teacher/register` },
    { type: "paragraph", text: "À bientôt," },
    { type: "paragraph", text: "Usako School" },
  );
  const content = renderSchoolMail({
    title: "Tes PDF Usako School sont prêts",
    preheader: "Merci pour ton achat. Voici tes liens de téléchargement UsakoSchool.",
    siteUrl: input.siteUrl,
    footerReason:
      "Tu reçois ce mail parce qu'un achat a été fait avec cette adresse sur UsakoSchool.",
    blocks,
  });
  return { subject: sanitizeHeader(PURCHASE_EMAIL_SUBJECT), ...content };
}

export function buildPurchaseEmailText(input: {
  packs: PurchaseEmailPack[];
  siteUrl: string;
  hours: number;
}): string {
  return buildPurchaseEmail(input).text;
}

export type CheckoutPurchaseData = {
  stripeSessionId: string;
  // null pour un lot.
  packId: string | null;
  email: string;
  userId: string | null;
  amountCents: number;
  // Lot : groupe acheté et packs débloqués (un droit par pack).
  bundleGroupId?: string | null;
  itemPackIds?: string[];
};

export type CheckoutPurchaseDeps = {
  findPackBySlug(slug: string): Promise<{ id: string } | null>;
  findUserById(id: string): Promise<{ id: string } | null>;
  findUserByEmail(email: string): Promise<{ id: string } | null>;
  // Lot de tous les niveaux.
  findGroupBySlug?(slug: string): Promise<{ id: string } | null>;
  // Garde les packs qui existent encore, dans l'ordre donné.
  filterExistingPackIds?(ids: string[]): Promise<string[]>;
  // Packs déjà possédés par le compte (ou l'e-mail), pour ne pas créer de droit en double.
  listOwnedPackIds?(input: { userId: string | null; email: string }): Promise<string[]>;
  createPurchase(data: CheckoutPurchaseData): Promise<{ id: string } | { duplicateId: string }>;
};

// Ce que l'achat débloque : le pack seul, ou les packs du lot (au moins 2).
async function resolvePurchaseTarget(
  parsed: ParsedCheckoutSession,
  deps: CheckoutPurchaseDeps,
): Promise<
  | { packId: string; bundleGroupId?: undefined; itemPackIds?: undefined }
  | { packId: null; bundleGroupId: string | null; itemPackIds: string[] }
  | { error: string }
> {
  if (!parsed.packSlug && parsed.groupSlug && parsed.bundlePackIds) {
    if (!deps.findGroupBySlug || !deps.filterExistingPackIds) return { error: "Lot introuvable." };
    const group = await deps.findGroupBySlug(parsed.groupSlug);
    const itemPackIds = await deps.filterExistingPackIds(parsed.bundlePackIds);
    // Le groupe peut avoir été supprimé entre le paiement et le webhook :
    // les packs payés restent débloqués.
    if (itemPackIds.length === 0) return { error: "Lot introuvable." };
    return { packId: null, bundleGroupId: group?.id ?? null, itemPackIds };
  }
  const pack = await deps.findPackBySlug(parsed.packSlug);
  if (!pack) return { error: "Pack introuvable." };
  return { packId: pack.id };
}

export async function saveCheckoutPurchase(
  parsed: ParsedCheckoutSession,
  deps: CheckoutPurchaseDeps,
): Promise<{ created: boolean; purchaseId: string } | { error: string }> {
  const target = await resolvePurchaseTarget(parsed, deps);
  if ("error" in target) return target;
  let userId: string | null = null;
  if (parsed.userId) {
    const found = await deps.findUserById(parsed.userId);
    if (found) userId = found.id;
  }
  if (!userId) {
    const found = await deps.findUserByEmail(parsed.email);
    if (found) userId = found.id;
  }
  if (target.packId === null && deps.listOwnedPackIds) {
    // Lot : la liste figée au paiement exclut déjà les packs possédés. Si un pack a
    // été acheté seul entre-temps (autre onglet), on ne crée pas de droit en double.
    // Si tout est déjà possédé, on garde la liste payée pour tracer le paiement.
    const owned = new Set(await deps.listOwnedPackIds({ userId, email: parsed.email }));
    const remaining = target.itemPackIds.filter((id) => !owned.has(id));
    if (remaining.length > 0) target.itemPackIds = remaining;
  }
  const data: CheckoutPurchaseData = {
    stripeSessionId: parsed.stripeSessionId,
    packId: target.packId,
    email: parsed.email,
    userId,
    amountCents: parsed.amountCents,
  };
  if (target.packId === null) {
    data.bundleGroupId = target.bundleGroupId;
    data.itemPackIds = target.itemPackIds;
  }
  const created = await deps.createPurchase(data);
  if ("duplicateId" in created) return { created: false, purchaseId: created.duplicateId };
  return { created: true, purchaseId: created.id };
}

export function planPurchaseResend(purchaseCount: number): { message: string; send: boolean } {
  return { message: RESEND_PUBLIC_MESSAGE, send: purchaseCount > 0 };
}

// Titre d'un achat dans Mes achats, la page merci et l'e-mail.
export function purchaseTitle(input: {
  bundle: boolean;
  groupTitle: string | null;
  packs: readonly { title: string; level: string }[];
}): string {
  if (!input.bundle) {
    const pack = input.packs[0];
    return pack ? `${pack.title} (${pack.level})` : "Pack";
  }
  const title = input.groupTitle ?? input.packs[0]?.title ?? "Lot";
  return `${title} (${bundleLabel(input.packs.length)})`;
}

// ---------------------------------------------------------------------------
// Packs déjà achetés par une cliente connectée.
// ---------------------------------------------------------------------------

// Montant payé par pack possédé : le prix payé pour un pack acheté seul,
// null si le pack vient d'un lot (pas de prix par pack enregistré).
export type OwnedPacks = ReadonlyMap<string, number | null>;

export function ownedPacksFromPurchases(
  purchases: readonly {
    packId: string | null;
    amountCents: number;
    itemPackIds?: readonly string[];
  }[],
): Map<string, number | null> {
  const owned = new Map<string, number | null>();
  for (const purchase of purchases) {
    if (purchase.packId !== null) {
      // Acheté seul : on garde le montant payé (le plus élevé si acheté deux fois).
      const before = owned.get(purchase.packId) ?? null;
      owned.set(
        purchase.packId,
        before === null ? purchase.amountCents : Math.max(before, purchase.amountCents),
      );
    }
    for (const id of purchase.itemPackIds ?? []) {
      if (!owned.has(id)) owned.set(id, null);
    }
  }
  return owned;
}

export function ownsPack(owned: OwnedPacks | null | undefined, packId: string): boolean {
  return owned?.has(packId) ?? false;
}

// Montant minimum accepté par Stripe en euros (50 centimes).
export const STRIPE_MIN_AMOUNT_CENTS = 50;

export type BuyerBundlePrice =
  | { kind: "all-owned"; ownedPackIds: string[] }
  | {
      kind: "offer";
      // Prix à payer par cette cliente.
      priceCents: number;
      // Prix du lot affiché à tout le monde.
      originalCents: number;
      // Déduction pour les packs du groupe déjà possédés (0 si aucun).
      creditCents: number;
      ownedPackIds: string[];
      // Packs débloqués par ce paiement (figés dans metadata[bundle_pack_ids]).
      remainingPackIds: string[];
    };

// Prix du lot pour une cliente qui possède déjà une partie des packs du groupe :
// prix du lot moins ce qu'elle a déjà payé pour ces packs (montant payé si connu,
// sinon prix actuel du pack), sans dépasser la somme des prix actuels des packs
// restants, et jamais sous le minimum Stripe. Tout possédé : plus de lot proposé.
export function buyerBundlePrice(input: {
  bundlePriceCents: number;
  packs: readonly { id: string; priceCents: number | null }[];
  owned?: OwnedPacks | null;
}): BuyerBundlePrice {
  const owned = input.owned ?? new Map<string, number | null>();
  const ownedPacks = input.packs.filter((pack) => owned.has(pack.id));
  const remaining = input.packs.filter((pack) => !owned.has(pack.id));
  const ownedPackIds = ownedPacks.map((pack) => pack.id);
  if (remaining.length === 0) return { kind: "all-owned", ownedPackIds };

  let creditCents = 0;
  for (const pack of ownedPacks) {
    creditCents += owned.get(pack.id) ?? pack.priceCents ?? 0;
  }
  let priceCents = input.bundlePriceCents;
  if (ownedPacks.length > 0) {
    priceCents -= creditCents;
    if (remaining.every((pack) => pack.priceCents !== null)) {
      const separate = remaining.reduce((total, pack) => total + (pack.priceCents ?? 0), 0);
      priceCents = Math.min(priceCents, separate);
    }
    priceCents = Math.max(priceCents, STRIPE_MIN_AMOUNT_CENTS);
  }
  return {
    kind: "offer",
    priceCents,
    originalCents: input.bundlePriceCents,
    creditCents: Math.max(0, input.bundlePriceCents - priceCents),
    ownedPackIds,
    remainingPackIds: remaining.map((pack) => pack.id),
  };
}
