import { createHmac, timingSafeEqual } from "node:crypto";

// Stripe Checkout, en mode test ou en mode reel.
// La clé vient de STRIPE_SECRET_KEY et n'est jamais affichée ni écrite dans les logs.
// C'est elle, et elle seule, qui décide du mode : la clé publique et les événements
// renvoyés par Stripe doivent tous être cohérents avec ce mode, sinon ils sont refusés.
// Une clé restreinte (rk_test_, rk_live_) est acceptée comme la clé secrète standard
// (sk_test_, sk_live_) : elle limite ce que la clé peut faire si elle fuit.

export type StripeMode = "test" | "live";

export function stripeMode(): StripeMode | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (key?.startsWith("sk_test_") || key?.startsWith("rk_test_")) return "test";
  if (key?.startsWith("sk_live_") || key?.startsWith("rk_live_")) return "live";
  return null;
}

// Valeur attendue du champ livemode que Stripe pose sur chaque paiement et sur
// chaque événement de webhook. Un écart veut dire que la clé et l'événement ne
// viennent pas du même monde, et l'achat est refusé.
export function expectedLivemode(): boolean {
  return stripeMode() === "live";
}

export function stripeSecretKey(): string | null {
  if (stripeMode() === null) return null;
  return process.env.STRIPE_SECRET_KEY?.trim() ?? null;
}

// Interrupteur général des nouveaux paiements. Éteint par défaut : tant que
// PAYMENTS_ENABLED n'est pas "1" (ou "true"), aucun achat ni abonnement ne peut
// démarrer. Les boutons passent sur « Bientôt disponible » et les routes de
// paiement répondent proprement. Les clés Stripe ne sont ni lues ni modifiées.
// Lu à chaque appel : changer .env puis redémarrer suffit, sans nouveau build.
export function arePaymentsEnabled(): boolean {
  const flag = process.env.PAYMENTS_ENABLED?.trim().toLowerCase();
  return flag === "1" || flag === "true";
}

// Clé Stripe valide présente, indépendamment de l'interrupteur. Sert à ce qui ne
// démarre aucun paiement : gérer ou résilier un abonnement existant, lister les
// factures, arrêter un abonnement à la suppression du compte.
export function isStripeConfigured(): boolean {
  return stripeSecretKey() !== null;
}

// Nouveaux paiements possibles : interrupteur allumé et clé Stripe valide.
export function isStripeCheckoutEnabled(): boolean {
  return arePaymentsEnabled() && isStripeConfigured();
}

// Clé publique du formulaire de carte intégré (Payment Element).
// Elle doit être du même mode que la clé secrète. Mélanger les deux afficherait
// un formulaire de test au-dessus d'un encaissement réel, ou l'inverse : le
// mélange est donc refusé, et le site retombe sur la page Stripe Checkout.
export function stripePublishableKey(): string | null {
  const mode = stripeMode();
  if (!mode) return null;
  const key = process.env.STRIPE_PUBLISHABLE_KEY?.trim();
  if (!key) return null;
  return key.startsWith(mode === "live" ? "pk_live_" : "pk_test_") ? key : null;
}

export function isStripeEmbeddedPaymentEnabled(): boolean {
  return isStripeCheckoutEnabled() && stripePublishableKey() !== null;
}

export type CheckoutItem = {
  // Pack acheté seul (metadata[pack_slug]).
  slug?: string;
  // Lot de tous les niveaux : groupe et packs compris (metadata[group_slug], [bundle_pack_ids]).
  groupSlug?: string;
  bundlePackIds?: string;
  name: string;
  description: string;
  amountCents: number;
  // Prefill Stripe with the account email when the buyer is logged in.
  customerEmail?: string | null;
  // Stripe client_reference_id : identifiant du compte, si connecté.
  clientReferenceId?: string | null;
};

export async function createCheckoutSession(item: CheckoutItem, siteUrl: string): Promise<string> {
  const key = stripeSecretKey();
  if (!key) throw new Error("Stripe non configuré");

  const body = new URLSearchParams({
    mode: "payment",
    success_url: `${siteUrl}/packs?achat=merci&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${siteUrl}/packs?achat=annule`,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "eur",
    "line_items[0][price_data][unit_amount]": String(item.amountCents),
    "line_items[0][price_data][product_data][name]": item.name,
    "line_items[0][price_data][product_data][description]": item.description,
    locale: "fr",
  });
  if (item.groupSlug && item.bundlePackIds) {
    body.set("metadata[group_slug]", item.groupSlug);
    body.set("metadata[bundle_pack_ids]", item.bundlePackIds);
  } else {
    body.set("metadata[pack_slug]", item.slug ?? "");
  }
  const email = item.customerEmail?.trim().toLowerCase() ?? "";
  if (email && email.includes("@")) body.set("customer_email", email);
  const ref = item.clientReferenceId?.trim() ?? "";
  if (ref) body.set("client_reference_id", ref);

  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });

  const data = (await response.json()) as { url?: string; error?: { message?: string } };
  if (!response.ok || !data.url) {
    throw new Error(`Stripe a refusé la session (${response.status})`);
  }
  return data.url;
}

