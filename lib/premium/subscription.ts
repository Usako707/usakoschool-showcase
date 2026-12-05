// Abonnement Premium individuel : 4,99 € par mois TTC, sans engagement.
// Les règles d'accès et le parsing des webhooks sont purs, pour les tests.

export const PREMIUM_AMOUNT_CENTS = 499;
export const PREMIUM_CURRENCY = "eur";
export const PREMIUM_INTERVAL = "month";
export const PREMIUM_PRODUCT_NAME = "Abonnement Premium UsakoSchool";
export const PREMIUM_PRODUCT_DESCRIPTION =
  "4,99 € par mois TTC, sans engagement, résiliable à tout moment.";
export const PREMIUM_METADATA_SOURCE = "usakoschool_premium";

export const PREMIUM_WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.payment_failed",
] as const;

export type PremiumStatus = string;

export type PremiumAccount = {
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  premiumStatus: PremiumStatus;
  premiumCurrentPeriodEnd: Date | null;
};

const ACTIVE_STATUSES = new Set(["active", "trialing"]);
const GRACE_STATUSES = new Set(["past_due", "canceled"]);

export function isPremium(user: PremiumAccount, now = new Date()): boolean {
  const status = user.premiumStatus;
  if (ACTIVE_STATUSES.has(status)) return true;
  if (status === "past_due") return true;
  if (GRACE_STATUSES.has(status) && user.premiumCurrentPeriodEnd) {
    return user.premiumCurrentPeriodEnd.getTime() > now.getTime();
  }
  return false;
}

export function premiumPriceId(): string | null {
  const value = process.env.STRIPE_PREMIUM_PRICE_ID?.trim() ?? "";
  return value || null;
}

export type PremiumCheckoutBodyInput = {
  siteUrl: string;
  userId: string;
  email: string;
  customerId?: string | null;
  priceId?: string | null;
};

// Corps x-www-form-urlencoded d'une session Checkout en mode abonnement.
// Si priceId est fourni (STRIPE_PREMIUM_PRICE_ID), on l'utilise.
// Sinon le tarif est décrit en ligne (price_data), sans objet Price préalable.
export function buildPremiumCheckoutBody(input: PremiumCheckoutBodyInput): URLSearchParams {
  const body = new URLSearchParams({
    mode: "subscription",
    success_url: `${input.siteUrl}/teacher/premium?abonnement=merci`,
    cancel_url: `${input.siteUrl}/teacher/premium?abonnement=annule`,
    locale: "fr",
    client_reference_id: input.userId,
    "metadata[source]": PREMIUM_METADATA_SOURCE,
    "metadata[user_id]": input.userId,
    "subscription_data[metadata][source]": PREMIUM_METADATA_SOURCE,
    "subscription_data[metadata][user_id]": input.userId,
    "line_items[0][quantity]": "1",
  });
  if (input.priceId) {
    body.set("line_items[0][price]", input.priceId);
  } else {
    body.set("line_items[0][price_data][currency]", PREMIUM_CURRENCY);
    body.set("line_items[0][price_data][unit_amount]", String(PREMIUM_AMOUNT_CENTS));
    body.set("line_items[0][price_data][recurring][interval]", PREMIUM_INTERVAL);
    body.set("line_items[0][price_data][product_data][name]", PREMIUM_PRODUCT_NAME);
    body.set("line_items[0][price_data][product_data][description]", PREMIUM_PRODUCT_DESCRIPTION);
  }
  const customerId = input.customerId?.trim() ?? "";
  if (customerId) {
    body.set("customer", customerId);
  } else {
    const email = input.email.trim().toLowerCase();
    if (email.includes("@")) body.set("customer_email", email);
  }
  return body;
}

export type ParsedPremiumEvent =
  | { ok: true; data: PremiumApplyInput }
  | { ok: false; error: string; ignore?: boolean };

export type PremiumApplyInput = {
  userId: string | null;
  customerId: string | null;
  subscriptionId: string | null;
  status: PremiumStatus;
  currentPeriodEnd: Date | null;
};

const STRIPE_CUSTOMER_ID = /^cus_[A-Za-z0-9]+$/;
const STRIPE_SUBSCRIPTION_ID = /^sub_[A-Za-z0-9]+$/;
const USER_ID = /^\d{1,19}$/;

function stripeId(value: unknown, pattern: RegExp): string | null {
  if (typeof value === "string" && pattern.test(value)) return value;
  if (value && typeof value === "object" && "id" in value) {
    const id = (value as { id?: unknown }).id;
    if (typeof id === "string" && pattern.test(id)) return id;
  }
  return null;
}

function userIdFrom(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return USER_ID.test(trimmed) ? trimmed : null;
}

function metadataRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function userIdFromMetadata(metadata: unknown, fallback?: unknown): string | null {
  const record = metadataRecord(metadata);
  return userIdFrom(record.user_id) ?? userIdFrom(fallback);
}

function unixToDate(value: unknown): Date | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return new Date(value * 1000);
  }
  if (typeof value === "string" && /^\d+$/.test(value)) {
    const seconds = Number(value);
    if (Number.isFinite(seconds) && seconds > 0) return new Date(seconds * 1000);
  }
  return null;
}

// Stripe a déplacé current_period_end vers les lignes d'abonnement sur les
// API récentes : on lit les deux emplacements.
export function periodEndFromSubscription(subscription: Record<string, unknown>): Date | null {
  const direct = unixToDate(subscription.current_period_end);
  if (direct) return direct;
  const items = subscription.items as { data?: unknown } | undefined;
  const first = Array.isArray(items?.data)
    ? (items.data[0] as Record<string, unknown> | undefined)
    : undefined;
  if (!first) return null;
  const nested = first.current_period as { end?: unknown } | undefined;
  return unixToDate(nested?.end) ?? unixToDate(first.current_period_end);
}

