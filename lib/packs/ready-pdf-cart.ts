import {
  EMBEDDED_PAYMENT_SOURCE,
  formatBundlePackIds,
  isPurchaseEmail,
  normalizePurchaseEmail,
  parseBundlePackIds,
  STRIPE_PAYMENT_INTENT_ID,
  STRIPE_SESSION_ID,
  type ParsedCheckoutSession,
} from "@/lib/packs/ready-pdf-purchases";

// Panier des PDF prêts à imprimer : logique pure (sans Prisma), testable.
// Le navigateur ne garde que des références (slug du pack ou du groupe) :
// les prix sont toujours recalculés par le serveur.

import {
  cartItemKey,
  MAX_CART_ITEMS,
  parseCartItems,
  type CartItemInput,
} from "@/lib/packs/ready-pdf-cart-items";

export { cartItemKey, MAX_CART_ITEMS, parseCartItems, type CartItemInput };
const SLUG = /^[a-z0-9][a-z0-9-]{0,120}$/;

// Ligne du panier une fois résolue par le serveur.
export type CartLine = {
  key: string;
  kind: "pack" | "lot";
  // Pack seul : slug et identifiant du pack. Lot : slug du groupe et packs compris.
  slug: string;
  packIds: string[];
  title: string;
  description: string;
  levels: string[];
  amountCents: number;
  // Prix avant déduction des packs déjà achetés (lot seulement).
  fullPriceCents: number | null;
};

export type CartNote = {
  key: string;
  reason: "deja" | "indisponible" | "dans-le-lot";
  message: string;
};

// Un lot et un pack du même groupe dans le panier : le pack est déjà compris
// dans le lot (son prix fait partie du prix du lot), on le retire pour ne pas
// le faire payer deux fois.
export function combineCartLines(lines: readonly CartLine[]): {
  lines: CartLine[];
  notes: CartNote[];
} {
  const inLots = new Map<string, CartLine>();
  for (const line of lines) {
    if (line.kind !== "lot") continue;
    for (const id of line.packIds) if (!inLots.has(id)) inLots.set(id, line);
  }
  const kept: CartLine[] = [];
  const notes: CartNote[] = [];
  for (const line of lines) {
    const lot = line.kind === "pack" ? inLots.get(line.packIds[0] ?? "") : undefined;
    if (lot) {
      notes.push({
        key: line.key,
        reason: "dans-le-lot",
        message: `${line.title} est déjà compris dans ${lot.title} : on l'a retiré pour que tu ne le paies pas deux fois.`,
      });
      continue;
    }
    kept.push(line);
  }
  return { lines: kept, notes };
}

export function cartTotalCents(lines: readonly CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.amountCents, 0);
}

// Metadata Stripe d'un paiement de panier (PaymentIntent ou session Checkout).
// cart_count : nombre de lignes. line_N : "pack|slug|montant" ou "lot|groupe|ids|montant".
// 50 clés et 500 caractères par valeur au plus côté Stripe : 20 lignes maximum.
export function encodeCartMetadata(lines: readonly CartLine[]): Record<string, string> {
  const metadata: Record<string, string> = { cart_count: String(lines.length) };
  lines.forEach((line, index) => {
    metadata[`line_${index}`] =
      line.kind === "pack"
        ? `pack|${line.slug}|${line.amountCents}`
        : `lot|${line.slug}|${formatBundlePackIds(line.packIds)}|${line.amountCents}`;
  });
  return metadata;
}

export function isCartMetadata(metadata: unknown): boolean {
  return (
    !!metadata &&
    typeof metadata === "object" &&
    typeof (metadata as { cart_count?: unknown }).cart_count === "string"
  );
}

