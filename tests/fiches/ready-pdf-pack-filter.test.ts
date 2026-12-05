import assert from "node:assert/strict";
import { test } from "node:test";

import {
  filterPurchasePacks,
  filterPurchases,
  matchesPackSearch,
  normalizeSearchText,
  PACK_LEVEL_FILTERS,
  packLevelMatches,
  packMatchesFilters,
  parsePackLevelFilter,
} from "../../lib/packs/ready-pdf-pack-filter";

test("normalizeSearchText retire les accents et ignore la casse", () => {
  assert.equal(normalizeSearchText("  Été  "), "ete");
  assert.equal(normalizeSearchText("Flocons"), "flocons");
  assert.equal(normalizeSearchText("NEIGE"), "neige");
});

test("parsePackLevelFilter n'accepte que Tous, PS, MS et GS", () => {
  assert.equal(parsePackLevelFilter(undefined), "");
  assert.equal(parsePackLevelFilter("tous"), "");
  assert.equal(parsePackLevelFilter("ps"), "PS");
  assert.equal(parsePackLevelFilter(["MS"]), "MS");
  assert.equal(parsePackLevelFilter("GS"), "GS");
  assert.equal(parsePackLevelFilter("CP"), "");
  assert.equal(parsePackLevelFilter("inconnu"), "");
});

test("les libellés de niveau sont en français et sans tiret long", () => {
  assert.deepEqual(
    PACK_LEVEL_FILTERS.map((option) => option.label),
    ["Tous", "PS", "MS", "GS"],
  );
  for (const option of PACK_LEVEL_FILTERS) {
    assert.ok(!option.label.includes("\u2014"));
    assert.ok(!option.value.includes("\u2014"));
  }
});

test("matchesPackSearch est insensible aux accents et demande tous les mots", () => {
  const item = {
    title: "Flocons et bonhomme de neige",
    theme: "Hiver",
    description: "Fiches pour la période de l'été.",
  };
  assert.equal(matchesPackSearch(item, ""), true);
  assert.equal(matchesPackSearch(item, "  "), true);
  assert.equal(matchesPackSearch(item, "flocon"), true);
  assert.equal(matchesPackSearch(item, "NEIGE"), true);
  assert.equal(matchesPackSearch(item, "été"), true);
  assert.equal(matchesPackSearch(item, "ete"), true);
  assert.equal(matchesPackSearch(item, "flocon neige"), true);
  assert.equal(matchesPackSearch(item, "hiver"), true);
  assert.equal(matchesPackSearch(item, "automne"), false);
  assert.equal(matchesPackSearch(item, "flocon automne"), false);
});

test("packLevelMatches reconnaît un niveau seul ou composé", () => {
  assert.equal(packLevelMatches("PS", ""), true);
  assert.equal(packLevelMatches("PS", "PS"), true);
  assert.equal(packLevelMatches("ps", "PS"), true);
  assert.equal(packLevelMatches("MS-GS", "MS"), true);
  assert.equal(packLevelMatches("MS-GS", "GS"), true);
  assert.equal(packLevelMatches("MS-GS", "PS"), false);
  assert.equal(packLevelMatches("PS / MS", "PS"), true);
  assert.equal(packLevelMatches("Petite section", "PS"), false);
  assert.equal(packLevelMatches("GS", "MS"), false);
});

test("packMatchesFilters combine recherche et niveau", () => {
  const flocons = {
    title: "Flocons et bonhomme de neige",
    theme: "Hiver",
    description: "Le même thème en trois niveaux.",
    levels: ["PS", "MS", "GS"],
  };
  const lettres = {
    title: "Lettres de l'alphabet",
    theme: "Lettres",
    description: "Tracer les lettres.",
    levels: ["GS"],
  };
  assert.equal(packMatchesFilters(flocons, "flocon", ""), true);
  assert.equal(packMatchesFilters(flocons, "flocon", "PS"), true);
  assert.equal(packMatchesFilters(lettres, "flocon", ""), false);
  assert.equal(packMatchesFilters(lettres, "", "PS"), false);
  assert.equal(packMatchesFilters(lettres, "lettres", "GS"), true);
  assert.equal(packMatchesFilters(lettres, "alphabet", "MS"), false);
});

test("filterPurchases garde les packs d'un lot selon le mot et le niveau", () => {
  const purchases = [
    {
      id: "1",
      title: "Flocons et bonhomme de neige (Les 3 niveaux)",
      packs: [
        { id: "a", title: "Flocons PS", level: "PS" },
        { id: "b", title: "Flocons MS", level: "MS" },
        { id: "c", title: "Flocons GS", level: "GS" },
      ],
    },
    {
      id: "2",
      title: "Lettres de l'alphabet (GS)",
      packs: [{ id: "d", title: "Lettres de l'alphabet", level: "GS" }],
    },
  ];

  const byWord = filterPurchases(purchases, "flocon", "");
  assert.equal(byWord.length, 1);
  assert.equal(byWord[0].id, "1");
  assert.equal(byWord[0].packs.length, 3);

  const byLevel = filterPurchases(purchases, "", "GS");
  assert.equal(byLevel.length, 2);
  assert.deepEqual(
    byLevel.map((purchase) => purchase.packs.map((pack) => pack.level)),
    [["GS"], ["GS"]],
  );

  const both = filterPurchases(purchases, "flocon", "MS");
  assert.equal(both.length, 1);
  assert.deepEqual(
    both[0].packs.map((pack) => pack.id),
    ["b"],
  );

  const none = filterPurchases(purchases, "pirates", "");
  assert.equal(none.length, 0);

  const packOnly = filterPurchasePacks(purchases[0], "flocon", "PS");
  assert.deepEqual(
    packOnly.map((pack) => pack.id),
    ["a"],
  );
});