function livemodeMatches(
  livemode: unknown,
  object: Record<string, unknown>,
  expectLive: boolean,
): boolean {
  if (livemode !== expectLive) return false;
  if (object.livemode !== undefined && object.livemode !== expectLive) return false;
  return true;
}

export function isPremiumWebhookEvent(eventType: string, object: Record<string, unknown>): boolean {
  if (
    eventType === "customer.subscription.updated" ||
    eventType === "customer.subscription.deleted"
  ) {
    return true;
  }
  if (eventType === "invoice.payment_failed") {
    return Boolean(stripeId(object.subscription, STRIPE_SUBSCRIPTION_ID));
  }
  if (eventType === "checkout.session.completed") {
    const metadata = metadataRecord(object.metadata);
    return object.mode === "subscription" || metadata.source === PREMIUM_METADATA_SOURCE;
  }
  return false;
}

export function parsePremiumWebhookEvent(
  eventType: string,
  object: Record<string, unknown>,
  livemode: unknown,
  expectLive: boolean,
): ParsedPremiumEvent {
  if (!isPremiumWebhookEvent(eventType, object)) {
    return { ok: false, error: "Événement ignoré.", ignore: true };
  }
  if (!livemodeMatches(livemode, object, expectLive)) {
    return { ok: false, error: "Mode Stripe inattendu." };
  }

  if (eventType === "checkout.session.completed") {
    return parseCheckoutCompleted(object);
  }
  if (
    eventType === "customer.subscription.updated" ||
    eventType === "customer.subscription.deleted"
  ) {
    return parseSubscriptionObject(object, eventType === "customer.subscription.deleted");
  }
  return parseInvoicePaymentFailed(object);
}

function parseCheckoutCompleted(session: Record<string, unknown>): ParsedPremiumEvent {
  if (
    session.payment_status &&
    session.payment_status !== "paid" &&
    session.payment_status !== "no_payment_required"
  ) {
    return { ok: false, error: "Paiement non confirmé.", ignore: true };
  }
  const subscription = asRecord(session.subscription) ?? {};
  const subscriptionId =
    stripeId(session.subscription, STRIPE_SUBSCRIPTION_ID) ??
    stripeId(subscription.id, STRIPE_SUBSCRIPTION_ID);
  const customerId =
    stripeId(session.customer, STRIPE_CUSTOMER_ID) ??
    stripeId(asRecord(session.customer)?.id, STRIPE_CUSTOMER_ID);
  if (!subscriptionId) return { ok: false, error: "Abonnement manquant dans la session." };
  if (!customerId) return { ok: false, error: "Client Stripe manquant dans la session." };
  const status = (typeof subscription.status === "string" && subscription.status) || "active";
  return {
    ok: true,
    data: {
      userId:
        userIdFromMetadata(session.metadata, session.client_reference_id) ??
        userIdFromMetadata(subscription.metadata),
      customerId,
      subscriptionId,
      status,
      currentPeriodEnd: periodEndFromSubscription(subscription),
    },
  };
}

function parseSubscriptionObject(
  subscription: Record<string, unknown>,
  deleted: boolean,
): ParsedPremiumEvent {
  const subscriptionId = stripeId(subscription.id, STRIPE_SUBSCRIPTION_ID);
  const customerId = stripeId(subscription.customer, STRIPE_CUSTOMER_ID);
  if (!subscriptionId) return { ok: false, error: "Abonnement Stripe inconnu." };
  if (!customerId) return { ok: false, error: "Client Stripe manquant." };
  const rawStatus = typeof subscription.status === "string" ? subscription.status : "";
  const status = deleted ? "canceled" : rawStatus || "canceled";
  return {
    ok: true,
    data: {
      userId: userIdFromMetadata(subscription.metadata),
      customerId,
      subscriptionId,
      status,
      currentPeriodEnd: periodEndFromSubscription(subscription),
    },
  };
}

function parseInvoicePaymentFailed(invoice: Record<string, unknown>): ParsedPremiumEvent {
  const subscriptionId = stripeId(invoice.subscription, STRIPE_SUBSCRIPTION_ID);
  const customerId = stripeId(invoice.customer, STRIPE_CUSTOMER_ID);
  if (!subscriptionId) return { ok: false, error: "Facture hors abonnement.", ignore: true };
  if (!customerId) return { ok: false, error: "Client Stripe manquant." };
  const subscription = asRecord(invoice.subscription) ?? {};
  return {
    ok: true,
    data: {
      userId: userIdFromMetadata(invoice.metadata) ?? userIdFromMetadata(subscription.metadata),
      customerId,
      subscriptionId,
      status: "past_due",
      currentPeriodEnd: periodEndFromSubscription(subscription) ?? unixToDate(invoice.period_end),
    },
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

// Fusionne l'événement avec l'état déjà stocké, sans effacer un identifiant connu.
export function nextPremiumAccount(
  current: PremiumAccount | null,
  event: PremiumApplyInput,
): PremiumAccount {
  return {
    stripeCustomerId: event.customerId || current?.stripeCustomerId || null,
    stripeSubscriptionId: event.subscriptionId || current?.stripeSubscriptionId || null,
    premiumStatus: event.status || current?.premiumStatus || "inactive",
    premiumCurrentPeriodEnd: event.currentPeriodEnd ?? current?.premiumCurrentPeriodEnd ?? null,
  };
}
