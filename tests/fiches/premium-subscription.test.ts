import assert from "node:assert/strict";
import { test } from "node:test";

import {
  PREMIUM_AMOUNT_CENTS,
  PREMIUM_METADATA_SOURCE,
  PREMIUM_PRODUCT_NAME,
  buildPremiumCheckoutBody,
  isPremium,
  isPremiumWebhookEvent,
  nextPremiumAccount,
  parsePremiumWebhookEvent,
  periodEndFromSubscription,
  type PremiumAccount,
  type PremiumApplyInput,
} from "../../lib/premium/subscription";

const NOW = new Date("2026-11-24T17:00:00+01:00");
const FUTURE = new Date("2026-12-24T17:00:00+01:00");
const PAST = new Date("2026-10-24T17:00:00+01:00");

function emptyAccount(): PremiumAccount {
  return {
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    premiumStatus: "inactive",
    premiumCurrentPeriodEnd: null,
  };
}

test("isPremium suit le statut et la fin de période", () => {
  assert.equal(isPremium(emptyAccount(), NOW), false);
  assert.equal(
    isPremium({ ...emptyAccount(), premiumStatus: "active", premiumCurrentPeriodEnd: FUTURE }, NOW),
    true,
  );
  assert.equal(
    isPremium({ ...emptyAccount(), premiumStatus: "active", premiumCurrentPeriodEnd: null }, NOW),
    true,
  );
  assert.equal(
    isPremium(
      { ...emptyAccount(), premiumStatus: "trialing", premiumCurrentPeriodEnd: FUTURE },
      NOW,
    ),
    true,
  );
  assert.equal(
    isPremium({ ...emptyAccount(), premiumStatus: "past_due", premiumCurrentPeriodEnd: PAST }, NOW),
    true,
  );
  assert.equal(
    isPremium(
      { ...emptyAccount(), premiumStatus: "canceled", premiumCurrentPeriodEnd: FUTURE },
      NOW,
    ),
    true,
  );
  assert.equal(
    isPremium({ ...emptyAccount(), premiumStatus: "canceled", premiumCurrentPeriodEnd: PAST }, NOW),
    false,
  );
  assert.equal(
    isPremium({ ...emptyAccount(), premiumStatus: "canceled", premiumCurrentPeriodEnd: null }, NOW),
    false,
  );
  assert.equal(
    isPremium({ ...emptyAccount(), premiumStatus: "unpaid", premiumCurrentPeriodEnd: FUTURE }, NOW),
    false,
  );
});

test("buildPremiumCheckoutBody décrit le tarif en ligne ou utilise un Price", () => {
  const inline = buildPremiumCheckoutBody({
    siteUrl: "https://test.usako.fr",
    userId: "42",
    email: "maitresse@example.com",
  });
  assert.equal(inline.get("mode"), "subscription");
  assert.equal(inline.get("line_items[0][price_data][unit_amount]"), String(PREMIUM_AMOUNT_CENTS));
  assert.equal(inline.get("line_items[0][price_data][currency]"), "eur");
  assert.equal(inline.get("line_items[0][price_data][recurring][interval]"), "month");
  assert.equal(inline.get("line_items[0][price_data][product_data][name]"), PREMIUM_PRODUCT_NAME);
  assert.match(
    inline.get("line_items[0][price_data][product_data][description]") ?? "",
    /sans engagement/,
  );
  assert.equal(inline.get("customer_email"), "maitresse@example.com");
  assert.equal(inline.get("client_reference_id"), "42");
  assert.equal(inline.get("metadata[source]"), PREMIUM_METADATA_SOURCE);
  assert.equal(inline.get("subscription_data[metadata][user_id]"), "42");
  assert.equal(inline.get("line_items[0][price]"), null);

  const priced = buildPremiumCheckoutBody({
    siteUrl: "https://test.usako.fr",
    userId: "42",
    email: "maitresse@example.com",
    customerId: "cus_abc123",
    priceId: "price_abc123",
  });
  assert.equal(priced.get("line_items[0][price]"), "price_abc123");
  assert.equal(priced.get("line_items[0][price_data][unit_amount]"), null);
  assert.equal(priced.get("customer"), "cus_abc123");
  assert.equal(priced.get("customer_email"), null);
});

const paidSession = {
  id: "cs_live_abc",
  mode: "subscription",
  payment_status: "paid",
  livemode: true,
  customer: "cus_abc123",
  subscription: "sub_abc123",
  client_reference_id: "42",
  metadata: { source: PREMIUM_METADATA_SOURCE, user_id: "42" },
};

test("le parser reconnaît une session d'abonnement payée", () => {
  assert.equal(isPremiumWebhookEvent("checkout.session.completed", paidSession), true);
  const parsed = parsePremiumWebhookEvent("checkout.session.completed", paidSession, true, true);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.data.userId, "42");
  assert.equal(parsed.data.customerId, "cus_abc123");
  assert.equal(parsed.data.subscriptionId, "sub_abc123");
  assert.equal(parsed.data.status, "active");
});

