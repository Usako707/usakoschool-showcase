import { periodEndFromSubscription } from "@/lib/premium/subscription";

// Offre d'abonnement de groupe "École" : tarif par siège enseignant, facturation mensuelle.
// Aucun objet Product/Price n'est créé d'avance dans Stripe si STRIPE_PRICE_SCHOOL_SEAT
// n'est pas défini : Checkout utilise alors un tarif en ligne (price_data).

export const SCHOOL_SEAT_AMOUNT_CENTS = 399;
export const SCHOOL_CURRENCY = "eur";
export const SCHOOL_INTERVAL = "month";
export const SCHOOL_PRODUCT_NAME = "Abonnement École UsakoSchool (par siège)";
export const SCHOOL_PRODUCT_DESCRIPTION =
  "3,99 € par mois TTC par siège enseignant, sans engagement, gestion de l'équipe incluse.";
export const SCHOOL_METADATA_SOURCE = "usakoschool_school";

export const MIN_SCHOOL_SEATS_WITHOUT_OWNER_PLACE = 1;
export const MIN_SCHOOL_SEATS_WITH_OWNER_PLACE = 2;
// Plancher absolu (référente sans place). Si elle prend une place, le minimum passe à 2.
export const MIN_SCHOOL_SEATS = MIN_SCHOOL_SEATS_WITHOUT_OWNER_PLACE;
export const MAX_SCHOOL_SEATS = 100;

export function minSchoolSeats(ownerTakesSeat: boolean): number {
  return ownerTakesSeat ? MIN_SCHOOL_SEATS_WITH_OWNER_PLACE : MIN_SCHOOL_SEATS_WITHOUT_OWNER_PLACE;
}

// Case cochée par défaut : une valeur absente ou inconnue compte comme vrai.
export function parseOwnerTakesSeat(value: unknown): boolean {
  if (value === false || value === 0 || value === "0" || value === "false") return false;
  if (value === true || value === 1 || value === "1" || value === "true") return true;
  return true;
}

export type SchoolStatus = string;

export type SchoolSubscriptionState = {
  id: string;
  ownerUserId: string;
  schoolName: string;
  seatCount: number;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  stripeSubscriptionItemId: string | null;
  status: SchoolStatus;
  currentPeriodEnd: Date | null;
};

const ACTIVE_STATUSES = new Set(["active", "trialing"]);
const GRACE_STATUSES = new Set(["past_due", "canceled"]);

export function canUseSchoolSubscription(role: string): boolean {
  return role === "teacher" || role === "admin";
}

export function isSchoolSubscriptionActive(
  school: Pick<SchoolSubscriptionState, "status" | "currentPeriodEnd">,
  now = new Date(),
): boolean {
  const status = school.status;
  if (ACTIVE_STATUSES.has(status)) return true;
  if (status === "past_due") return true;
  if (GRACE_STATUSES.has(status) && school.currentPeriodEnd) {
    return school.currentPeriodEnd.getTime() > now.getTime();
  }
  return false;
}

export function schoolSeatPriceId(): string | null {
  const value = process.env.STRIPE_PRICE_SCHOOL_SEAT?.trim() ?? "";
  return value || null;
}

export function normalizeSchoolName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (trimmed.length < 2 || trimmed.length > 160) return null;
  return trimmed;
}

export function countOccupiedSeats(members: readonly { status: string }[]): number {
  return members.filter((member) => member.status === "active" || member.status === "pending").length;
}

export function validateSeatCount(
  rawSeatCount: unknown,
  occupiedSeats = 0,
  ownerTakesSeat = true,
): { ok: true; seatCount: number } | { ok: false; error: string } {
  const value = typeof rawSeatCount === "string" ? Number(rawSeatCount) : rawSeatCount;
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return { ok: false, error: "Indique un nombre entier de sièges." };
  }
  const minimum = minSchoolSeats(ownerTakesSeat);
  if (value < minimum) {
    return {
      ok: false,
      error: ownerTakesSeat
        ? `Si tu utilises une place, l'offre École commence à ${minimum} sièges (la tienne et au moins une collègue).`
        : `L'offre École commence à ${minimum} siège minimum.`,
    };
  }
  if (value > MAX_SCHOOL_SEATS) {
    return {
      ok: false,
      error: `Le nombre maximum en ligne est de ${MAX_SCHOOL_SEATS} sièges.`,
    };
  }
  if (value < occupiedSeats) {
    return {
      ok: false,
      error: `Tu as déjà ${occupiedSeats} sièges occupés ou en attente. Retire d'abord un membre ou annule une invitation avant de réduire.`,
    };
  }
  return { ok: true, seatCount: value };
}

export type SchoolCheckoutBodyInput = {
  siteUrl: string;
  schoolId: string;
  ownerUserId: string;
  schoolName: string;
  seatCount: number;
  email: string;
  customerId?: string | null;
  priceId?: string | null;
};

