import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  EMBEDDED_PAYMENT_SOURCE,
  isPurchaseReference,
  parseSucceededPaymentIntent,
  saveCheckoutPurchase,
  type CheckoutPurchaseDeps,
  type CheckoutPurchaseData,
} from "../../lib/packs/ready-pdf-purchases";
import {
  arePaymentsEnabled,
  expectedLivemode,
  isStripeCheckoutEnabled,
  isStripeConfigured,
  isStripeEmbeddedPaymentEnabled,
  stripeMode,
  stripePublishableKey,
  stripeSecretKey,
} from "../../lib/payments/stripe";

const packIntent = {
  id: "pi_3TestAbc123",
  object: "payment_intent",
  status: "succeeded",
  livemode: false,
  amount_received: 490,
  currency: "eur",
  receipt_email: "maman@exemple.fr",
  metadata: {
    source: EMBEDDED_PAYMENT_SOURCE,
    pack_slug: "imagier-animaux-ps",
    email: "Maman@Exemple.fr",
    user_id: "42",
  },
};

test("payment_intent.succeeded du formulaire intégré donne le même achat que Checkout", () => {
  const parsed = parseSucceededPaymentIntent("payment_intent.succeeded", packIntent, false, false);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.data.stripeSessionId, "pi_3TestAbc123");
  assert.equal(parsed.data.packSlug, "imagier-animaux-ps");
  assert.equal(parsed.data.email, "maman@exemple.fr");
  assert.equal(parsed.data.userId, "42");
  assert.equal(parsed.data.amountCents, 490);
});

test("lot : packs figés repris des metadata du PaymentIntent", () => {
  const parsed = parseSucceededPaymentIntent(
    "payment_intent.succeeded",
    {
      ...packIntent,
      metadata: {
        source: EMBEDDED_PAYMENT_SOURCE,
        group_slug: "imagier-animaux",
        bundle_pack_ids: "3,4",
        email: "maman@exemple.fr",
      },
    },
    false,
    false,
  );
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.data.groupSlug, "imagier-animaux");
  assert.deepEqual(parsed.data.bundlePackIds, ["3", "4"]);
  assert.equal(parsed.data.userId, null);
});

test("PaymentIntent de Stripe Checkout ignoré (déjà traité par checkout.session.completed)", () => {
  const parsed = parseSucceededPaymentIntent(
    "payment_intent.succeeded",
    { ...packIntent, metadata: {} },
    false,
    false,
  );
  assert.equal(parsed.ok, false);
  if (!parsed.ok) assert.equal(parsed.ignore, true);
});

test("live, non réussi, autre devise ou autre événement : rien n'est débloqué", () => {
  const live = parseSucceededPaymentIntent("payment_intent.succeeded", packIntent, true, false);
  assert.equal(live.ok, false);
  if (!live.ok) assert.notEqual(live.ignore, true);
  const pending = parseSucceededPaymentIntent(
    "payment_intent.succeeded",
    { ...packIntent, status: "processing" },
    false,
    false,
  );
  assert.equal(pending.ok, false);
  const usd = parseSucceededPaymentIntent(
    "payment_intent.succeeded",
    { ...packIntent, currency: "usd" },
    false,
    false,
  );
  assert.equal(usd.ok, false);
  const other = parseSucceededPaymentIntent("payment_intent.created", packIntent, false, false);
  assert.equal(other.ok, false);
});

test("webhook rejoué : un seul achat (idempotent)", async () => {
  const parsed = parseSucceededPaymentIntent("payment_intent.succeeded", packIntent, false, false);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const saved = new Map<string, CheckoutPurchaseData>();
  const deps: CheckoutPurchaseDeps = {
    findPackBySlug: async () => ({ id: "7" }),
    findGroupBySlug: async () => null,
    findUserById: async (id) => ({ id }),
    findUserByEmail: async () => null,
    createPurchase: async (data) => {
      const existing = saved.get(data.stripeSessionId);
      if (existing) return { duplicateId: "1" };
      saved.set(data.stripeSessionId, data);
      return { id: "1" };
    },
  };
  const first = await saveCheckoutPurchase(parsed.data, deps);
  const second = await saveCheckoutPurchase(parsed.data, deps);
  assert.deepEqual(first, { created: true, purchaseId: "1" });
  assert.deepEqual(second, { created: false, purchaseId: "1" });
  assert.equal(saved.size, 1);
});

test("suivi après paiement : session Checkout ou PaymentIntent", () => {
  assert.equal(isPurchaseReference("cs_test_abc123"), true);
  assert.equal(isPurchaseReference("pi_3Abc123"), true);
  assert.equal(isPurchaseReference("pi_3Abc123_secret_xyz"), false);
  assert.equal(isPurchaseReference("cs_live_abc123"), true);
  assert.equal(isPurchaseReference("cs_autre_abc"), false);
});

