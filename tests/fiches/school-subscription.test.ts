import assert from "node:assert/strict";
import { test } from "node:test";

import {
  MAX_SCHOOL_SEATS,
  MIN_SCHOOL_SEATS,
  MIN_SCHOOL_SEATS_WITH_OWNER_PLACE,
  MIN_SCHOOL_SEATS_WITHOUT_OWNER_PLACE,
  SCHOOL_METADATA_SOURCE,
  SCHOOL_PRODUCT_NAME,
  SCHOOL_SEAT_AMOUNT_CENTS,
  buildSchoolCheckoutBody,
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
  type SchoolSubscriptionState,
} from "../../lib/school/subscription";

const NOW = new Date("2026-11-24T22:00:00+01:00");
const FUTURE = new Date("2026-12-24T22:00:00+01:00");
const PAST = new Date("2026-10-24T22:00:00+01:00");

function baseSchool(): SchoolSubscriptionState {
  return {
    id: "12",
    ownerUserId: "42",
    schoolName: "École des Lilas",
    seatCount: 4,
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    stripeSubscriptionItemId: null,
    status: "inactive",
    currentPeriodEnd: null,
  };
}

test("canUseSchoolSubscription réserve l'offre École aux enseignants et admins", () => {
  assert.equal(canUseSchoolSubscription("teacher"), true);
  assert.equal(canUseSchoolSubscription("admin"), true);
  assert.equal(canUseSchoolSubscription("parent"), false);
  assert.equal(canUseSchoolSubscription(""), false);
});

test("isSchoolSubscriptionActive suit le statut et la fin de période", () => {
  assert.equal(isSchoolSubscriptionActive({ status: "inactive", currentPeriodEnd: FUTURE }, NOW), false);
  assert.equal(isSchoolSubscriptionActive({ status: "active", currentPeriodEnd: FUTURE }, NOW), true);
  assert.equal(isSchoolSubscriptionActive({ status: "trialing", currentPeriodEnd: FUTURE }, NOW), true);
  assert.equal(isSchoolSubscriptionActive({ status: "past_due", currentPeriodEnd: PAST }, NOW), true);
  assert.equal(isSchoolSubscriptionActive({ status: "canceled", currentPeriodEnd: FUTURE }, NOW), true);
  assert.equal(isSchoolSubscriptionActive({ status: "canceled", currentPeriodEnd: PAST }, NOW), false);
  assert.equal(isSchoolSubscriptionActive({ status: "unpaid", currentPeriodEnd: FUTURE }, NOW), false);
});

test("validateSeatCount et countOccupiedSeats contrôlent les bornes et les sièges occupés", () => {
  assert.equal(
    countOccupiedSeats([
      { status: "active" },
      { status: "pending" },
      { status: "removed" },
      { status: "inactive" },
    ]),
    2,
  );
  assert.deepEqual(validateSeatCount(5, 2), { ok: true, seatCount: 5 });
  assert.equal(validateSeatCount(MIN_SCHOOL_SEATS - 1, 1).ok, false);
  assert.equal(validateSeatCount(MAX_SCHOOL_SEATS + 1, 1).ok, false);
  assert.equal(validateSeatCount(2.5, 1).ok, false);
  assert.equal(validateSeatCount(3, 4).ok, false);
});

test("le minimum de sièges dépend du choix de place de la référente", () => {
  assert.equal(minSchoolSeats(true), MIN_SCHOOL_SEATS_WITH_OWNER_PLACE);
  assert.equal(minSchoolSeats(false), MIN_SCHOOL_SEATS_WITHOUT_OWNER_PLACE);
  assert.equal(MIN_SCHOOL_SEATS_WITH_OWNER_PLACE, 2);
  assert.equal(MIN_SCHOOL_SEATS_WITHOUT_OWNER_PLACE, 1);
  assert.equal(MIN_SCHOOL_SEATS, 1);

  assert.deepEqual(validateSeatCount(2, 1, true), { ok: true, seatCount: 2 });
  assert.equal(validateSeatCount(1, 0, true).ok, false);
  assert.deepEqual(validateSeatCount(1, 0, false), { ok: true, seatCount: 1 });
  assert.equal(validateSeatCount(0, 0, false).ok, false);
});

test("parseOwnerTakesSeat est vrai par défaut, et accepte un refus explicite", () => {
  assert.equal(parseOwnerTakesSeat(undefined), true);
  assert.equal(parseOwnerTakesSeat(null), true);
  assert.equal(parseOwnerTakesSeat(""), true);
  assert.equal(parseOwnerTakesSeat(true), true);
  assert.equal(parseOwnerTakesSeat("true"), true);
  assert.equal(parseOwnerTakesSeat(false), false);
  assert.equal(parseOwnerTakesSeat("false"), false);
  assert.equal(parseOwnerTakesSeat(0), false);
});

test("normalizeSchoolName nettoie et borne le nom d'école", () => {
  assert.equal(normalizeSchoolName("  École   des Lilas  "), "École des Lilas");
  assert.equal(normalizeSchoolName("A"), null);
  assert.equal(normalizeSchoolName(""), null);
});

