import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import {
  BUNDLE_VARIANT_KEY,
  bundleLabel,
  bundleSavingFor,
  buildGroupBundleOffer,
  buildVariants,
  parseBundlePriceInput,
  toPublicBundleOffer,
  variantsWithoutLegacyBundle,
} from "../../lib/packs/ready-pdf-pack-groups";
import { packPreviewUrls, type ReadyPdfPack } from "../../lib/packs/ready-pdf-packs";
import {
  createDownloadToken,
  fileIsInGrantedPacks,
  formatBundlePackIds,
  packsGrantedByPurchase,
  parseBundlePackIds,
  parseCompletedCheckoutSession,
  purchaseTitle,
  saveCheckoutPurchase,
  verifyDownloadToken,
  type CheckoutPurchaseData,
  type CheckoutPurchaseDeps,
} from "../../lib/packs/ready-pdf-purchases";

const root = path.resolve(import.meta.dirname, "../..");
const FLOCONS = { id: "7", slug: "flocons-bonhomme-neige", title: "Flocons et bonhomme de neige" };

let nextId = 100;
function pack(overrides: Partial<ReadyPdfPack> = {}): ReadyPdfPack {
  const id = String(nextId++);
  return {
    id,
    slug: `pack-${id}`,
    title: "Flocons et bonhomme de neige",
    level: "PS",
    description: "20 fiches.",
    pagesLabel: "20 fiches",
    priceCents: 350,
    visible: true,
    sortOrder: Number(id) * 10,
    files: [{ id: `f${id}`, name: "PDF", fileKey: `secret-${id}-${"b".repeat(24)}.pdf` }],
    previewKeys: [`/pdf-prets/pack-${id}.svg`],
    group: FLOCONS,
    groupOrder: 0,
    variantLabel: null,
    groupBundle: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function flocons() {
  return [
    pack({ slug: "flocons-bonhomme-gs", level: "GS", groupOrder: 30 }),
    pack({ slug: "flocons-bonhomme-ps", level: "PS", groupOrder: 10 }),
    pack({ slug: "flocons-bonhomme-ms", level: "MS", groupOrder: 20 }),
  ];
}

test("bundleLabel s'adapte au nombre de packs", () => {
  assert.equal(bundleLabel(2), "Les 2 niveaux");
  assert.equal(bundleLabel(3), "Les 3 niveaux");
  assert.equal(bundleLabel(4), "Les 4 niveaux");
  assert.equal(bundleLabel(9), "Tous les niveaux");
});

test("pas de lot sans prix de lot ou avec moins de 2 packs achetables", () => {
  assert.equal(buildGroupBundleOffer({ bundlePriceCents: null, packs: flocons() }), null);
  assert.equal(buildGroupBundleOffer({ bundlePriceCents: 0, packs: flocons() }), null);
  const lonely = [
    pack({ level: "PS" }),
    pack({ level: "MS", files: [] }),
    pack({ level: "GS", priceCents: null }),
  ];
  assert.equal(buildGroupBundleOffer({ bundlePriceCents: 500, packs: lonely }), null);
});

test("le lot Flocons réunit PS, MS, GS dans l'ordre, avec la somme et l'économie", () => {
  const offer = buildGroupBundleOffer({ bundlePriceCents: 890, packs: flocons() });
  assert.ok(offer);
  assert.equal(offer.key, BUNDLE_VARIANT_KEY);
  assert.equal(offer.label, "Les 3 niveaux");
  assert.deepEqual(
    offer.packs.map((item) => item.level),
    ["PS", "MS", "GS"],
  );
  assert.equal(offer.separateTotalCents, 1050);
  assert.equal(offer.savingCents, 160);
});

test("le lot ignore les packs masqués, sans PDF et l'ancien lot (pack séparé)", () => {
  const packs = [
    pack({ level: "PS", groupOrder: 10 }),
    pack({ level: "GS", groupOrder: 20 }),
    pack({ level: "MS", groupOrder: 15, visible: false }),
    pack({ level: "PS, MS, GS", groupBundle: true, priceCents: 800 }),
  ];
  const offer = buildGroupBundleOffer({ bundlePriceCents: 600, packs });
  assert.ok(offer);
  assert.equal(offer.label, "Les 2 niveaux");
  assert.deepEqual(
    offer.packs.map((item) => item.level),
    ["PS", "GS"],
  );
  assert.equal(offer.savingCents, 100);
  // Avec un prix de lot, l'ancienne vignette lot disparaît de la fiche.
  const variants = buildVariants(packs.filter((item) => item.visible));
  assert.equal(variants.filter((variant) => variant.bundle).length, 1);
  assert.equal(
    variantsWithoutLegacyBundle(variants, offer).filter((variant) => variant.bundle).length,
    0,
  );
  assert.equal(variantsWithoutLegacyBundle(variants, null).length, variants.length);
});

test("pas d'économie affichée si le lot n'est pas moins cher", () => {
  const packs = flocons();
  assert.equal(bundleSavingFor(1050, packs), null);
  assert.equal(bundleSavingFor(1200, packs), null);
  assert.equal(bundleSavingFor(null, packs), null);
  assert.equal(bundleSavingFor(900, [...packs, pack({ priceCents: null })]), null);
});

test("parseBundlePriceInput lit le prix saisi dans l'admin", () => {
  assert.deepEqual(parseBundlePriceInput(""), { ok: true, cents: null });
  assert.deepEqual(parseBundlePriceInput(null), { ok: true, cents: null });
  assert.deepEqual(parseBundlePriceInput("8,90"), { ok: true, cents: 890 });
  assert.deepEqual(parseBundlePriceInput("8.9 €"), { ok: true, cents: 890 });
  assert.deepEqual(parseBundlePriceInput(890), { ok: true, cents: 890 });
  assert.equal(parseBundlePriceInput("0").ok, false);
  assert.equal(parseBundlePriceInput("abc").ok, false);
  assert.equal(parseBundlePriceInput(-5).ok, false);
  assert.equal(parseBundlePriceInput({}).ok, false);
});

test("la vignette du lot envoyée au navigateur ne contient aucun fichier privé", () => {
  const packs = flocons();
  const offer = buildGroupBundleOffer({ bundlePriceCents: 890, packs });
  assert.ok(offer);
  const variants = buildVariants(packs);
  const pub = toPublicBundleOffer(offer, FLOCONS.slug, variants, packPreviewUrls);
  assert.deepEqual(pub.includes, ["Petite section", "Moyenne section", "Grande section"]);
  assert.equal(pub.pdfCount, 3);
  assert.equal(pub.previews.length, 3);
  assert.equal(pub.groupSlug, FLOCONS.slug);
  const json = JSON.stringify(pub);
  for (const item of packs) {
    for (const file of item.files) assert.ok(!json.includes(file.fileKey));
  }
  assert.ok(!json.includes("fileKey"));
});

test("parseBundlePackIds refuse les listes invalides", () => {
  assert.deepEqual(parseBundlePackIds("12,13,14"), ["12", "13", "14"]);
  assert.equal(formatBundlePackIds(["12", "13"]), "12,13");
  // Un seul pack : fin de lot pour une cliente qui avait déjà les autres niveaux.
  assert.deepEqual(parseBundlePackIds("12"), ["12"]);
  assert.equal(parseBundlePackIds(""), null);
  assert.equal(parseBundlePackIds("12,12"), null);
  assert.equal(parseBundlePackIds("12,abc"), null);
  assert.equal(parseBundlePackIds(42), null);
  assert.equal(parseBundlePackIds(Array.from({ length: 13 }, (_, i) => i + 1).join(",")), null);
});

const bundleSession = {
  id: "cs_test_lot123",
  payment_status: "paid",
  amount_total: 890,
  customer_details: { email: "Alya@Example.com" },
  metadata: { group_slug: "flocons-bonhomme-neige", bundle_pack_ids: "11,12,13" },
};

test("parseCompletedCheckoutSession lit une session de lot", () => {
  const parsed = parseCompletedCheckoutSession(
    "checkout.session.completed",
    bundleSession,
    false,
    false,
  );
  assert.deepEqual(parsed, {
    ok: true,
    data: {
      stripeSessionId: "cs_test_lot123",
      packSlug: "",
      groupSlug: "flocons-bonhomme-neige",
      bundlePackIds: ["11", "12", "13"],
      email: "alya@example.com",
      userId: null,
      amountCents: 890,
    },
  });
  const broken = parseCompletedCheckoutSession(
    "checkout.session.completed",
    {
      ...bundleSession,
      metadata: { group_slug: "flocons-bonhomme-neige", bundle_pack_ids: "11,abc" },
    },
    false,
    false,
  );
  assert.equal(broken.ok, false);
  const none = parseCompletedCheckoutSession(
    "checkout.session.completed",
    {
      ...bundleSession,
      metadata: {},
    },
    false,
    false,
  );
  assert.equal(none.ok, false);
});

function bundleDeps(
  store: Map<string, CheckoutPurchaseData & { id: string }>,
): CheckoutPurchaseDeps {
  let id = 1;
  return {
    findPackBySlug: async () => null,
    findUserById: async () => null,
    findUserByEmail: async (email) => (email === "alya@example.com" ? { id: "42" } : null),
    findGroupBySlug: async (slug) => (slug === "flocons-bonhomme-neige" ? { id: "7" } : null),
    filterExistingPackIds: async (ids) => ids.filter((item) => item !== "13"),
    createPurchase: async (data) => {
      const found = store.get(data.stripeSessionId);
      if (found) return { duplicateId: found.id };
      const created = { ...data, id: String(id++) };
      store.set(data.stripeSessionId, created);
      return { id: created.id };
    },
  };
}

test("un achat de lot enregistre un droit par pack, une seule fois par session", async () => {
  const parsed = parseCompletedCheckoutSession(
    "checkout.session.completed",
    bundleSession,
    false,
    false,
  );
  assert.ok(parsed.ok);
  if (!parsed.ok) return;
  const store = new Map<string, CheckoutPurchaseData & { id: string }>();
  const deps = bundleDeps(store);
  const first = await saveCheckoutPurchase(parsed.data, deps);
  const second = await saveCheckoutPurchase(parsed.data, deps);
  assert.deepEqual(first, { created: true, purchaseId: "1" });
  assert.deepEqual(second, { created: false, purchaseId: "1" });
  const saved = store.get("cs_test_lot123");
  assert.ok(saved);
  assert.equal(saved.packId, null);
  assert.equal(saved.bundleGroupId, "7");
  assert.deepEqual(saved.itemPackIds, ["11", "12"]);
  assert.equal(saved.userId, "42");
  assert.equal(saved.amountCents, 890);
});

test("un lot reste livré si le groupe a été supprimé, refusé si plus aucun pack", async () => {
  const parsed = parseCompletedCheckoutSession(
    "checkout.session.completed",
    {
      ...bundleSession,
      id: "cs_test_lot456",
      metadata: { group_slug: "ancien-groupe", bundle_pack_ids: "11,12" },
    },
    false,
    false,
  );
  assert.ok(parsed.ok);
  if (!parsed.ok) return;
  const store = new Map<string, CheckoutPurchaseData & { id: string }>();
  const result = await saveCheckoutPurchase(parsed.data, bundleDeps(store));
  assert.ok(!("error" in result));
  assert.equal(store.get("cs_test_lot456")?.bundleGroupId, null);
  const gone = await saveCheckoutPurchase(
    { ...parsed.data, stripeSessionId: "cs_test_lot789", bundlePackIds: ["13", "13"] },
    bundleDeps(store),
  );
  assert.deepEqual(gone, { error: "Lot introuvable." });
  const noDeps = await saveCheckoutPurchase(parsed.data, {
    ...bundleDeps(store),
    findGroupBySlug: undefined,
  });
  assert.deepEqual(noDeps, { error: "Lot introuvable." });
});

test("un achat de lot débloque les PDF de chaque pack, et seulement eux", async () => {
  const granted = await packsGrantedByPurchase({ packId: null, itemPackIds: ["11", "12", "13"] });
  assert.deepEqual(granted, ["11", "12", "13"]);
  assert.equal(fileIsInGrantedPacks({ packId: "12" }, granted), true);
  assert.equal(fileIsInGrantedPacks({ packId: "99" }, granted), false);
  // Un pack seul garde le comportement d'avant.
  assert.deepEqual(await packsGrantedByPurchase({ packId: "7" }), ["7"]);
  assert.deepEqual(await packsGrantedByPurchase({ packId: "7", itemPackIds: ["7"] }), ["7"]);
});

test("le jeton de téléchargement d'un lot porte l'achat, pas les fichiers", () => {
  const previous = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "secret-de-test";
  try {
    const token = createDownloadToken("55", 1_000);
    assert.deepEqual(verifyDownloadToken(token, 1_001), { ok: true, purchaseId: "55" });
  } finally {
    if (previous === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = previous;
  }
});

test("purchaseTitle nomme un pack seul ou un lot", () => {
  const packs = [
    { title: "Flocons", level: "PS" },
    { title: "Flocons", level: "MS" },
    { title: "Flocons", level: "GS" },
  ];
  assert.equal(
    purchaseTitle({ bundle: false, groupTitle: null, packs: [packs[0]] }),
    "Flocons (PS)",
  );
  assert.equal(
    purchaseTitle({ bundle: true, groupTitle: "Flocons et bonhomme de neige", packs }),
    "Flocons et bonhomme de neige (Les 3 niveaux)",
  );
  assert.equal(
    purchaseTitle({ bundle: true, groupTitle: null, packs: packs.slice(0, 2) }),
    "Flocons (Les 2 niveaux)",
  );
});

test("la migration du lot passe en dernier et ne supprime aucune donnée", () => {
  const dir = path.join(root, "prisma/migrations");
  const names = readdirSync(dir).sort();
  assert.ok((names.at(-1) ?? "") >= "20261111_ready_pdf_pack_group_bundles");
  assert.ok(names.includes("20261111_ready_pdf_pack_group_bundles"));
  const sql = readFileSync(
    path.join(dir, "20261111_ready_pdf_pack_group_bundles/migration.sql"),
    "utf8",
  );
  assert.match(sql, /ADD COLUMN `bundle_price_cents` INT UNSIGNED NULL/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS `ready_pdf_pack_purchase_items`/);
  assert.doesNotMatch(sql, /\bDROP\b/i);
  assert.doesNotMatch(sql, /\bDELETE\b(?! SET NULL| CASCADE| RESTRICT)/i);
  const schema = readFileSync(path.join(root, "prisma/schema.prisma"), "utf8");
  assert.match(schema, /bundle_price_cents/);
  assert.match(schema, /group_bundle/);
});

test("aucun tiret cadratin dans les fichiers du lot", () => {
  const files = [
    "lib/packs/ready-pdf-pack-groups.ts",
    "lib/packs/ready-pdf-purchases.ts",
    "lib/packs/ready-pdf-purchase-store.ts",
    "lib/packs/ready-pdf-pack-group-store.ts",
    "components/packs/ready-pdf-product.tsx",
    "components/packs/ready-pdf-buy-button.tsx",
    "components/packs/ready-pdf-packs-section.tsx",
    "components/packs/ready-pdf-purchase-status.tsx",
    "app/api/pdf-prets/checkout/route.ts",
    "app/(public)/packs/pdf/[slug]/page.tsx",
    "lib/auth/server-session.ts",
    "prisma/migrations/20261111_ready_pdf_pack_group_bundles/migration.sql",
  ];
  for (const file of files) {
    assert.ok(!readFileSync(path.join(root, file), "utf8").includes("\u2014"), file);
  }
  // Jamais de migrate deploy dans les scripts du projet.
  const pkg = readFileSync(path.join(root, "package.json"), "utf8");
  assert.ok(!pkg.includes("migrate deploy"));
});
