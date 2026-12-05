import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  cartTotalCents,
  combineCartLines,
  encodeCartMetadata,
  isCartMetadata,
  isCartPurchaseOf,
  MAX_CART_ITEMS,
  parseCartItems,
  parseCartPayment,
  parseCartWebhookEvent,
  type CartLine,
} from "../../lib/packs/ready-pdf-cart";
import {
  EMBEDDED_PAYMENT_SOURCE,
  saveCheckoutPurchase,
  type CheckoutPurchaseData,
  type CheckoutPurchaseDeps,
} from "../../lib/packs/ready-pdf-purchases";

const packPs: CartLine = {
  key: "pack:animaux-ps",
  kind: "pack",
  slug: "animaux-ps",
  packIds: ["3"],
  title: "Animaux (PS)",
  description: "",
  levels: ["PS"],
  amountCents: 490,
  fullPriceCents: null,
};
const packMeteo: CartLine = {
  ...packPs,
  key: "pack:meteo-gs",
  slug: "meteo-gs",
  packIds: ["9"],
  title: "Météo (GS)",
  levels: ["GS"],
  amountCents: 390,
};
const lotAnimaux: CartLine = {
  key: "lot:animaux",
  kind: "lot",
  slug: "animaux",
  packIds: ["3", "4", "5"],
  title: "Animaux (Les 3 niveaux)",
  description: "",
  levels: ["PS", "MS", "GS"],
  amountCents: 1190,
  fullPriceCents: null,
};

test("parseCartItems : formats inconnus ignorés, doublons retirés, 20 articles au plus", () => {
  const items = parseCartItems([
    { kind: "pack", slug: "animaux-ps" },
    { kind: "pack", slug: "animaux-ps" },
    { kind: "lot", groupSlug: "animaux" },
    { kind: "pack", slug: "../etc" },
    { kind: "autre", slug: "x" },
    "texte",
    null,
  ]);
  assert.deepEqual(items, [
    { kind: "pack", slug: "animaux-ps" },
    { kind: "lot", groupSlug: "animaux" },
  ]);
  assert.deepEqual(parseCartItems("pas une liste"), []);
  const many = Array.from({ length: 30 }, (_, index) => ({ kind: "pack", slug: `p-${index}` }));
  assert.equal(parseCartItems(many).length, MAX_CART_ITEMS);
});

test("lot et pack du même groupe : le pack est retiré, avec une explication", () => {
  const { lines, notes } = combineCartLines([packPs, packMeteo, lotAnimaux]);
  assert.deepEqual(
    lines.map((line) => line.key),
    ["pack:meteo-gs", "lot:animaux"],
  );
  assert.equal(notes.length, 1);
  assert.equal(notes[0].key, "pack:animaux-ps");
  assert.equal(notes[0].reason, "dans-le-lot");
  assert.match(notes[0].message, /déjà compris dans Animaux \(Les 3 niveaux\)/);
  assert.ok(!notes[0].message.includes("\u2014"));
  assert.equal(cartTotalCents(lines), 390 + 1190);
});

test("un pack déjà acheté n'est pas dans le lot réduit : il n'est pas retiré pour autant", () => {
  // Lot réduit : la cliente a déjà le PS, le lot ne compte plus que MS et GS.
  const reduced = { ...lotAnimaux, packIds: ["4", "5"], amountCents: 790, fullPriceCents: 1190 };
  const other = { ...packPs, key: "pack:autre", packIds: ["99"] };
  const { lines, notes } = combineCartLines([other, reduced]);
  assert.equal(lines.length, 2);
  assert.equal(notes.length, 0);
});