export function stripeWebhookSecret(): string | null {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  return secret || null;
}

// Vérifie l'en-tête Stripe-Signature (t, v1) sur le corps brut.
// Rejette une signature trop ancienne (5 minutes) pour limiter les rejeux.
export function verifyStripeWebhookSignature(
  rawBody: string,
  header: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = 300,
): boolean {
  const parts = Object.fromEntries(
    header.split(",").map((item) => {
      const sep = item.indexOf("=");
      return sep === -1 ? ["", ""] : [item.slice(0, sep).trim(), item.slice(sep + 1).trim()];
    }),
  );
  const timestamp = Number(parts.t);
  if (!Number.isFinite(timestamp) || Math.abs(nowSeconds - timestamp) > toleranceSeconds)
    return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  const signatures = header
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.startsWith("v1="))
    .map((item) => item.slice(3));
  const expectedBuf = Buffer.from(expected, "utf8");
  return signatures.some((signature) => {
    const given = Buffer.from(signature, "utf8");
    return given.length === expectedBuf.length && timingSafeEqual(given, expectedBuf);
  });
}

export function stripeSignatureHeader(rawBody: string, secret: string, timestamp: number): string {
  const v1 = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  return `t=${timestamp},v1=${v1}`;
}

// PaymentIntent du formulaire de carte intégré.
// Le montant et les packs viennent du serveur, jamais du navigateur.
// metadata[source] permet au webhook de reconnaître nos paiements.
export async function createPaymentIntent(
  item: CheckoutItem & { email: string },
  idempotencyKey: string,
): Promise<{ id: string; clientSecret: string }> {
  const key = stripeSecretKey();
  if (!key) throw new Error("Stripe non configuré");

  const body = new URLSearchParams({
    amount: String(item.amountCents),
    currency: "eur",
    // Carte uniquement, comme allowedPaymentMethodTypes côté formulaire
    // (payment_method_types n'est plus accepté par Stripe).
    "allowed_payment_method_types[0]": "card",
    description: item.name,
    receipt_email: item.email,
    "metadata[source]": "usakoschool_embedded",
    "metadata[email]": item.email,
    "metadata[item_name]": item.name.slice(0, 450),
  });
  if (item.groupSlug && item.bundlePackIds) {
    body.set("metadata[group_slug]", item.groupSlug);
    body.set("metadata[bundle_pack_ids]", item.bundlePackIds);
  } else {
    body.set("metadata[pack_slug]", item.slug ?? "");
  }
  const ref = item.clientReferenceId?.trim() ?? "";
  if (ref) body.set("metadata[user_id]", ref);

  const response = await fetch("https://api.stripe.com/v1/payment_intents", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": idempotencyKey,
    },
    body,
  });

  const data = (await response.json()) as {
    id?: string;
    client_secret?: string;
    livemode?: boolean;
  };
  if (!response.ok || !data.id || !data.client_secret || data.livemode !== expectedLivemode()) {
    throw new Error(`Stripe a refusé le paiement (${response.status})`);
  }
  return { id: data.id, clientSecret: data.client_secret };
}

export type CartPaymentLine = { name: string; description: string; amountCents: number };

async function postStripe(path: string, body: URLSearchParams, idempotencyKey?: string) {
  const key = stripeSecretKey();
  if (!key) throw new Error("Stripe non configuré");
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers,
    body,
  });
  const data = (await response.json()) as Record<string, unknown>;
  return { ok: response.ok, status: response.status, data };
}

