import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";

import {
  buildPurchaseEmailText,
  createDownloadToken,
  fileIsInGrantedPacks,
  isPurchaseEmail,
  normalizePurchaseEmail,
  packsGrantedByPurchase,
  parseCompletedCheckoutSession,
  planPurchaseResend,
  RESEND_PUBLIC_MESSAGE,
  saveCheckoutPurchase,
  STRIPE_SESSION_ID,
  verifyDownloadToken,
  type CheckoutPurchaseDeps,
  type ParsedCheckoutSession,
} from "../../lib/packs/ready-pdf-purchases";
import { stripeSignatureHeader, verifyStripeWebhookSignature } from "../../lib/payments/stripe";

test("verifyStripeWebhookSignature accepte une signature valide et refuse le reste", () => {
  const secret = "whsec_test_secret";
  const body = '{"type":"checkout.session.completed"}';
  const now = 1_700_000_000;
  const header = stripeSignatureHeader(body, secret, now);
  assert.equal(verifyStripeWebhookSignature(body, header, secret, now), true);
  assert.equal(verifyStripeWebhookSignature(body, header, "whsec_other", now), false);
  assert.equal(verifyStripeWebhookSignature(body + " ", header, secret, now), false);
  assert.equal(verifyStripeWebhookSignature(body, "t=1,v1=abcd", secret, now), false);
  assert.equal(verifyStripeWebhookSignature(body, header, secret, now + 400), false);
  const forged = `t=${now},v1=${createHmac("sha256", secret).update("nope").digest("hex")}`;
  assert.equal(verifyStripeWebhookSignature(body, forged, secret, now), false);
});

const session = {
  id: "cs_test_abc123XYZ",
  payment_status: "paid",
  amount_total: 350,
  customer_details: { email: "Alya@Example.com" },
  client_reference_id: "42",
  metadata: { pack_slug: "flocons-bonhomme-ps" },
};

test("parseCompletedCheckoutSession lit une session test payée", () => {
  const parsed = parseCompletedCheckoutSession("checkout.session.completed", session, false, false);
  assert.deepEqual(parsed, {
    ok: true,
    data: {
      stripeSessionId: "cs_test_abc123XYZ",
      packSlug: "flocons-bonhomme-ps",
      email: "alya@example.com",
      userId: "42",
      amountCents: 350,
    },
  });
  const ignored = parseCompletedCheckoutSession("customer.created", session, false, false);
  assert.equal(ignored.ok, false);
  if (!ignored.ok) assert.equal(ignored.ignore, true);
  const live = parseCompletedCheckoutSession(
    "checkout.session.completed",
    { ...session, id: "cs_live_abc123XYZ", livemode: true },
    true,
    false,
  );
  assert.equal(live.ok, false);
  const unpaid = parseCompletedCheckoutSession(
    "checkout.session.completed",
    {
      ...session,
      payment_status: "unpaid",
    },
    false,
    false,
  );
  assert.equal(unpaid.ok, false);
  if (!unpaid.ok) assert.equal(unpaid.ignore, true);
  // La regex valide la forme, jamais le mode : une session reelle est une
  // session valide, et c'est livemode qui dit si elle a sa place ici.
  assert.equal(STRIPE_SESSION_ID.test("cs_test_abc123XYZ"), true);
  assert.equal(STRIPE_SESSION_ID.test("cs_live_abc123XYZ"), true);
  assert.equal(STRIPE_SESSION_ID.test("cs_autre_abc"), false);
  assert.equal(STRIPE_SESSION_ID.test("pi_3Abc123"), false);
});

test("mode reel : la session live passe, et tout melange des deux modes est refuse", () => {
  const vivant = { ...session, id: "cs_live_abc123XYZ", livemode: true };

  // Instance en mode reel : la session reelle est acceptee.
  const ok = parseCompletedCheckoutSession("checkout.session.completed", vivant, true, true);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.data.stripeSessionId, "cs_live_abc123XYZ");

  // Instance en mode reel, session de test : refusee.
  const test1 = parseCompletedCheckoutSession(
    "checkout.session.completed",
    { ...session, livemode: false },
    false,
    true,
  );
  assert.equal(test1.ok, false);
  if (!test1.ok) assert.notEqual(test1.ignore, true);

  // L'evenement dit un mode, l'objet qu'il porte en dit un autre : refuse.
  const incoherent = parseCompletedCheckoutSession(
    "checkout.session.completed",
    { ...session, livemode: false },
    true,
    true,
  );
  assert.equal(incoherent.ok, false);
});