// Un paiement de panier devient un achat par ligne, chacun avec son propre
// identifiant "<paiement>:<N>" (unique en base) : un webhook rejoué ne crée rien
// en double, et chaque achat garde son montant pour Mes achats.
export function parseCartPayment(input: {
  reference: string;
  metadata: Record<string, unknown>;
  amountCents: unknown;
  email: unknown;
  userId: unknown;
}): { ok: true; data: ParsedCheckoutSession[] } | { ok: false; error: string } {
  const count = Number(input.metadata.cart_count);
  if (!Number.isInteger(count) || count < 1 || count > MAX_CART_ITEMS) {
    return { ok: false, error: "Panier invalide." };
  }
  const rawEmail = typeof input.email === "string" ? input.email : "";
  if (!isPurchaseEmail(rawEmail)) return { ok: false, error: "E-mail manquant dans le paiement." };
  const email = normalizePurchaseEmail(rawEmail);
  const rawUser = typeof input.userId === "string" ? input.userId : "";
  const userId = /^\d{1,19}$/.test(rawUser) ? rawUser : null;

  const data: ParsedCheckoutSession[] = [];
  let sum = 0;
  for (let index = 0; index < count; index += 1) {
    const raw = input.metadata[`line_${index}`];
    if (typeof raw !== "string") return { ok: false, error: "Ligne du panier manquante." };
    const parts = raw.split("|");
    const amount = Number(parts[parts.length - 1]);
    if (!Number.isInteger(amount) || amount < 0 || amount > 1_000_000) {
      return { ok: false, error: "Montant invalide." };
    }
    sum += amount;
    const stripeSessionId = `${input.reference}:${index}`;
    if (parts[0] === "pack" && parts.length === 3 && SLUG.test(parts[1])) {
      data.push({ stripeSessionId, packSlug: parts[1], email, userId, amountCents: amount });
    } else if (parts[0] === "lot" && parts.length === 4 && SLUG.test(parts[1])) {
      const bundlePackIds = parseBundlePackIds(parts[2]);
      if (!bundlePackIds) return { ok: false, error: "Packs du lot manquants." };
      data.push({
        stripeSessionId,
        packSlug: "",
        groupSlug: parts[1],
        bundlePackIds,
        email,
        userId,
        amountCents: amount,
      });
    } else {
      return { ok: false, error: "Ligne du panier invalide." };
    }
  }
  if (sum !== input.amountCents) return { ok: false, error: "Montant du panier incohérent." };
  return { ok: true, data };
}

// Identifiant d'achat d'une ligne de panier, rattaché à son paiement.
export function isCartPurchaseOf(stripeSessionId: string, reference: string): boolean {
  return stripeSessionId === reference || stripeSessionId.startsWith(`${reference}:`);
}

type CartWebhookResult =
  | { ok: true; data: ParsedCheckoutSession[] }
  | { ok: false; error: string; ignore?: boolean };

// Webhook d'un paiement de panier : payment_intent.succeeded (formulaire intégré)
// ou checkout.session.completed (page Stripe Checkout). Le mode de l'événement
// doit correspondre a celui de la clé secrète, sur les deux chemins.
export function parseCartWebhookEvent(
  eventType: string,
  object: Record<string, unknown>,
  livemode: unknown,
  expectLive: boolean,
): CartWebhookResult {
  const metadata = (object.metadata ?? {}) as Record<string, unknown>;
  if (!isCartMetadata(metadata)) return { ok: false, error: "Pas un panier.", ignore: true };
  const id = typeof object.id === "string" ? object.id : "";

  if (eventType === "payment_intent.succeeded") {
    if (metadata.source !== EMBEDDED_PAYMENT_SOURCE) {
      return { ok: false, error: "Paiement hors formulaire intégré.", ignore: true };
    }
    if (
      livemode !== expectLive ||
      (object.livemode !== undefined && object.livemode !== expectLive)
    ) {
      return { ok: false, error: "Mode Stripe inattendu." };
    }
    if (!STRIPE_PAYMENT_INTENT_ID.test(id)) return { ok: false, error: "Paiement Stripe inconnu." };
    if (object.status !== "succeeded") {
      return { ok: false, error: "Paiement non confirmé.", ignore: true };
    }
    if (typeof object.currency === "string" && object.currency.toLowerCase() !== "eur") {
      return { ok: false, error: "Devise inattendue." };
    }
    return parseCartPayment({
      reference: id,
      metadata,
      amountCents: object.amount_received,
      email:
        (typeof metadata.email === "string" && metadata.email) ||
        (typeof object.receipt_email === "string" && object.receipt_email) ||
        "",
      userId: metadata.user_id,
    });
  }

  if (eventType === "checkout.session.completed") {
    if (
      livemode !== expectLive ||
      (object.livemode !== undefined && object.livemode !== expectLive)
    ) {
      return { ok: false, error: "Mode Stripe inattendu." };
    }
    if (!STRIPE_SESSION_ID.test(id)) return { ok: false, error: "Session Stripe inconnue." };
    if (object.payment_status && object.payment_status !== "paid") {
      return { ok: false, error: "Paiement non confirmé.", ignore: true };
    }
    const details = (object.customer_details ?? {}) as { email?: unknown };
    return parseCartPayment({
      reference: id,
      metadata,
      amountCents: object.amount_total,
      email:
        (typeof details.email === "string" && details.email) ||
        (typeof object.customer_email === "string" && object.customer_email) ||
        "",
      userId: object.client_reference_id,
    });
  }

  return { ok: false, error: "Événement ignoré.", ignore: true };
}