// Panier : un seul PaymentIntent pour toutes les lignes.
// cartMetadata (encodeCartMetadata) dit au webhook quoi débloquer, ligne par ligne.
export async function createCartPaymentIntent(
  input: {
    lines: readonly CartPaymentLine[];
    cartMetadata: Record<string, string>;
    email: string;
    userId: string | null;
  },
  idempotencyKey: string,
): Promise<{ id: string; clientSecret: string }> {
  const amount = input.lines.reduce((sum, line) => sum + line.amountCents, 0);
  const body = new URLSearchParams({
    amount: String(amount),
    currency: "eur",
    "allowed_payment_method_types[0]": "card",
    description: `Panier Usako School (${input.lines.length} article${input.lines.length > 1 ? "s" : ""})`,
    receipt_email: input.email,
    "metadata[source]": "usakoschool_embedded",
    "metadata[email]": input.email,
  });
  for (const [key, value] of Object.entries(input.cartMetadata)) {
    body.set(`metadata[${key}]`, value);
  }
  if (input.userId) body.set("metadata[user_id]", input.userId);
  const { ok, status, data } = await postStripe("payment_intents", body, idempotencyKey);
  if (
    !ok ||
    typeof data.id !== "string" ||
    typeof data.client_secret !== "string" ||
    data.livemode !== expectedLivemode()
  ) {
    throw new Error(`Stripe a refusé le paiement (${status})`);
  }
  return { id: data.id, clientSecret: data.client_secret };
}

// Panier sans formulaire intégré : une session Stripe Checkout avec une ligne par article.
export async function createCartCheckoutSession(
  input: {
    lines: readonly CartPaymentLine[];
    cartMetadata: Record<string, string>;
    customerEmail: string | null;
    clientReferenceId: string | null;
  },
  siteUrl: string,
): Promise<string> {
  const body = new URLSearchParams({
    mode: "payment",
    success_url: `${siteUrl}/packs?achat=merci&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${siteUrl}/packs?achat=annule`,
    locale: "fr",
  });
  input.lines.forEach((line, index) => {
    const prefix = `line_items[${index}]`;
    body.set(`${prefix}[quantity]`, "1");
    body.set(`${prefix}[price_data][currency]`, "eur");
    body.set(`${prefix}[price_data][unit_amount]`, String(line.amountCents));
    body.set(`${prefix}[price_data][product_data][name]`, line.name);
    if (line.description) {
      body.set(`${prefix}[price_data][product_data][description]`, line.description);
    }
  });
  for (const [key, value] of Object.entries(input.cartMetadata)) {
    body.set(`metadata[${key}]`, value);
  }
  const email = input.customerEmail?.trim().toLowerCase() ?? "";
  if (email.includes("@")) body.set("customer_email", email);
  if (input.clientReferenceId) body.set("client_reference_id", input.clientReferenceId);
  const { ok, status, data } = await postStripe("checkout/sessions", body);
  if (!ok || typeof data.url !== "string") {
    throw new Error(`Stripe a refusé la session (${status})`);
  }
  return data.url;
}

async function stripeRequest(
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: URLSearchParams,
  idempotencyKey?: string,
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const key = stripeSecretKey();
  if (!key) throw new Error("Stripe non configuré");
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key}`,
  };
  if (body) headers["Content-Type"] = "application/x-www-form-urlencoded";
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers,
    body: body ?? undefined,
  });
  const data = (await response.json()) as Record<string, unknown>;
  return { ok: response.ok, status: response.status, data };
}

export async function createPremiumCheckoutSession(body: URLSearchParams): Promise<string> {
  const { ok, status, data } = await stripeRequest("POST", "checkout/sessions", body);
  if (!ok || typeof data.url !== "string" || data.livemode !== expectedLivemode()) {
    throw new Error(`Stripe a refusé la session d'abonnement (${status})`);
  }
  return data.url;
}

export async function createBillingPortalSession(input: {
  customerId: string;
  returnUrl: string;
}): Promise<string> {
  const body = new URLSearchParams({
    customer: input.customerId,
    return_url: input.returnUrl,
  });
  const { ok, status, data } = await stripeRequest("POST", "billing_portal/sessions", body);
  if (!ok || typeof data.url !== "string") {
    throw new Error(`Stripe a refusé le portail client (${status})`);
  }
  return data.url;
}

// Annule un abonnement tout de suite (suppression de compte, plus de prélèvement).
// Un abonnement déjà annulé est accepté.
export async function cancelStripeSubscription(
  subscriptionId: string,
): Promise<{ ok: true } | { ok: false; status: number }> {
  const { ok, status, data } = await stripeRequest("DELETE", `subscriptions/${subscriptionId}`);
  if (ok) return { ok: true };
  const code =
    typeof data.error === "object" && data.error && "code" in (data.error as object)
      ? String((data.error as { code?: unknown }).code ?? "")
      : "";
  const message =
    typeof data.error === "object" && data.error && "message" in (data.error as object)
      ? String((data.error as { message?: unknown }).message ?? "")
      : "";
  if (status === 404 || code === "resource_missing" || /already been canceled/i.test(message)) {
    return { ok: true };
  }
  return { ok: false, status };
}

