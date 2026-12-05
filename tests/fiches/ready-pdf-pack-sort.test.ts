import assert from "node:assert/strict";
import { test } from "node:test";

import { buildCatalogEntries } from "../../lib/packs/ready-pdf-pack-groups";
import {
  levelSortRank,
  PACK_SORTS,
  packsListingHref,
  parsePackSort,
  sortCatalogEntries,
} from "../../lib/packs/ready-pdf-pack-sort";
import type { ReadyPdfPack } from "../../lib/packs/ready-pdf-packs";

let nextId = 1;
function pack(overrides: Partial<ReadyPdfPack> = {}): ReadyPdfPack {
  const id = String(nextId++);
  return {
    id,
    slug: `pack-${id}`,
    title: "Pack",
    level: "PS",
    description: "20 fiches.",
    pagesLabel: null,
    priceCents: 350,
    visible: true,
    sortOrder: Number(id) * 10,
    files: [],
    previewKeys: [],
    group: null,
    groupOrder: 0,
    variantLabel: null,
    groupBundle: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

test("parsePackSort retombe sur Nouveautés si la valeur est inconnue", () => {
  assert.equal(parsePackSort(undefined), "nouveautes");
  assert.equal(parsePackSort("prix-asc"), "prix-asc");
  assert.equal(parsePackSort(["prix-desc"]), "prix-desc");
  assert.equal(parsePackSort("niveau"), "niveau");
  assert.equal(parsePackSort("inconnu"), "nouveautes");
});

test("packsListingHref garde le tri dans l'adresse, avec le thème", () => {
  assert.equal(packsListingHref({ tri: "nouveautes" }), "/packs?tri=nouveautes");
  assert.equal(
    packsListingHref({ tri: "prix-asc", theme: "General" }),
    "/packs?theme=General&tri=prix-asc",
  );
  assert.equal(packsListingHref({ tri: "pas-bon" }), "/packs?tri=nouveautes");
});

test("levelSortRank range PS avant GS, puis l'élémentaire", () => {
  assert.ok(levelSortRank("PS") < levelSortRank("MS"));
  assert.ok(levelSortRank("MS") < levelSortRank("GS"));
  assert.ok(levelSortRank("PS-MS") > levelSortRank("PS"));
  assert.ok(levelSortRank("PS-MS") < levelSortRank("MS"));
  assert.ok(levelSortRank("GS") < levelSortRank("CP"));
  assert.ok(levelSortRank("Tous niveaux") > levelSortRank("GS"));
});

test("les libellés de tri sont en français et sans tiret long", () => {
  assert.deepEqual(
    PACK_SORTS.map((option) => option.label),
    ["Nouveautés", "Prix croissant", "Prix décroissant", "Niveau (PS → GS…)"],
  );
  for (const option of PACK_SORTS) {
    assert.ok(!option.label.includes("\u2014"));
  }
});

test("sortCatalogEntries trie par date d'ajout, plus récent d'abord", () => {
  const oldPack = pack({ slug: "ancien", title: "Ancien", createdAt: "2026-01-01T00:00:00.000Z" });
  const newPack = pack({ slug: "nouveau", title: "Nouveau", createdAt: "2026-11-01T00:00:00.000Z" });
  const midPack = pack({ slug: "milieu", title: "Milieu", createdAt: "2026-06-01T00:00:00.000Z" });
  const entries = sortCatalogEntries(buildCatalogEntries([oldPack, newPack, midPack]), "nouveautes");
  assert.deepEqual(
    entries.map((entry) => (entry.kind === "pack" ? entry.pack.slug : "")),
    ["nouveau", "milieu", "ancien"],
  );
});

test("sortCatalogEntries trie par prix et laisse les prix à venir à la fin", () => {
  const cheap = pack({ slug: "pas-cher", title: "A", priceCents: 290 });
  const expensive = pack({ slug: "cher", title: "B", priceCents: 790 });
  const soon = pack({ slug: "a-venir", title: "C", priceCents: null });
  const entries = [expensive, soon, cheap];
  assert.deepEqual(
    sortCatalogEntries(buildCatalogEntries(entries), "prix-asc").map((entry) =>
      entry.kind === "pack" ? entry.pack.slug : "",
    ),
    ["pas-cher", "cher", "a-venir"],
  );
  assert.deepEqual(
    sortCatalogEntries(buildCatalogEntries(entries), "prix-desc").map((entry) =>
      entry.kind === "pack" ? entry.pack.slug : "",
    ),
    ["cher", "pas-cher", "a-venir"],
  );
});

test("sortCatalogEntries trie par niveau scolaire, un groupe suit son niveau le plus tôt", () => {
  const flocons = { id: "1", slug: "flocons-bonhomme-neige", title: "Flocons et bonhomme de neige" };
  const gsAlone = pack({ slug: "lettres", title: "Lettres", level: "GS" });
  const groupGs = pack({
    slug: "flocons-bonhomme-gs",
    title: "Flocons",
    level: "GS",
    group: flocons,
    groupOrder: 30,
    createdAt: "2026-02-01T00:00:00.000Z",
  });
  const groupPs = pack({
    slug: "flocons-bonhomme-ps",
    title: "Flocons",
    level: "PS",
    group: flocons,
    groupOrder: 10,
    createdAt: "2026-01-01T00:00:00.000Z",
  });
  const msAlone = pack({ slug: "nombres", title: "Nombres", level: "MS" });
  const entries = sortCatalogEntries(
    buildCatalogEntries([gsAlone, groupGs, groupPs, msAlone]),
    "niveau",
  );
  assert.deepEqual(
    entries.map((entry) => (entry.kind === "pack" ? entry.pack.slug : `groupe:${entry.group.slug}`)),
    ["groupe:flocons-bonhomme-neige", "nombres", "lettres"],
  );
});
test("un groupe est aussi récent que sa variante la plus récente", () => {
  const flocons = { id: "1", slug: "flocons-bonhomme-neige", title: "Flocons et bonhomme de neige" };
  const groupOld = pack({
    slug: "flocons-bonhomme-ps",
    title: "Flocons",
    level: "PS",
    group: flocons,
    groupOrder: 10,
    createdAt: "2026-01-01T00:00:00.000Z",
  });
  const groupNew = pack({
    slug: "flocons-bonhomme-gs",
    title: "Flocons",
    level: "GS",
    group: flocons,
    groupOrder: 30,
    createdAt: "2026-11-01T00:00:00.000Z",
  });
  const midAlone = pack({ slug: "milieu", title: "Milieu", createdAt: "2026-06-01T00:00:00.000Z" });
  const entries = sortCatalogEntries(buildCatalogEntries([groupOld, groupNew, midAlone]), "nouveautes");
  assert.deepEqual(
    entries.map((entry) => (entry.kind === "pack" ? entry.pack.slug : `groupe:${entry.group.slug}`)),
    ["groupe:flocons-bonhomme-neige", "milieu"],
  );
});