test("clé publique : même mode que la clé secrète, sinon retour à la page Stripe Checkout", () => {
  const saved = {
    pk: process.env.STRIPE_PUBLISHABLE_KEY,
    sk: process.env.STRIPE_SECRET_KEY,
    on: process.env.PAYMENTS_ENABLED,
  };
  try {
    process.env.PAYMENTS_ENABLED = "1";
    process.env.STRIPE_SECRET_KEY = "sk_test_x";
    delete process.env.STRIPE_PUBLISHABLE_KEY;
    assert.equal(stripePublishableKey(), null);
    assert.equal(isStripeEmbeddedPaymentEnabled(), false);
    process.env.STRIPE_PUBLISHABLE_KEY = "pk_live_x";
    assert.equal(isStripeEmbeddedPaymentEnabled(), false);
    process.env.STRIPE_PUBLISHABLE_KEY = "pk_test_x";
    assert.equal(isStripeEmbeddedPaymentEnabled(), true);
    assert.equal(stripeMode(), "test");

    // Mode reel : il faut pk_live_, et le melange avec pk_test_ est refuse.
    process.env.STRIPE_SECRET_KEY = "sk_live_x";
    assert.equal(stripeMode(), "live");
    assert.equal(isStripeEmbeddedPaymentEnabled(), false);
    process.env.STRIPE_PUBLISHABLE_KEY = "pk_live_x";
    assert.equal(isStripeEmbeddedPaymentEnabled(), true);

    // Cle restreinte : rk_live_ donne le mode reel, rk_test_ le mode test.
    process.env.STRIPE_SECRET_KEY = "rk_live_x";
    assert.equal(stripeMode(), "live");
    assert.equal(expectedLivemode(), true);
    assert.equal(stripeSecretKey(), "rk_live_x");
    assert.equal(isStripeCheckoutEnabled(), true);
    assert.equal(isStripeEmbeddedPaymentEnabled(), true);
    process.env.STRIPE_PUBLISHABLE_KEY = "pk_test_x";
    assert.equal(isStripeEmbeddedPaymentEnabled(), false);
    process.env.STRIPE_SECRET_KEY = "rk_test_x";
    assert.equal(stripeMode(), "test");
    assert.equal(expectedLivemode(), false);
    assert.equal(isStripeEmbeddedPaymentEnabled(), true);
    process.env.STRIPE_PUBLISHABLE_KEY = "pk_live_x";

    // Une cle qui n'est ni test ni live ne donne aucun mode.
    process.env.STRIPE_SECRET_KEY = "sk_autre_x";
    assert.equal(stripeMode(), null);
    assert.equal(isStripeEmbeddedPaymentEnabled(), false);
    for (const unknown of ["rk_autre_x", "pk_live_x", "whsec_x", "RK_LIVE_x", "live_x", ""]) {
      process.env.STRIPE_SECRET_KEY = unknown;
      assert.equal(stripeMode(), null, unknown);
      assert.equal(stripeSecretKey(), null, unknown);
      assert.equal(isStripeCheckoutEnabled(), false, unknown);
    }

    delete process.env.STRIPE_SECRET_KEY;
    assert.equal(stripeMode(), null);
    assert.equal(isStripeEmbeddedPaymentEnabled(), false);
  } finally {
    if (saved.pk === undefined) delete process.env.STRIPE_PUBLISHABLE_KEY;
    else process.env.STRIPE_PUBLISHABLE_KEY = saved.pk;
    if (saved.sk === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = saved.sk;
    if (saved.on === undefined) delete process.env.PAYMENTS_ENABLED;
    else process.env.PAYMENTS_ENABLED = saved.on;
  }
});

test("interrupteur PAYMENTS_ENABLED : fermé par défaut, les clés Stripe restent lues", () => {
  const saved = {
    pk: process.env.STRIPE_PUBLISHABLE_KEY,
    sk: process.env.STRIPE_SECRET_KEY,
    on: process.env.PAYMENTS_ENABLED,
  };
  try {
    process.env.STRIPE_SECRET_KEY = "sk_live_x";
    process.env.STRIPE_PUBLISHABLE_KEY = "pk_live_x";

    // Par défaut (variable absente) et pour toute autre valeur : aucun nouveau paiement.
    for (const value of [undefined, "", "0", "false", "non", "off"]) {
      if (value === undefined) delete process.env.PAYMENTS_ENABLED;
      else process.env.PAYMENTS_ENABLED = value;
      assert.equal(arePaymentsEnabled(), false, String(value));
      assert.equal(isStripeCheckoutEnabled(), false, String(value));
      assert.equal(isStripeEmbeddedPaymentEnabled(), false, String(value));
      // Le webhook, les factures et la résiliation gardent la clé et le mode.
      assert.equal(isStripeConfigured(), true, String(value));
      assert.equal(stripeMode(), "live", String(value));
      assert.equal(expectedLivemode(), true, String(value));
      assert.equal(stripeSecretKey(), "sk_live_x", String(value));
    }

    for (const value of ["1", "true", " TRUE "]) {
      process.env.PAYMENTS_ENABLED = value;
      assert.equal(arePaymentsEnabled(), true, value);
      assert.equal(isStripeCheckoutEnabled(), true, value);
      assert.equal(isStripeEmbeddedPaymentEnabled(), true, value);
    }

    // Interrupteur allumé sans clé Stripe : toujours fermé.
    process.env.PAYMENTS_ENABLED = "1";
    delete process.env.STRIPE_SECRET_KEY;
    assert.equal(isStripeCheckoutEnabled(), false);
    assert.equal(isStripeConfigured(), false);
  } finally {
    if (saved.pk === undefined) delete process.env.STRIPE_PUBLISHABLE_KEY;
    else process.env.STRIPE_PUBLISHABLE_KEY = saved.pk;
    if (saved.sk === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = saved.sk;
    if (saved.on === undefined) delete process.env.PAYMENTS_ENABLED;
    else process.env.PAYMENTS_ENABLED = saved.on;
  }
});

test("aucun tiret cadratin dans le formulaire de carte intégré", () => {
  for (const file of [
    "components/packs/ready-pdf-payment-modal.tsx",
    "components/packs/ready-pdf-buy-button.tsx",
    "app/api/pdf-prets/paiement/route.ts",
    "app/api/pdf-prets/webhook/route.ts",
    "lib/packs/ready-pdf-checkout-item.ts",
    "lib/payments/stripe.ts",
  ]) {
    assert.ok(!readFileSync(file, "utf8").includes("\u2014"), file);
  }
});