function memoryDeps(existing: Map<string, { id: string }>): CheckoutPurchaseDeps {
  let nextId = 1;
  return {
    findPackBySlug: async (slug) => (slug === "flocons-bonhomme-ps" ? { id: "7" } : null),
    findUserById: async (id) => (id === "42" ? { id: "42" } : null),
    findUserByEmail: async (email) => (email === "alya@example.com" ? { id: "42" } : null),
    createPurchase: async (data) => {
      const found = existing.get(data.stripeSessionId);
      if (found) return { duplicateId: found.id };
      const created = { id: String(nextId++) };
      existing.set(data.stripeSessionId, created);
      return created;
    },
  };
}

test("saveCheckoutPurchase est idempotent sur l'identifiant de session Stripe", async () => {
  const parsed = parseCompletedCheckoutSession("checkout.session.completed", session, false, false);
  assert.ok(parsed.ok);
  if (!parsed.ok) return;
  const store = new Map<string, { id: string }>();
  const deps = memoryDeps(store);
  const first = await saveCheckoutPurchase(parsed.data, deps);
  const second = await saveCheckoutPurchase(parsed.data, deps);
  assert.deepEqual(first, { created: true, purchaseId: "1" });
  assert.deepEqual(second, { created: false, purchaseId: "1" });
  const missing = await saveCheckoutPurchase({ ...parsed.data, packSlug: "inconnu" }, deps);
  assert.deepEqual(missing, { error: "Pack introuvable." });
});

test("packsGrantedByPurchase débloque le pack acheté et accepte une table d'inclusion future", async () => {
  assert.deepEqual(await packsGrantedByPurchase({ packId: "7" }), ["7"]);
  const granted = await packsGrantedByPurchase(
    { packId: "9" },
    {
      listIncludedPackIds: async (bundleId) => {
        assert.equal(bundleId, "9");
        return ["1", "2", "3"];
      },
    },
  );
  assert.deepEqual(granted, ["9", "1", "2", "3"]);
  assert.equal(fileIsInGrantedPacks({ packId: "2" }, granted), true);
  assert.equal(fileIsInGrantedPacks({ packId: "8" }, granted), false);
});

test("les jetons de téléchargement expirent et refusent une signature altérée", () => {
  process.env.AUTH_SECRET = "test-secret-achats-pdf";
  const token = createDownloadToken("15", 1_000_000, 60);
  assert.deepEqual(verifyDownloadToken(token, 1_000_010), { ok: true, purchaseId: "15" });
  assert.deepEqual(verifyDownloadToken(token, 1_000_061), { ok: false, reason: "expire" });
  assert.equal(verifyDownloadToken(token.slice(0, -2) + "xx", 1_000_010).ok, false);
  assert.equal(verifyDownloadToken("pasunjeton", 1_000_010).ok, false);
});

test("le texte de l'e-mail contient les liens et la page pour en demander de nouveaux", () => {
  const text = buildPurchaseEmailText({
    packs: [
      {
        title: "Flocons et bonhomme de neige",
        level: "PS",
        files: [
          { name: "Fiches", url: "https://exemple.test/api/pdf-prets/telecharger/1?jeton=abc" },
        ],
      },
    ],
    siteUrl: "https://exemple.test",
    hours: 48,
  });
  assert.match(text, /Flocons et bonhomme de neige \(PS\)/);
  assert.match(text, /telecharger\/1\?jeton=abc/);
  assert.match(text, /https:\/\/exemple\.test\/retrouver-achat/);
  assert.match(text, /48 heures/);
  assert.match(text, /Tu as un compte \? Connecte-toi pour retrouver tes PDF dans Mes achats/);
  assert.match(text, /https:\/\/exemple\.test\/teacher\/register/);
  assert.ok(!text.includes("\u2014"));
});

test("la demande de nouvel envoi ne révèle pas si l'e-mail a des achats", () => {
  assert.deepEqual(planPurchaseResend(2), { message: RESEND_PUBLIC_MESSAGE, send: true });
  assert.deepEqual(planPurchaseResend(0), { message: RESEND_PUBLIC_MESSAGE, send: false });
  assert.equal(planPurchaseResend(0).message, planPurchaseResend(3).message);
  assert.equal(isPurchaseEmail("lya@example.com"), true);
  assert.equal(isPurchaseEmail("pas un mail"), false);
  assert.equal(normalizePurchaseEmail("  Lya@Example.COM "), "lya@example.com");
});
