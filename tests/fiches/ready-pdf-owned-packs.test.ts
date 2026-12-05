import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buyerBundlePrice,
  ownedPacksFromPurchases,
  ownsPack,
  parseCompletedCheckoutSession,
  saveCheckoutPurchase,
  STRIPE_MIN_AMOUNT_CENTS,
  type CheckoutPurchaseData,
  type CheckoutPurchaseDeps,
} from "../../lib/packs/ready-pdf-purchases";

// Packs du lot Flocons : PS, MS, GS à 3,50 € pièce, lot à 8,90 €.
const PACKS = [
  { id: "11", priceCents: 350 },
  { id: "12", priceCents: 350 },
  { id: "13", priceCents: 350 },
];

test("ownedPacksFromPurchases : pack seul avec montant payé, pack d'un lot sans montant", () => {
  const owned = ownedPacksFromPurchases([
    { packId: "11", amountCents: 290 },
    { packId: null, amountCents: 890, itemPackIds: ["11", "12"] },
    { packId: "11", amountCents: 350 },
  ]);
  assert.equal(owned.get("11"), 350);
  assert.equal(owned.get("12"), null);
  assert.ok(ownsPack(owned, "12"));
  assert.ok(!ownsPack(owned, "13"));
  assert.ok(!ownsPack(null, "11"));
});

test("sans achat du groupe : prix du lot normal", () => {
  const price = buyerBundlePrice({ bundlePriceCents: 890, packs: PACKS, owned: new Map() });
  assert.deepEqual(price, {
    kind: "offer",
    priceCents: 890,
    originalCents: 890,
    creditCents: 0,
    ownedPackIds: [],
    remainingPackIds: ["11", "12", "13"],
  });
  assert.equal(buyerBundlePrice({ bundlePriceCents: 890, packs: PACKS }).kind, "offer");
});

test("PS déjà acheté : le montant payé est déduit du lot", () => {
  const owned = ownedPacksFromPurchases([{ packId: "11", amountCents: 300 }]);
  const price = buyerBundlePrice({ bundlePriceCents: 890, packs: PACKS, owned });
  assert.equal(price.kind, "offer");
  if (price.kind !== "offer") return;
  assert.equal(price.priceCents, 590);
  assert.equal(price.creditCents, 300);
  assert.deepEqual(price.ownedPackIds, ["11"]);
  assert.deepEqual(price.remainingPackIds, ["12", "13"]);
});

test("pack possédé via un lot : on déduit son prix actuel", () => {
  const owned = ownedPacksFromPurchases([{ packId: null, amountCents: 600, itemPackIds: ["11"] }]);
  const price = buyerBundlePrice({ bundlePriceCents: 890, packs: PACKS, owned });
  assert.equal(price.kind === "offer" && price.priceCents, 540);
});

test("jamais plus cher que les packs restants achetés un par un", () => {
  // Pack PS payé en promo à 1 € : 8,90 - 1 = 7,90 > 2 x 3,50. On plafonne à 7,00.
  const owned = ownedPacksFromPurchases([{ packId: "11", amountCents: 100 }]);
  const price = buyerBundlePrice({ bundlePriceCents: 890, packs: PACKS, owned });
  assert.equal(price.kind === "offer" && price.priceCents, 700);
});

test("jamais sous le minimum Stripe (50 centimes)", () => {
  const owned = ownedPacksFromPurchases([
    { packId: "11", amountCents: 500 },
    { packId: "12", amountCents: 500 },
  ]);
  const price = buyerBundlePrice({ bundlePriceCents: 890, packs: PACKS, owned });
  assert.equal(price.kind === "offer" && price.priceCents, STRIPE_MIN_AMOUNT_CENTS);
  assert.deepEqual(price.kind === "offer" && price.remainingPackIds, ["13"]);
});

test("tout le groupe déjà acheté : plus de lot proposé", () => {
  const owned = ownedPacksFromPurchases([
    { packId: "11", amountCents: 350 },
    { packId: null, amountCents: 590, itemPackIds: ["12", "13"] },
  ]);
  const price = buyerBundlePrice({ bundlePriceCents: 890, packs: PACKS, owned });
  assert.deepEqual(price, { kind: "all-owned", ownedPackIds: ["11", "12", "13"] });
});

// Webhook : fin de lot payée avec un seul pack, et pack acheté seul entre-temps.
function deps(
  store: Map<string, CheckoutPurchaseData & { id: string }>,
  ownedIds: string[],
): CheckoutPurchaseDeps {
  let id = 1;
  return {
    findPackBySlug: async () => null,
    findUserById: async (userId) => (userId === "42" ? { id: "42" } : null),
    findUserByEmail: async () => null,
    findGroupBySlug: async () => ({ id: "7" }),
    filterExistingPackIds: async (ids) => ids,
    listOwnedPackIds: async () => ownedIds,
    createPurchase: async (data) => {
      const found = store.get(data.stripeSessionId);
      if (found) return { duplicateId: found.id };
      const created = { ...data, id: String(id++) };
      store.set(data.stripeSessionId, created);
      return { id: created.id };
    },
  };
}

function session(id: string, packIds: string) {
  return parseCompletedCheckoutSession(
    "checkout.session.completed",
    {
      id,
      payment_status: "paid",
      amount_total: 540,
      client_reference_id: "42",
      customer_details: { email: "alya@example.com" },
      metadata: { group_slug: "flocons-bonhomme-neige", bundle_pack_ids: packIds },
    },
    false,
    false,
  );
}

test("webhook : fin de lot avec les seuls packs restants, sans droit en double", async () => {
  const parsed = session("cs_test_fin1", "12,13");
  assert.ok(parsed.ok);
  if (!parsed.ok) return;
  const store = new Map<string, CheckoutPurchaseData & { id: string }>();
  // MS acheté seul dans un autre onglet entre le paiement et le webhook.
  const first = await saveCheckoutPurchase(parsed.data, deps(store, ["11", "12"]));
  assert.deepEqual(first, { created: true, purchaseId: "1" });
  assert.deepEqual(store.get("cs_test_fin1")?.itemPackIds, ["13"]);
  assert.equal(store.get("cs_test_fin1")?.amountCents, 540);
});

test("webhook rejoué : idempotent, même si les packs sont désormais possédés", async () => {
  const parsed = session("cs_test_fin2", "13");
  assert.ok(parsed.ok);
  if (!parsed.ok) return;
  const store = new Map<string, CheckoutPurchaseData & { id: string }>();
  const first = await saveCheckoutPurchase(parsed.data, deps(store, ["11", "12"]));
  const again = await saveCheckoutPurchase(parsed.data, deps(store, ["11", "12", "13"]));
  assert.deepEqual(first, { created: true, purchaseId: "1" });
  assert.equal("created" in again && again.created, false);
  assert.equal(store.size, 1);
  assert.deepEqual(store.get("cs_test_fin2")?.itemPackIds, ["13"]);
});