// Lectures pour les factures et la vérification admin. La clé restreinte peut ne
// pas avoir la permission de lecture demandée : on le dit sans planter la page.
export type StripeReadResult<T> =
  | { ok: true; data: T }
  | { ok: false; reason: "disabled" | "permission" | "missing" | "error" };

const STRIPE_OBJECT_ID = /^[a-z]+_[A-Za-z0-9_]{1,250}$/;

async function stripeRead(path: string): Promise<StripeReadResult<Record<string, unknown>>> {
  if (!isStripeCheckoutEnabled()) return { ok: false, reason: "disabled" };
  try {
    const { ok, status, data } = await stripeRequest("GET", path);
    if (ok) return { ok: true, data };
    if (status === 401 || status === 403) return { ok: false, reason: "permission" };
    if (status === 404) return { ok: false, reason: "missing" };
    return { ok: false, reason: "error" };
  } catch {
    return { ok: false, reason: "error" };
  }
}

export type StripeInvoiceView = {
  id: string;
  number: string | null;
  createdAt: string;
  amountCents: number;
  currency: string;
  status: string | null;
  hostedUrl: string | null;
  pdfUrl: string | null;
};

function invoiceFrom(raw: Record<string, unknown>): StripeInvoiceView | null {
  if (typeof raw.id !== "string") return null;
  const created = typeof raw.created === "number" ? raw.created : 0;
  const total =
    typeof raw.amount_paid === "number" && raw.status === "paid"
      ? raw.amount_paid
      : typeof raw.total === "number"
        ? raw.total
        : 0;
  const httpsOrNull = (value: unknown) =>
    typeof value === "string" && value.startsWith("https://") ? value : null;
  return {
    id: raw.id,
    number: typeof raw.number === "string" ? raw.number : null,
    createdAt: new Date(created * 1000).toISOString(),
    amountCents: total,
    currency: typeof raw.currency === "string" ? raw.currency : "eur",
    status: typeof raw.status === "string" ? raw.status : null,
    hostedUrl: httpsOrNull(raw.hosted_invoice_url),
    pdfUrl: httpsOrNull(raw.invoice_pdf),
  };
}

// Factures Stripe d'un client (abonnement Premium). Demande la permission
// "Invoices : lecture" sur la clé restreinte.
export async function listCustomerInvoices(
  customerId: string,
  limit = 24,
): Promise<StripeReadResult<StripeInvoiceView[]>> {
  if (!STRIPE_OBJECT_ID.test(customerId) || !customerId.startsWith("cus_")) {
    return { ok: false, reason: "missing" };
  }
  const query = new URLSearchParams({ customer: customerId, limit: String(Math.min(limit, 100)) });
  const read = await stripeRead(`invoices?${query.toString()}`);
  if (!read.ok) return read;
  const list = Array.isArray(read.data.data) ? (read.data.data as Record<string, unknown>[]) : [];
  return {
    ok: true,
    data: list.map(invoiceFrom).filter((row): row is StripeInvoiceView => row !== null),
  };
}

export type StripeObjectSummary = {
  id: string;
  object: string;
  status: string | null;
  livemode: boolean | null;
  amountCents: number | null;
  createdAt: string | null;
  // Abonnement : fin de période et annulation programmée.
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean | null;
  // Client : adresse e-mail enregistrée chez Stripe (pour comparer avec le compte).
  email: string | null;
};

function summaryFrom(raw: Record<string, unknown>): StripeObjectSummary {
  const ts = (value: unknown) =>
    typeof value === "number" ? new Date(value * 1000).toISOString() : null;
  const items = raw.items as { data?: Record<string, unknown>[] } | undefined;
  const periodEnd = raw.current_period_end ?? items?.data?.[0]?.current_period_end;
  const amount =
    typeof raw.amount_received === "number"
      ? raw.amount_received
      : typeof raw.amount_total === "number"
        ? raw.amount_total
        : typeof raw.amount === "number"
          ? raw.amount
          : null;
  const status =
    typeof raw.status === "string"
      ? raw.status
      : typeof raw.payment_status === "string"
        ? raw.payment_status
        : raw.deleted === true
          ? "deleted"
          : null;
  return {
    id: String(raw.id ?? ""),
    object: String(raw.object ?? ""),
    status,
    livemode: typeof raw.livemode === "boolean" ? raw.livemode : null,
    amountCents: amount,
    createdAt: ts(raw.created),
    currentPeriodEnd: ts(periodEnd),
    cancelAtPeriodEnd:
      typeof raw.cancel_at_period_end === "boolean" ? raw.cancel_at_period_end : null,
    email:
      typeof raw.email === "string"
        ? raw.email
        : typeof raw.customer_email === "string"
          ? raw.customer_email
          : null,
  };
}