test("une session d'achat de pack n'est pas un événement Premium", () => {
  const pack = {
    id: "cs_live_pack",
    mode: "payment",
    payment_status: "paid",
    metadata: { pack_slug: "animaux" },
  };
  assert.equal(isPremiumWebhookEvent("checkout.session.completed", pack), false);
  const parsed = parsePremiumWebhookEvent("checkout.session.completed", pack, true, true);
  assert.equal(parsed.ok, false);
  if (!parsed.ok) assert.equal(parsed.ignore, true);
});

test("un écart de mode live est refusé", () => {
  const parsed = parsePremiumWebhookEvent("checkout.session.completed", paidSession, false, true);
  assert.equal(parsed.ok, false);
  if (!parsed.ok) {
    assert.equal(parsed.ignore, undefined);
    assert.match(parsed.error, /Mode Stripe/);
  }
});

test("checkout.session.completed non payé est ignoré", () => {
  const parsed = parsePremiumWebhookEvent(
    "checkout.session.completed",
    { ...paidSession, payment_status: "unpaid" },
    true,
    true,
  );
  assert.equal(parsed.ok, false);
  if (!parsed.ok) assert.equal(parsed.ignore, true);
});

test("customer.subscription.updated met à jour le statut et la fin de période", () => {
  const end = Math.floor(FUTURE.getTime() / 1000);
  const event = {
    id: "sub_abc123",
    object: "subscription",
    status: "active",
    customer: "cus_abc123",
    current_period_end: end,
    livemode: true,
    metadata: { source: PREMIUM_METADATA_SOURCE, user_id: "42" },
  };
  const parsed = parsePremiumWebhookEvent("customer.subscription.updated", event, true, true);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.data.status, "active");
  assert.equal(parsed.data.currentPeriodEnd?.getTime(), FUTURE.getTime());
  assert.equal(parsed.data.userId, "42");
});

test("periodEndFromSubscription lit aussi la période des lignes d'abonnement", () => {
  const end = Math.floor(FUTURE.getTime() / 1000);
  const date = periodEndFromSubscription({
    items: { data: [{ current_period: { end } }] },
  });
  assert.equal(date?.getTime(), FUTURE.getTime());
});

test("customer.subscription.deleted passe à canceled", () => {
  const end = Math.floor(PAST.getTime() / 1000);
  const event = {
    id: "sub_abc123",
    status: "canceled",
    customer: "cus_abc123",
    current_period_end: end,
    livemode: true,
    metadata: { user_id: "42" },
  };
  const parsed = parsePremiumWebhookEvent("customer.subscription.deleted", event, true, true);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.data.status, "canceled");
  const next = nextPremiumAccount(emptyAccount(), parsed.data);
  assert.equal(isPremium(next, NOW), false);
});

test("invoice.payment_failed passe en past_due, les factures hors abonnement sont ignorées", () => {
  const failed = parsePremiumWebhookEvent(
    "invoice.payment_failed",
    {
      customer: "cus_abc123",
      subscription: "sub_abc123",
      livemode: true,
      period_end: Math.floor(FUTURE.getTime() / 1000),
    },
    true,
    true,
  );
  assert.equal(failed.ok, true);
  if (!failed.ok) return;
  assert.equal(failed.data.status, "past_due");
  assert.equal(isPremium(nextPremiumAccount(emptyAccount(), failed.data), NOW), true);

  const ignored = parsePremiumWebhookEvent(
    "invoice.payment_failed",
    { customer: "cus_abc123", livemode: true },
    true,
    true,
  );
  assert.equal(isPremiumWebhookEvent("invoice.payment_failed", { customer: "cus_abc123" }), false);
  assert.equal(ignored.ok, false);
  if (!ignored.ok) assert.equal(ignored.ignore, true);
});

test("rejouer le même événement d'abonnement laisse le même état", () => {
  const event: PremiumApplyInput = {
    userId: "42",
    customerId: "cus_abc123",
    subscriptionId: "sub_abc123",
    status: "active",
    currentPeriodEnd: FUTURE,
  };
  const first = nextPremiumAccount(emptyAccount(), event);
  const second = nextPremiumAccount(first, event);
  assert.deepEqual(second, first);
  assert.equal(isPremium(second, NOW), true);
});

test("une mise à jour n'efface pas un identifiant déjà connu si l'événement l'omet", () => {
  const current: PremiumAccount = {
    stripeCustomerId: "cus_abc123",
    stripeSubscriptionId: "sub_abc123",
    premiumStatus: "active",
    premiumCurrentPeriodEnd: FUTURE,
  };
  const next = nextPremiumAccount(current, {
    userId: "42",
    customerId: null,
    subscriptionId: "sub_abc123",
    status: "past_due",
    currentPeriodEnd: null,
  });
  assert.equal(next.stripeCustomerId, "cus_abc123");
  assert.equal(next.premiumStatus, "past_due");
  assert.equal(next.premiumCurrentPeriodEnd?.getTime(), FUTURE.getTime());
});
