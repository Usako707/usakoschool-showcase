import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";

import { parsePackForm } from "../../lib/packs/ready-pdf-pack-form";
import {
  buildCatalogEntries,
  buildVariants,
  bundleSavingsCents,
  groupPageHref,
  groupPriceSummary,
  levelLongLabel,
  parseGroupMembers,
  pickVariant,
  sortGroupPacks,
  toPublicVariant,
  validateGroupFields,
  variantsBadge,
} from "../../lib/packs/ready-pdf-pack-groups";
import type { ReadyPdfPack } from "../../lib/packs/ready-pdf-packs";

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "../..");

const FLOCONS = { id: "7", slug: "flocons-bonhomme-neige", title: "Flocons et bonhomme de neige" };

let nextId = 1;
function pack(overrides: Partial<ReadyPdfPack> = {}): ReadyPdfPack {
  const id = String(nextId++);
  return {
    id,
    slug: `pack-${id}`,
    title: "Pack",
    level: "PS",
    description: "20 fiches.",
    pagesLabel: "20 fiches + corrigés",
    priceCents: 350,
    visible: true,
    sortOrder: Number(id) * 10,
    files: [{ id: `f${id}`, name: "PDF", fileKey: `pack-${"a".repeat(32)}.pdf` }],
    previewKeys: [`/pdf-prets/pack-${id}.svg`],
    group: null,
    groupOrder: 0,
    variantLabel: null,
    groupBundle: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function winterPacks() {
  return {
    gs: pack({ slug: "flocons-bonhomme-gs", level: "GS", group: FLOCONS, groupOrder: 30 }),
    ps: pack({ slug: "flocons-bonhomme-ps", level: "PS", group: FLOCONS, groupOrder: 10 }),
    ms: pack({ slug: "flocons-bonhomme-ms", level: "MS", group: FLOCONS, groupOrder: 20 }),
  };
}

test("levelLongLabel donne le nom complet des niveaux connus", () => {
  assert.equal(levelLongLabel("PS"), "Petite section");
  assert.equal(levelLongLabel("ms"), "Moyenne section");
  assert.equal(levelLongLabel(" GS "), "Grande section");
  assert.equal(levelLongLabel("MS-GS"), "Moyenne et grande section");
  assert.equal(levelLongLabel("Tous niveaux"), "Tous niveaux");
});

test("buildVariants range les niveaux et met le lot en dernier", () => {
  const { ps, ms, gs } = winterPacks();
  const bundle = pack({
    slug: "flocons-bonhomme-lot",
    level: "PS-MS-GS",
    group: FLOCONS,
    groupOrder: 0,
    groupBundle: true,
    priceCents: 900,
  });
  const variants = buildVariants([bundle, gs, ms, ps]);
  assert.deepEqual(
    variants.map((variant) => [variant.key, variant.label]),
    [
      ["ps", "Petite section"],
      ["ms", "Moyenne section"],
      ["gs", "Grande section"],
      ["lot", "Les 3 niveaux"],
    ],
  );
  assert.equal(variantsBadge(variants), "PS, MS, GS");
  assert.equal(bundleSavingsCents(variants), 150);
});

test("buildVariants garde le nom saisi et évite deux fois la même clé", () => {
  const a = pack({ slug: "a", level: "MS", variantLabel: "MS (version courte)", groupOrder: 10 });
  const b = pack({ slug: "b", level: "MS", groupOrder: 20 });
  const variants = buildVariants([a, b]);
  assert.deepEqual(
    variants.map((variant) => variant.key),
    ["ms", "ms-b"],
  );
  assert.equal(variants[0].label, "MS (version courte)");
});

test("sortGroupPacks départage par ordre de boutique puis id", () => {
  const a = pack({ groupOrder: 10, sortOrder: 50 });
  const b = pack({ groupOrder: 10, sortOrder: 20 });
  assert.deepEqual(
    sortGroupPacks([a, b]).map((item) => item.id),
    [b.id, a.id],
  );
});

test("pickVariant suit ?niveau= et choisit le premier niveau par défaut", () => {
  const { ps, ms, gs } = winterPacks();
  const bundle = pack({ level: "PS-MS-GS", group: FLOCONS, groupBundle: true, groupOrder: 0 });
  const variants = buildVariants([bundle, ps, ms, gs]);
  assert.equal(pickVariant(variants, "ms")?.pack.id, ms.id);
  assert.equal(pickVariant(variants, "GS")?.pack.id, gs.id);
  assert.equal(pickVariant(variants, ["lot", "ps"])?.pack.id, bundle.id);
  assert.equal(pickVariant(variants, "inconnu")?.pack.id, ps.id);
  assert.equal(pickVariant(variants, undefined)?.pack.id, ps.id);
  assert.equal(pickVariant([], "ps"), null);
});

test("groupPriceSummary affiche Dès seulement si les prix diffèrent", () => {
  const { ps, ms, gs } = winterPacks();
  assert.deepEqual(groupPriceSummary(buildVariants([ps, ms, gs])), { cents: 350, from: false });
  const cheaper = { ...ps, priceCents: 290 };
  assert.deepEqual(groupPriceSummary(buildVariants([cheaper, ms, gs])), {
    cents: 290,
    from: true,
  });
  const unpriced = [ps, ms].map((item) => ({ ...item, priceCents: null }));
  assert.deepEqual(groupPriceSummary(buildVariants(unpriced)), { cents: null, from: false });
});

test("bundleSavingsCents ne calcule rien sans lot ou avec un prix manquant", () => {
  const { ps, ms } = winterPacks();
  assert.equal(bundleSavingsCents(buildVariants([ps, ms])), null);
  const bundle = pack({ group: FLOCONS, groupBundle: true, priceCents: 600 });
  assert.equal(bundleSavingsCents(buildVariants([{ ...ps, priceCents: null }, ms, bundle])), null);
  assert.equal(bundleSavingsCents(buildVariants([ps, ms, { ...bundle, priceCents: 800 }])), null);
});

test("buildCatalogEntries fait une carte par groupe à la place du premier pack", () => {
  const noel = pack({ slug: "noel-ms-gs", sortOrder: 10 });
  const { ps, ms, gs } = winterPacks();
  const lettres = pack({ slug: "lettres-alphabet-gs" });
  const entries = buildCatalogEntries([noel, gs, ps, lettres, ms]);
  assert.deepEqual(
    entries.map((entry) =>
      entry.kind === "pack" ? entry.pack.slug : `groupe:${entry.group.slug}`,
    ),
    ["noel-ms-gs", "groupe:flocons-bonhomme-neige", "lettres-alphabet-gs"],
  );
  const group = entries[1];
  assert.equal(group.kind, "group");
  if (group.kind === "group") {
    assert.deepEqual(
      group.variants.map((variant) => variant.key),
      ["ps", "ms", "gs"],
    );
  }
});

test("buildCatalogEntries laisse les packs sans groupe exactement comme avant", () => {
  const packs = [pack(), pack(), pack()];
  const entries = buildCatalogEntries(packs);
  assert.deepEqual(
    entries,
    packs.map((item) => ({ kind: "pack", pack: item })),
  );
});

test("groupPageHref construit une adresse partageable", () => {
  assert.equal(groupPageHref("flocons-bonhomme-neige"), "/packs/pdf/flocons-bonhomme-neige");
  assert.equal(
    groupPageHref("flocons-bonhomme-neige", "ms"),
    "/packs/pdf/flocons-bonhomme-neige?niveau=ms",
  );
});

test("toPublicVariant n'envoie jamais les noms des fichiers PDF privés", () => {
  const { ps } = winterPacks();
  const [variant] = buildVariants([ps]);
  const shown = toPublicVariant(variant, ["/pdf-prets/a.svg"], true);
  assert.equal(shown.pdfCount, 1);
  assert.ok(!JSON.stringify(shown).includes("pack-aaaa"));
  assert.equal(shown.slug, "flocons-bonhomme-ps");
});

test("validateGroupFields contrôle le nom et déduit l'identifiant", () => {
  const ok = validateGroupFields({ title: " Flocons et bonhomme de neige ", slug: "" });
  assert.deepEqual(ok, {
    ok: true,
    fields: { title: "Flocons et bonhomme de neige", slug: "flocons-et-bonhomme-de-neige" },
  });
  assert.equal(validateGroupFields({ title: "", slug: "" }).ok, false);
  assert.equal(validateGroupFields({ title: "Neige", slug: "Pas bon !" }).ok, false);
});

test("parseGroupMembers lit l'ordre, les noms et refuse deux lots", () => {
  const ok = parseGroupMembers([
    { id: "3", variantLabel: " Petite section ", bundle: false },
    { id: "1", variantLabel: "", bundle: false },
    { id: "3", variantLabel: "doublon" },
    { id: "9", bundle: true },
  ]);
  assert.deepEqual(ok, {
    ok: true,
    members: [
      { id: "3", variantLabel: "Petite section", bundle: false },
      { id: "1", variantLabel: null, bundle: false },
      { id: "9", variantLabel: null, bundle: true },
    ],
  });
  assert.equal(parseGroupMembers("pas une liste").ok, false);
  assert.equal(parseGroupMembers([{ id: "abc" }]).ok, false);
  assert.equal(parseGroupMembers([{ id: "1", variantLabel: "x".repeat(61) }]).ok, false);
  assert.equal(
    parseGroupMembers([
      { id: "1", bundle: true },
      { id: "2", bundle: true },
    ]).ok,
    false,
  );
  assert.equal(
    parseGroupMembers(Array.from({ length: 13 }, (_, i) => ({ id: String(i + 1) }))).ok,
    false,
  );
});

function formData(entries: Record<string, string>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(entries)) form.append(name, value);
  return form;
}

const BASE_FIELDS = { title: "Flocons", level: "PS", description: "20 fiches.", price: "3,50" };

test("parsePackForm lit le groupe de niveaux choisi pour un pack ajouté à la main", () => {
  const grouped = parsePackForm(
    formData({ ...BASE_FIELDS, groupId: "7", variantLabel: " Petite section ", groupBundle: "1" }),
  );
  assert.ok(grouped.ok);
  if (grouped.ok) {
    assert.deepEqual(grouped.data.group, {
      groupId: "7",
      variantLabel: "Petite section",
      groupBundle: true,
    });
  }

  const alone = parsePackForm(
    formData({ ...BASE_FIELDS, variantLabel: "ignoré", groupBundle: "1" }),
  );
  assert.ok(alone.ok);
  if (alone.ok) {
    assert.deepEqual(alone.data.group, { groupId: null, variantLabel: null, groupBundle: false });
  }

  assert.equal(parsePackForm(formData({ ...BASE_FIELDS, groupId: "abc" })).ok, false);
  assert.equal(
    parsePackForm(formData({ ...BASE_FIELDS, groupId: "7", variantLabel: "x".repeat(61) })).ok,
    false,
  );
});

test("l'import regroupe les packs hiver PS, MS et GS", () => {
  const { PACKS, GROUPS } = require("../../scripts/seed-ready-pdf-packs.cjs") as {
    PACKS: { slug: string; level: string }[];
    GROUPS: { slug: string; title: string; packs: string[] }[];
  };
  const flocons = GROUPS.find((group) => group.slug === "flocons-bonhomme-neige");
  assert.ok(flocons);
  assert.deepEqual(flocons.packs, [
    "flocons-bonhomme-ps",
    "flocons-bonhomme-ms",
    "flocons-bonhomme-gs",
  ]);
  const slugs = new Set(PACKS.map((item) => item.slug));
  for (const group of GROUPS) {
    assert.ok(!slugs.has(group.slug), `${group.slug} est déjà un pack`);
    for (const slug of group.packs) assert.ok(slugs.has(slug), slug);
  }
});

test("la migration des groupes passe après les migrations existantes", () => {
  const dir = path.join(root, "prisma/migrations");
  const names = readdirSync(dir).sort();
  assert.ok(names.includes("20261109_ready_pdf_pack_groups"));
  assert.ok((names.at(-1) ?? "") >= "20261109_ready_pdf_pack_groups");
  const sql = readFileSync(path.join(dir, "20261109_ready_pdf_pack_groups/migration.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS `ready_pdf_pack_groups`/);
  assert.match(sql, /ON DELETE SET NULL/);
  assert.ok(existsSync(path.join(root, "prisma/schema.prisma")));
});