export function buildSchoolCheckoutBody(input: SchoolCheckoutBodyInput): URLSearchParams {
  const body = new URLSearchParams({
    mode: "subscription",
    success_url: `${input.siteUrl}/teacher/ecole?abonnement=merci`,
    cancel_url: `${input.siteUrl}/teacher/ecole?abonnement=annule`,
    locale: "fr",
    client_reference_id: input.ownerUserId,
    "metadata[source]": SCHOOL_METADATA_SOURCE,
    "metadata[school_id]": input.schoolId,
    "metadata[owner_user_id]": input.ownerUserId,
    "subscription_data[metadata][source]": SCHOOL_METADATA_SOURCE,
    "subscription_data[metadata][school_id]": input.schoolId,
    "subscription_data[metadata][owner_user_id]": input.ownerUserId,
    "subscription_data[metadata][school_name]": input.schoolName.slice(0, 160),
    "line_items[0][quantity]": String(input.seatCount),
  });
  if (input.priceId) {
    body.set("line_items[0][price]", input.priceId);
  } else {
    body.set("line_items[0][price_data][currency]", SCHOOL_CURRENCY);
    body.set("line_items[0][price_data][unit_amount]", String(SCHOOL_SEAT_AMOUNT_CENTS));
    body.set("line_items[0][price_data][recurring][interval]", SCHOOL_INTERVAL);
    body.set("line_items[0][price_data][product_data][name]", SCHOOL_PRODUCT_NAME);
    body.set("line_items[0][price_data][product_data][description]", SCHOOL_PRODUCT_DESCRIPTION);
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

export type SchoolApplyInput = {
  schoolId: string | null;
  ownerUserId: string | null;
  customerId: string | null;
  subscriptionId: string | null;
  subscriptionItemId: string | null;
  seatCount: number | null;
  status: SchoolStatus;
  currentPeriodEnd: Date | null;
};

export type ParsedSchoolEvent =
  | { ok: true; data: SchoolApplyInput }
  | { ok: false; error: string; ignore?: boolean };

const STRIPE_CUSTOMER_ID = /^cus_[A-Za-z0-9]+$/;
const STRIPE_SUBSCRIPTION_ID = /^sub_[A-Za-z0-9]+$/;
const STRIPE_SUBSCRIPTION_ITEM_ID = /^si_[A-Za-z0-9]+$/;
const NUMERIC_ID = /^\d{1,19}$/;

function stripeId(value: unknown, pattern: RegExp): string | null {
  if (typeof value === "string" && pattern.test(value)) return value;
  if (value && typeof value === "object" && "id" in value) {
    const id = (value as { id?: unknown }).id;
    if (typeof id === "string" && pattern.test(id)) return id;
  }
  return null;
}

function numericIdFrom(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return NUMERIC_ID.test(trimmed) ? trimmed : null;
}

function metadataRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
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

function livemodeMatches(
  livemode: unknown,
  object: Record<string, unknown>,
  expectLive: boolean,
): boolean {
  if (livemode !== expectLive) return false;
  if (object.livemode !== undefined && object.livemode !== expectLive) return false;
  return true;
}

function subscriptionItemDetails(subscription: Record<string, unknown>): {
  itemId: string | null;
  seatCount: number | null;
} {
  const items = subscription.items as { data?: unknown } | undefined;
  const first = Array.isArray(items?.data)
    ? (items.data[0] as Record<string, unknown> | undefined)
    : undefined;
  if (!first) return { itemId: null, seatCount: null };
  const itemId = stripeId(first.id, STRIPE_SUBSCRIPTION_ITEM_ID);
  const rawQty = first.quantity;
  const seatCount =
    typeof rawQty === "number" && Number.isInteger(rawQty) && rawQty >= 1
      ? rawQty
      : null;
  return { itemId, seatCount };
}

export function extractSchoolSubscriptionId(
  eventType: string,
  object: Record<string, unknown>,
): string | null {
  if (
    eventType === "customer.subscription.updated" ||
    eventType === "customer.subscription.deleted"
  ) {
    return stripeId(object.id, STRIPE_SUBSCRIPTION_ID);
  }
  if (eventType === "invoice.payment_failed" || eventType === "checkout.session.completed") {
    return stripeId(object.subscription, STRIPE_SUBSCRIPTION_ID);
  }
  return null;
}

export function isExplicitSchoolWebhookEvent(
  eventType: string,
  object: Record<string, unknown>,
): boolean {
  const metadata = metadataRecord(object.metadata);
  if (metadata.source === SCHOOL_METADATA_SOURCE || Boolean(numericIdFrom(metadata.school_id))) {
    return (
      eventType === "checkout.session.completed" ||
      eventType === "customer.subscription.updated" ||
      eventType === "customer.subscription.deleted" ||
      eventType === "invoice.payment_failed"
    );
  }
  if (eventType === "invoice.payment_failed") {
    const sub = asRecord(object.subscription);
    const subMeta = metadataRecord(sub?.metadata);
    const parentMeta = metadataRecord(asRecord(object.parent)?.subscription_details);
    const nestedMeta = metadataRecord(parentMeta.metadata);
    return (
      subMeta.source === SCHOOL_METADATA_SOURCE ||
      nestedMeta.source === SCHOOL_METADATA_SOURCE ||
      Boolean(numericIdFrom(subMeta.school_id)) ||
      Boolean(numericIdFrom(nestedMeta.school_id))
    );
  }
  return false;
}

export function parseSchoolWebhookEvent(
  eventType: string,
  object: Record<string, unknown>,
  livemode: unknown,
  expectLive: boolean,
): ParsedSchoolEvent {
  if (
    eventType !== "checkout.session.completed" &&
    eventType !== "customer.subscription.updated" &&
    eventType !== "customer.subscription.deleted" &&
    eventType !== "invoice.payment_failed"
  ) {
    return { ok: false, error: "Événement ignoré.", ignore: true };
  }
  if (!livemodeMatches(livemode, object, expectLive)) {
    return { ok: false, error: "Mode Stripe inattendu." };
  }

  if (eventType === "checkout.session.completed") {
    if (!isExplicitSchoolWebhookEvent(eventType, object)) {
      return { ok: false, error: "Événement ignoré.", ignore: true };
    }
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

function parseCheckoutCompleted(session: Record<string, unknown>): ParsedSchoolEvent {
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

  const sessionMeta = metadataRecord(session.metadata);
  const subMeta = metadataRecord(subscription.metadata);
  const { itemId, seatCount } = subscriptionItemDetails(subscription);
  const status = (typeof subscription.status === "string" && subscription.status) || "active";

  return {
    ok: true,
    data: {
      schoolId: numericIdFrom(sessionMeta.school_id) ?? numericIdFrom(subMeta.school_id),
      ownerUserId:
        numericIdFrom(sessionMeta.owner_user_id) ??
        numericIdFrom(session.client_reference_id) ??
        numericIdFrom(subMeta.owner_user_id),
      customerId,
      subscriptionId,
      subscriptionItemId: itemId,
      seatCount,
      status,
      currentPeriodEnd: periodEndFromSubscription(subscription),
    },
  };
}

function parseSubscriptionObject(
  subscription: Record<string, unknown>,
  deleted: boolean,
): ParsedSchoolEvent {
  const subscriptionId = stripeId(subscription.id, STRIPE_SUBSCRIPTION_ID);
  const customerId = stripeId(subscription.customer, STRIPE_CUSTOMER_ID);
  if (!subscriptionId) return { ok: false, error: "Abonnement Stripe inconnu." };
  if (!customerId) return { ok: false, error: "Client Stripe manquant." };
  const meta = metadataRecord(subscription.metadata);
  const rawStatus = typeof subscription.status === "string" ? subscription.status : "";
  const status = deleted ? "canceled" : rawStatus || "canceled";
  const { itemId, seatCount } = subscriptionItemDetails(subscription);

  return {
    ok: true,
    data: {
      schoolId: numericIdFrom(meta.school_id),
      ownerUserId: numericIdFrom(meta.owner_user_id),
      customerId,
      subscriptionId,
      subscriptionItemId: itemId,
      seatCount,
      status,
      currentPeriodEnd: periodEndFromSubscription(subscription),
    },
  };
}

function parseInvoicePaymentFailed(invoice: Record<string, unknown>): ParsedSchoolEvent {
  const subscriptionId = stripeId(invoice.subscription, STRIPE_SUBSCRIPTION_ID);
  const customerId = stripeId(invoice.customer, STRIPE_CUSTOMER_ID);
  if (!subscriptionId) return { ok: false, error: "Facture hors abonnement.", ignore: true };
  if (!customerId) return { ok: false, error: "Client Stripe manquant." };
  const subscription = asRecord(invoice.subscription) ?? {};
  const invMeta = metadataRecord(invoice.metadata);
  const subMeta = metadataRecord(subscription.metadata);

  return {
    ok: true,
    data: {
      schoolId: numericIdFrom(invMeta.school_id) ?? numericIdFrom(subMeta.school_id),
      ownerUserId: numericIdFrom(invMeta.owner_user_id) ?? numericIdFrom(subMeta.owner_user_id),
      customerId,
      subscriptionId,
      subscriptionItemId: null,
      seatCount: null,
      status: "past_due",
      currentPeriodEnd: periodEndFromSubscription(subscription) ?? unixToDate(invoice.period_end),
    },
  };
}

export function nextSchoolSubscriptionState(
  current: Pick<
    SchoolSubscriptionState,
    | "stripeCustomerId"
    | "stripeSubscriptionId"
    | "stripeSubscriptionItemId"
    | "seatCount"
    | "status"
    | "currentPeriodEnd"
  >,
  event: SchoolApplyInput,
) {
  return {
    stripeCustomerId: event.customerId || current.stripeCustomerId || null,
    stripeSubscriptionId: event.subscriptionId || current.stripeSubscriptionId || null,
    stripeSubscriptionItemId:
      event.subscriptionItemId || current.stripeSubscriptionItemId || null,
    seatCount: event.seatCount ?? current.seatCount,
    status: event.status || current.status || "inactive",
    currentPeriodEnd: event.currentPeriodEnd ?? current.currentPeriodEnd ?? null,
  };
}