// Lit l'état réel d'un objet Stripe à partir de son identifiant (cus_, sub_, pi_, cs_).
export async function retrieveStripeObject(
  id: string,
): Promise<StripeReadResult<StripeObjectSummary>> {
  if (!STRIPE_OBJECT_ID.test(id)) return { ok: false, reason: "missing" };
  const path = id.startsWith("cus_")
    ? `customers/${id}`
    : id.startsWith("sub_")
      ? `subscriptions/${id}`
      : id.startsWith("pi_")
        ? `payment_intents/${id}`
        : id.startsWith("cs_")
          ? `checkout/sessions/${id}`
          : id.startsWith("in_")
            ? `invoices/${id}`
            : null;
  if (!path) return { ok: false, reason: "missing" };
  const read = await stripeRead(path);
  if (!read.ok) return read;
  return { ok: true, data: summaryFrom(read.data) };
}
function firstSubscriptionItem(data: Record<string, unknown>): {
  itemId: string | null;
  quantity: number | null;
} {
  const items = data.items as { data?: unknown } | undefined;
  const first = Array.isArray(items?.data)
    ? (items.data[0] as Record<string, unknown> | undefined)
    : undefined;
  if (!first) return { itemId: null, quantity: null };
  const itemId =
    typeof first.id === "string" && /^si_[A-Za-z0-9]+$/.test(first.id) ? first.id : null;
  const quantity =
    typeof first.quantity === "number" && Number.isInteger(first.quantity) && first.quantity > 0
      ? first.quantity
      : null;
  return { itemId, quantity };
}

export async function fetchStripeSubscription(subscriptionId: string): Promise<{
  id: string;
  status: string;
  itemId: string | null;
  quantity: number | null;
  raw: Record<string, unknown>;
}> {
  if (!/^sub_[A-Za-z0-9]+$/.test(subscriptionId)) {
    throw new Error("Identifiant abonnement Stripe invalide");
  }
  const { ok, status, data } = await stripeRequest("GET", `subscriptions/${subscriptionId}`);
  if (!ok || data.livemode !== expectedLivemode() || typeof data.id !== "string") {
    throw new Error(`Impossible de lire l'abonnement Stripe (${status})`);
  }
  const { itemId, quantity } = firstSubscriptionItem(data);
  return {
    id: data.id,
    status: typeof data.status === "string" ? data.status : "active",
    itemId,
    quantity,
    raw: data,
  };
}

export async function updateStripeSubscriptionQuantity(input: {
  subscriptionId: string;
  itemId?: string | null;
  quantity: number;
}): Promise<{
  itemId: string;
  status: string;
  quantity: number;
  raw: Record<string, unknown>;
}> {
  if (!/^sub_[A-Za-z0-9]+$/.test(input.subscriptionId)) {
    throw new Error("Identifiant abonnement Stripe invalide");
  }
  if (!Number.isInteger(input.quantity) || input.quantity < 1) {
    throw new Error("Nombre de sièges invalide");
  }
  let itemId = input.itemId && /^si_[A-Za-z0-9]+$/.test(input.itemId) ? input.itemId : null;
  if (!itemId) {
    const sub = await fetchStripeSubscription(input.subscriptionId);
    itemId = sub.itemId;
  }
  if (!itemId) {
    throw new Error("Ligne d'abonnement Stripe introuvable");
  }

  const body = new URLSearchParams({
    "items[0][id]": itemId,
    "items[0][quantity]": String(input.quantity),
    proration_behavior: "create_prorations",
  });
  const { ok, status, data } = await stripeRequest(
    "POST",
    `subscriptions/${input.subscriptionId}`,
    body,
  );
  if (!ok || data.livemode !== expectedLivemode()) {
    throw new Error(`Stripe a refusé la mise à jour des sièges (${status})`);
  }
  const first = firstSubscriptionItem(data);
  return {
    itemId: first.itemId ?? itemId,
    status: typeof data.status === "string" ? data.status : "active",
    quantity: first.quantity ?? input.quantity,
    raw: data,
  };
}