test("metadata du panier : aller-retour et un achat par ligne", () => {
  const metadata = encodeCartMetadata([packMeteo, lotAnimaux]);
  assert.deepEqual(metadata, {
    cart_count: "2",
    line_0: "pack|meteo-gs|390",
    line_1: "lot|animaux|3,4,5|1190",
  });
  assert.equal(isCartMetadata(metadata), true);
  assert.equal(isCartMetadata({ pack_slug: "x" }), false);
  const parsed = parseCartPayment({
    reference: "pi_3Abc",
    metadata,
    amountCents: 1580,
    email: "Maman@Exemple.fr",
    userId: "42",
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.data.length, 2);
  assert.deepEqual(parsed.data[0], {
    stripeSessionId: "pi_3Abc:0",
    packSlug: "meteo-gs",
    email: "maman@exemple.fr",
    userId: "42",
    amountCents: 390,
  });
  assert.equal(parsed.data[1].stripeSessionId, "pi_3Abc:1");
  assert.equal(parsed.data[1].groupSlug, "animaux");
  assert.deepEqual(parsed.data[1].bundlePackIds, ["3", "4", "5"]);
  assert.equal(parsed.data[1].amountCents, 1190);
  assert.equal(isCartPurchaseOf("pi_3Abc:1", "pi_3Abc"), true);
  assert.equal(isCartPurchaseOf("pi_3Abcd:1", "pi_3Abc"), false);
});

test("montant payé différent du total des lignes : rien n'est débloqué", () => {
  const parsed = parseCartPayment({
    reference: "pi_3Abc",
    metadata: encodeCartMetadata([packMeteo, lotAnimaux]),
    amountCents: 100,
    email: "maman@exemple.fr",
    userId: null,
  });
  assert.equal(parsed.ok, false);
});

const cartIntent = {
  id: "pi_3Cart123",
  object: "payment_intent",
  status: "succeeded",
  livemode: false,
  amount_received: 1580,
  currency: "eur",
  receipt_email: "maman@exemple.fr",
  metadata: {
    source: EMBEDDED_PAYMENT_SOURCE,
    email: "maman@exemple.fr",
    ...encodeCartMetadata([packMeteo, lotAnimaux]),
  },
};

test("webhook payment_intent.succeeded d'un panier : toutes les lignes", () => {
  const parsed = parseCartWebhookEvent("payment_intent.succeeded", cartIntent, false, false);
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.equal(parsed.data.length, 2);
  const live = parseCartWebhookEvent("payment_intent.succeeded", cartIntent, true, false);
  assert.equal(live.ok, false);
  const foreign = parseCartWebhookEvent(
    "payment_intent.succeeded",
    { ...cartIntent, metadata: { ...cartIntent.metadata, source: "autre" } },
    false,
    false,
  );
  assert.equal(foreign.ok, false);
  if (!foreign.ok) assert.equal(foreign.ignore, true);
});

test("webhook checkout.session.completed d'un panier (page Stripe Checkout)", () => {
  const parsed = parseCartWebhookEvent(
    "checkout.session.completed",
    {
      id: "cs_test_cart1",
      payment_status: "paid",
      amount_total: 1580,
      customer_details: { email: "maman@exemple.fr" },
      client_reference_id: "7",
      metadata: encodeCartMetadata([packMeteo, lotAnimaux]),
    },
    false,
    false,
  );
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.deepEqual(
    parsed.data.map((line) => line.stripeSessionId),
    ["cs_test_cart1:0", "cs_test_cart1:1"],
  );
  assert.equal(parsed.data[0].userId, "7");
});

test("panier : le mode de l'evenement doit correspondre a celui de la cle", () => {
  const sessionPanier = {
    id: "cs_live_cart9",
    payment_status: "paid",
    amount_total: 1580,
    livemode: true,
    customer_details: { email: "maman@exemple.fr" },
    client_reference_id: "7",
    metadata: encodeCartMetadata([packMeteo, lotAnimaux]),
  };

  // Instance en mode reel : la session reelle passe.
  const reel = parseCartWebhookEvent("checkout.session.completed", sessionPanier, true, true);
  assert.equal(reel.ok, true);

  // La meme session reelle sur une instance en mode test : refusee.
  const melange = parseCartWebhookEvent("checkout.session.completed", sessionPanier, true, false);
  assert.equal(melange.ok, false);

  // L'evenement dit test, l'objet dit reel : refuse aussi.
  const incoherent = parseCartWebhookEvent(
    "checkout.session.completed",
    sessionPanier,
    false,
    false,
  );
  assert.equal(incoherent.ok, false);
});

test("webhook rejoué : chaque ligne du panier n'est écrite qu'une fois", async () => {
  const parsed = parseCartWebhookEvent("payment_intent.succeeded", cartIntent, false, false);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const saved = new Map<string, CheckoutPurchaseData>();
  const deps: CheckoutPurchaseDeps = {
    findPackBySlug: async () => ({ id: "9" }),
    findGroupBySlug: async () => ({ id: "1" }),
    filterExistingPackIds: async (ids) => ids,
    findUserById: async (id) => ({ id }),
    findUserByEmail: async () => null,
    createPurchase: async (data) => {
      if (saved.has(data.stripeSessionId)) return { duplicateId: data.stripeSessionId };
      saved.set(data.stripeSessionId, data);
      return { id: data.stripeSessionId };
    },
  };
  for (let round = 0; round < 2; round += 1) {
    for (const line of parsed.data) await saveCheckoutPurchase(line, deps);
  }
  assert.equal(saved.size, 2);
  assert.equal(saved.get("pi_3Cart123:1")?.itemPackIds?.length, 3);
});

test("aucun tiret cadratin dans le panier", () => {
  for (const file of [
    "lib/packs/ready-pdf-cart.ts",
    "lib/packs/ready-pdf-cart-items.ts",
    "lib/packs/ready-pdf-cart-client.ts",
    "lib/packs/ready-pdf-cart-store.ts",
    "components/packs/ready-pdf-cart.tsx",
    "components/packs/ready-pdf-payment-modal.tsx",
    "components/packs/ready-pdf-purchase-status.tsx",
    "app/api/pdf-prets/panier/route.ts",
    "app/api/pdf-prets/paiement/route.ts",
    "app/api/pdf-prets/checkout/route.ts",
  ]) {
    assert.ok(!readFileSync(file, "utf8").includes("\u2014"), file);
  }
});

test("ajout au panier : pas d'ouverture du tiroir, rebond et petit message", () => {
  const cart = readFileSync("components/packs/ready-pdf-cart.tsx", "utf8");
  const store = readFileSync("lib/packs/ready-pdf-cart-client.ts", "utf8");
  assert.doesNotMatch(cart, /openCart|CART_OPEN_EVENT/);
  assert.doesNotMatch(store, /openCart|CART_OPEN_EVENT/);
  assert.match(store, /dispatchEvent\(new Event\(CART_ADDED_EVENT\)\)/);
  assert.match(cart, /Ajouté au panier ✓/);
  assert.match(cart, /safe-area-inset-bottom/);
  const css = readFileSync("app/globals.css", "utf8");
  assert.match(css, /@keyframes usako-panier-rebond/);
  assert.match(css, /prefers-reduced-motion/);
});