test("buildSchoolCheckoutBody décrit le tarif en ligne ou utilise STRIPE_PRICE_SCHOOL_SEAT", () => {
  const inline = buildSchoolCheckoutBody({
    siteUrl: "https://test.usako.fr",
    schoolId: "12",
    ownerUserId: "42",
    schoolName: "École des Lilas",
    seatCount: 5,
    email: "directrice@ecole.fr",
  });
  assert.equal(inline.get("mode"), "subscription");
  assert.equal(inline.get("line_items[0][quantity]"), "5");
  assert.equal(
    inline.get("line_items[0][price_data][unit_amount]"),
    String(SCHOOL_SEAT_AMOUNT_CENTS),
  );
  assert.equal(inline.get("line_items[0][price_data][product_data][name]"), SCHOOL_PRODUCT_NAME);
  assert.equal(inline.get("metadata[source]"), SCHOOL_METADATA_SOURCE);
  assert.equal(inline.get("metadata[school_id]"), "12");
  assert.equal(inline.get("subscription_data[metadata][school_id]"), "12");
  assert.equal(inline.get("customer_email"), "directrice@ecole.fr");

  const priced = buildSchoolCheckoutBody({
    siteUrl: "https://test.usako.fr",
    schoolId: "12",
    ownerUserId: "42",
    schoolName: "École des Lilas",
    seatCount: 6,
    email: "directrice@ecole.fr",
    customerId: "cus_school123",
    priceId: "price_schoolseat1",
  });
  assert.equal(priced.get("line_items[0][price]"), "price_schoolseat1");
  assert.equal(priced.get("line_items[0][quantity]"), "6");
  assert.equal(priced.get("line_items[0][price_data][unit_amount]"), null);
  assert.equal(priced.get("customer"), "cus_school123");
});

test("parseSchoolWebhookEvent traite checkout, subscription.updated/deleted et invoice.payment_failed", () => {
  const checkoutSession = {
    id: "cs_live_school",
    mode: "subscription",
    payment_status: "paid",
    livemode: true,
    customer: "cus_school1",
    subscription: "sub_school1",
    client_reference_id: "42",
    metadata: { source: SCHOOL_METADATA_SOURCE, school_id: "12", owner_user_id: "42" },
  };
  assert.equal(isExplicitSchoolWebhookEvent("checkout.session.completed", checkoutSession), true);
  const parsedCheckout = parseSchoolWebhookEvent(
    "checkout.session.completed",
    checkoutSession,
    true,
    true,
  );
  assert.equal(parsedCheckout.ok, true);
  if (!parsedCheckout.ok) return;
  assert.equal(parsedCheckout.data.schoolId, "12");
  assert.equal(parsedCheckout.data.subscriptionId, "sub_school1");

  const end = Math.floor(FUTURE.getTime() / 1000);
  const subUpdated = {
    id: "sub_school1",
    status: "active",
    customer: "cus_school1",
    livemode: true,
    metadata: { source: SCHOOL_METADATA_SOURCE, school_id: "12" },
    items: {
      data: [{ id: "si_school1", quantity: 7, current_period: { end } }],
    },
  };
  assert.equal(extractSchoolSubscriptionId("customer.subscription.updated", subUpdated), "sub_school1");
  const parsedUpdate = parseSchoolWebhookEvent(
    "customer.subscription.updated",
    subUpdated,
    true,
    true,
  );
  assert.equal(parsedUpdate.ok, true);
  if (!parsedUpdate.ok) return;
  assert.equal(parsedUpdate.data.seatCount, 7);
  assert.equal(parsedUpdate.data.subscriptionItemId, "si_school1");
  assert.equal(parsedUpdate.data.currentPeriodEnd?.getTime(), FUTURE.getTime());

  const merged = nextSchoolSubscriptionState(baseSchool(), parsedUpdate.data);
  assert.equal(merged.seatCount, 7);
  assert.equal(merged.status, "active");

  const subDeleted = parseSchoolWebhookEvent(
    "customer.subscription.deleted",
    {
      id: "sub_school1",
      status: "canceled",
      customer: "cus_school1",
      current_period_end: Math.floor(PAST.getTime() / 1000),
      livemode: true,
    },
    true,
    true,
  );
  assert.equal(subDeleted.ok, true);
  if (!subDeleted.ok) return;
  const afterDelete = nextSchoolSubscriptionState(merged, subDeleted.data);
  assert.equal(isSchoolSubscriptionActive(afterDelete, NOW), false);

  const invoiceFailed = parseSchoolWebhookEvent(
    "invoice.payment_failed",
    {
      customer: "cus_school1",
      subscription: "sub_school1",
      livemode: true,
      period_end: end,
    },
    true,
    true,
  );
  assert.equal(invoiceFailed.ok, true);
  if (!invoiceFailed.ok) return;
  assert.equal(invoiceFailed.data.status, "past_due");
});
