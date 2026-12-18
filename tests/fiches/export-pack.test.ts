import { atelierFicheEntitlements } from "../../lib/fiches/access";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { createRng, shuffle } from "../../lib/coloriages/rng";
import { wordsForPack } from "../../lib/packs/etsy/activities";
import { buildThemedPack } from "../../lib/packs/etsy/assemble";
import { loadPackConfig, loadStyle } from "../../lib/packs/etsy/config";
import { buildListing } from "../../lib/packs/etsy/listing";
import { unalignAnswers } from "../../lib/packs/etsy/number-pack";
import { generateVocabSheet } from "../../lib/vocabulaire/generate";
import { labelsForPage } from "../../lib/vocabulaire/pdf";

const ROOT = process.cwd();

function filesUnder(relative: string): string[] {
  const absolute = path.join(ROOT, relative);
  const info = statSync(absolute);
  if (info.isFile()) return [absolute];
  const found: string[] = [];
  for (const entry of readdirSync(absolute)) {
    const next = path.join(absolute, entry);
    if (statSync(next).isDirectory()) found.push(...filesUnder(path.relative(ROOT, next)));
    else found.push(next);
  }
  return found;
}

test("le code du pack n'utilise pas le tiret long", () => {
  const banned = ["\u2014", "\u2013"];
  const roots = ["lib/packs/etsy", "scripts/export-pack.ts", "packs"];
  for (const root of roots) {
    for (const file of filesUnder(root)) {
      if (file.endsWith(".ttf") || file.endsWith(".txt")) continue;
      const text = readFileSync(file, "utf8");
      for (const mark of banned) {
        assert.equal(text.includes(mark), false, `${file} contient un tiret long`);
      }
    }
  }
});

test("l'annonce Etsy reste dans les limites", () => {
  const config = loadPackConfig(path.join(ROOT, "packs/animaux-ferme-ps.json"));
  const listing = buildListing({
    config,
    subtitle: "Petite section",
    pageCount: 28,
    worksheetPages: 12,
    checklist: ["Couverture et sommaire", "PDF A4 prêt à imprimer"],
  });
  assert.ok(listing.title.length <= 140);
  assert.equal(listing.tags.length, 13);
  for (const tag of listing.tags) {
    assert.ok(tag.length <= 20, tag);
    assert.equal(tag.includes("\u2014"), false);
  }
  assert.equal(listing.text.includes("\u2014"), false);
  assert.equal(listing.text.includes("\u2013"), false);
  assert.equal(listing.text.toLowerCase().includes("domino"), false);
  assert.match(listing.text, /grand ou petit/);
  assert.match(listing.text, /jeu à découper/);
  assert.match(listing.text, /labyrinthe/);
  assert.match(listing.title, /animaux de la ferme/i);
});

test("la ferme PS garde des animaux distincts", () => {
  const config = loadPackConfig(path.join(ROOT, "packs/animaux-ferme-ps.json"));
  const words = wordsForPack(config);
  assert.deepEqual(
    words.map((word) => word.id),
    [
      "animaux-vache",
      "animaux-poule",
      "animaux-coq",
      "animaux-poussin",
      "animaux-chat",
      "animaux-chien",
    ],
  );
  const lookalikes = ["animaux-veau", "animaux-taureau", "animaux-chaton", "animaux-chiot"];
  const sneaky = wordsForPack({
    ...config,
    wordIds: [...(config.wordIds ?? []), ...lookalikes],
    allowWordIds: [...(config.allowWordIds ?? []), ...lookalikes],
  });
  assert.equal(
    sneaky.some((word) =>
      /veau|taureau|chaton|chiot|genisse|chatte|matou|chienne|toutou/.test(word.id),
    ),
    false,
  );
  assert.equal(
    sneaky.some((word) => word.id === "animaux-chat" || word.id === "animaux-chien"),
    true,
  );
});

test("la ferme GS garde des animaux distincts", () => {
  const config = loadPackConfig(path.join(ROOT, "packs/animaux-ferme-gs.json"));
  const words = wordsForPack(config);
  assert.deepEqual(
    words.map((word) => word.id),
    [
      "animaux-vache",
      "animaux-poule",
      "animaux-coq",
      "animaux-poussin",
      "animaux-chat",
      "animaux-chien",
    ],
  );
  const lookalikes = ["animaux-veau", "animaux-taureau", "animaux-chaton", "animaux-chiot"];
  const sneaky = wordsForPack({
    ...config,
    wordIds: [...(config.wordIds ?? []), ...lookalikes],
    allowWordIds: [...(config.allowWordIds ?? []), ...lookalikes],
  });
  assert.equal(
    sneaky.some((word) =>
      /veau|taureau|chaton|chiot|genisse|chatte|matou|chienne|toutou/.test(word.id),
    ),
    false,
  );
  assert.equal(config.levelId, "GS");
  assert.deepEqual(config.drawingIds, ["cheval", "poule"]);
});

test("les feuilles Relie de Noël ne laissent aucune réponse en face", () => {
  const boules = [1, 2, 3, 4, 5];
  const boulesRight = unalignAnswers(shuffle(boules, createRng(28)), boules);
  assert.deepEqual(boulesRight, [2, 1, 4, 5, 3]);
  assert.equal(
    boulesRight.some((value, index) => value === boules[index]),
    false,
  );

  const cadeaux = [6, 8, 10];
  const cadeauxRight = unalignAnswers(shuffle(cadeaux, createRng(29)), cadeaux);
  assert.deepEqual(cadeauxRight, [8, 10, 6]);

  const sets = [
    ["noel-sapin", "noel-cadeau", "noel-boule", "noel-lutin"],
    ["noel-renne", "noel-bonnet", "noel-neige", "noel-bougie"],
  ];
  sets.forEach((ids, index) => {
    const sheet = generateVocabSheet({
      templateId: "relier-image-mot",
      themeId: "noel",
      script: "capitales",
      seed: 24 + 11 + index,
      words: ids.map((id) => ({ id, label: id.slice("noel-".length) })),
      entitlements: atelierFicheEntitlements(true),
    });
    const placed = unalignAnswers(
      sheet.labels.map((label) => label.cardId),
      sheet.cards.map((card) => card.id),
    );
    const labels = sheet.labels.map((label) => ({ ...label }));
    const byId = new Map(labels.map((label) => [label.cardId, label]));
    const shown = labelsForPage(
      sheet.cards,
      placed.map((id) => {
        const label = byId.get(id);
        if (!label) throw new Error(id);
        return label;
      }),
    );
    shown.forEach((label, row) => {
      assert.notEqual(label.cardId, sheet.cards[row]?.id);
    });
  });
});

test("un ancien identifiant de dessin ne bloque pas le pack", async () => {
  const style = loadStyle(path.join(ROOT, "packs/style.json"));
  const config = loadPackConfig(path.join(ROOT, "packs/animaux-ferme-ps.json"));
  const pack = await buildThemedPack(
    { ...config, drawingIds: ["soleil", "poussin", "vache"] },
    style,
    ROOT,
  );
  const coloriages = pack.fiches
    .map((fiche) => fiche.label)
    .filter((label) => label.startsWith("Coloriage"));
  assert.deepEqual(coloriages, ["Coloriage, La vache"]);
  assert.equal(pack.worksheetPages, 20);
  assert.ok(pack.warnings.some((warning) => warning.includes("soleil")));
});

test("les packs exemples forment un PDF A4", async () => {
  const style = loadStyle(path.join(ROOT, "packs/style.json"));
  for (const file of [
    "packs/animaux-ferme-ps.json",
    "packs/animaux-ferme-gs.json",
    "packs/lettres-alphabet-gs.json",
    "packs/nombres-10-ms-gs.json",
    "packs/nombres-5-ms.json",
    "packs/noel-ms-gs.json",
    "packs/flocons-bonhomme-ps.json",
    "packs/flocons-bonhomme-ms.json",
    "packs/flocons-bonhomme-gs.json",
    "packs/nouvel-an-chinois-ms.json",
    "packs/nouvel-an-chinois-gs.json",
  ]) {
    const config = loadPackConfig(path.join(ROOT, file));
    const pack = await buildThemedPack(config, style, ROOT);
    assert.equal(Buffer.from(pack.pdf.subarray(0, 5)).toString("latin1"), "%PDF-");
    assert.equal(pack.worksheetPages, 20);
    assert.equal(pack.fiches.length, 20);
    assert.equal(new Set(pack.fiches.map((fiche) => fiche.label)).size, 20);
    assert.ok(pack.pageCount > pack.worksheetPages);
    assert.equal(pack.listing.tags.length, 13);
    assert.ok(pack.listing.title.length <= 140);
    assert.equal(pack.listing.text.includes("\u2014"), false);
    assert.equal(pack.listing.text.includes("\u2013"), false);
    assert.ok(pack.previewPages.length >= 4);
    assert.ok(pack.checklist.length >= 4);

    const labels = pack.fiches.map((fiche) => fiche.label);
    if (file.endsWith("animaux-ferme-ps.json")) {
      assert.equal(pack.pageCount, 44);
      assert.equal(pack.subtitle, "Petite section");
      assert.deepEqual(labels, [
        "Relier, script",
        "Relier, capitales",
        "Étiquettes, script",
        "Étiquettes, capitales",
        "Compter, série 1",
        "Compter, série 2",
        "Coller, série 1",
        "Coller, série 2",
        "Jeu à découper",
        "Coloriage, La vache",
        "Grand ou petit",
        "Grand ou petit, autre série",
        "Classer",
        "Classer, autre série",
        "Ombres",
        "Labyrinthe",
        "Compter, série 3",
        "Coller, série 3",
        "Découpage, autre série",
        "Relier, autre série",
      ]);
      const latin = Buffer.from(pack.pdf).toString("latin1");
      assert.equal(latin.includes("doigts"), false);
      assert.equal(latin.includes("Écrire le mot"), false);
      assert.equal(latin.includes("Dominos à additionner"), false);
      assert.equal(latin.includes("écris le mot"), false);
      assert.match(latin, /qu'il y a de points/);
      assert.match(latin, /colle ici/);
      assert.equal(pack.listing.text.includes("écrire"), false);
      assert.equal(pack.listing.text.toLowerCase().includes("domino"), false);
      assert.equal(latin.toLowerCase().includes("domino"), false);
      assert.match(latin, /grand ou petit, classer, ombres, labyrinthe/);
      assert.match(pack.listing.text, /grand ou petit/);
      assert.match(pack.listing.text, /coloriages magiques/);
      assert.match(pack.listing.text, /labyrinthe/);
    }
    if (file.endsWith("animaux-ferme-gs.json")) {
      assert.equal(pack.pageCount, 44);
      assert.equal(pack.subtitle, "Grande section");
      assert.deepEqual(labels, [
        "Relier, script",
        "Relier, capitales",
        "Écrire, script",
        "Écrire, capitales",
        "Étiquettes, script",
        "Étiquettes, capitales",
        "Compter, série 1",
        "Compter, série 2",
        "Coller, série 1",
        "Coller, série 2",
        "Dominos",
        "Associer le résultat",
        "Jeu à découper",
        "Coloriage, Le cheval",
        "Coloriage, La poule",
        "Compter, série 3",
        "Coller, série 3",
        "Dominos, autre série",
        "Associer, autre série",
        "Découpage, autre série",
      ]);
      assert.match(pack.listing.text, /écrire/);
      assert.match(pack.listing.text, /dominos/);
    }
    if (
      file.endsWith("lettres-alphabet-gs.json") ||
      file.endsWith("nombres-10-ms-gs.json") ||
      file.endsWith("nombres-5-ms.json")
    ) {
      const latin = Buffer.from(pack.pdf).toString("latin1");
      assert.equal(latin.includes("Repassse"), false);
      assert.equal(latin.includes("\u2014"), false);
      assert.equal(latin.includes("\u2013"), false);
      assert.match(latin, /entre les pointill/);
      assert.equal(latin.includes("Repasse les pointill"), false);
    }
    if (file.endsWith("lettres-alphabet-gs.json")) {
      assert.match(Buffer.from(pack.pdf).toString("latin1"), /case de couleur/);
      assert.equal(pack.subtitle, "Grande section");
      assert.deepEqual(labels, [
        "Tracer, A à F",
        "Tracer, G à L",
        "Tracer, M à R",
        "Tracer, S à X",
        "Tracer, Y et Z",
        "Relier, A à I",
        "Relier, J à R",
        "Relier, S à Z",
        "Première lettre, A à F",
        "Première lettre, G à N",
        "Première lettre, O à S",
        "Première lettre, T et V",
        "Entourer, A à M",
        "Entourer, N à Z",
        "Lettre manquante, A à M",
        "Lettre manquante, N à Z",
        "Gommettes, A à F",
        "Gommettes, G à N",
        "Gommettes, O à S",
        "Gommettes, T et V",
      ]);
    }
    if (file.endsWith("nombres-10-ms-gs.json")) {
      assert.equal(pack.subtitle, "MS-GS");
      assert.equal(pack.pageCount, 44);
      const latin = Buffer.from(pack.pdf).toString("latin1");
      assert.match(latin, /MS-GS/);
      assert.equal(latin.includes("Moyenne section"), false);
      assert.match(pack.listing.text, /MS-GS/);
      assert.match(pack.listing.text, /jusqu'à 10/);
      assert.ok(pack.listing.tags.includes("ms-gs"));
      assert.deepEqual(labels, [
        "Tracer, 1 à 3",
        "Tracer, 4 à 6",
        "Tracer, 7 à 10",
        "Compter, 1 à 3",
        "Compter, 4 à 6",
        "Compter, 7 à 9",
        "Compter, 5 et 10",
        "Relier, 1 à 3",
        "Relier, 4 à 6",
        "Relier, 7 à 9",
        "Relier, 6 et 10",
        "Dominos, 1 à 5",
        "Dominos, 6 et 7",
        "Dominos, 8 à 10",
        "Gommettes, 1 à 5",
        "Gommettes, 6 à 10",
        "Colorier, 2 et 4",
        "Colorier, 6 et 10",
        "Suite, 1 à 10",
        "Coloriage, La vache",
      ]);
    }
    if (file.endsWith("nombres-5-ms.json")) {
      assert.equal(pack.subtitle, "Moyenne section");
      assert.equal(pack.pageCount, 44);
      const latin = Buffer.from(pack.pdf).toString("latin1");
      assert.match(latin, /Moyenne section/);
      assert.equal(latin.includes("MS-GS"), false);
      assert.match(pack.listing.text, /jusqu'à 5/);
      assert.ok(pack.listing.tags.includes("nombres 1 a 5"));
      assert.deepEqual(labels, [
        "Tracer, 1 et 2",
        "Tracer, 3 et 4",
        "Tracer, 5",
        "Compter, 1 et 2",
        "Compter, 3 et 4",
        "Compter, 5 et 1",
        "Compter, 2 et 5",
        "Relier, 1 à 3",
        "Relier, 2 à 4",
        "Relier, 3 à 5",
        "Dominos, 1 à 3",
        "Dominos, 4 et 5",
        "Constellations, 1 à 3",
        "Constellations, 4 et 5",
        "Gommettes, 1 à 3",
        "Gommettes, 4 et 5",
        "Colorier, 1 et 3",
        "Colorier, 2 et 5",
        "Suite, 1 à 5",
        "Coloriage, La vache",
      ]);
    }
    if (file.endsWith("noel-ms-gs.json")) {
      assert.equal(pack.subtitle, "MS-GS");
      assert.equal(pack.pageCount, 44);
      assert.equal(pack.worksheetPages, 20);
      const latin = Buffer.from(pack.pdf).toString("latin1");
      assert.equal(latin.includes("\u2014"), false);
      assert.equal(latin.includes("\u2013"), false);
      assert.equal(latin.includes("NO\u00cbL"), false);
      assert.equal(latin.includes("\u00c9TOILE"), false);
      assert.equal(latin.includes("P\u00c8RE"), false);
      assert.match(latin, /SAPIN/);
      assert.match(latin, /CADEAU/);
      assert.match(latin, /entre les pointill/);
      assert.match(pack.listing.text, /boules/);
      assert.match(pack.listing.text, /graphisme/);
      assert.equal(pack.listing.text.toLowerCase().includes("domino"), false);
      assert.deepEqual(labels, [
        "Compter les boules, 1 à 3",
        "Compter les boules, 4 à 6",
        "Compter les cadeaux, 7 à 9",
        "Relier les boules, 1 à 5",
        "Relier les cadeaux, 6, 8 et 10",
        "Colorier les boules, 4 et 8",
        "Colorier les cadeaux, 5 et 10",
        "Guirlandes, lignes",
        "Guirlandes, boucles",
        "Rubans, zigzags",
        "Flocons",
        "Relier, SAPIN à LUTIN",
        "Relier, RENNE à BOUGIE",
        "Écrire, capitales",
        "Étiquettes, capitales",
        "Tracer, SAPIN",
        "Tracer, CADEAU",
        "Première lettre",
        "Coloriage, Le sapin",
        "Coloriage, Le cadeau",
      ]);
    }

    if (file.endsWith("flocons-bonhomme-ps.json")) {
      assert.equal(pack.subtitle, "Petite section");
      assert.equal(pack.pageCount, 44);
      assert.match(pack.listing.text, /flocons/);
      assert.match(pack.listing.text, /émotions/);
      assert.equal(pack.listing.text.toLowerCase().includes("domino"), false);
      assert.ok(labels.some((label) => label.startsWith("Compter les flocons")));
      assert.ok(labels.some((label) => label.startsWith("Flocons, traits droits")));
      assert.ok(labels.includes("Formes, le bonhomme"));
      assert.ok(labels.includes("Émotions, associer"));
      assert.ok(labels.includes("Coloriage, Le flocon"));
      assert.ok(labels.includes("Coloriage, Le bonhomme de neige"));
      assert.ok(labels.includes("Émotions, relier les bonshommes"));
      assert.ok(labels.includes("Graphisme, la moufle"));
      assert.ok(labels.includes("Émotions, dessiner la bouche"));
      assert.ok(labels.includes("Compter les bonshommes"));
      assert.equal(labels.includes("Compter la neige"), false);
    }
    if (file.endsWith("flocons-bonhomme-ms.json")) {
      assert.equal(pack.subtitle, "Moyenne section");
      assert.ok(labels.some((label) => label.startsWith("Flocons, croix")));
    }
    if (file.endsWith("flocons-bonhomme-gs.json")) {
      assert.equal(pack.subtitle, "Grande section");
      assert.ok(labels.some((label) => label.startsWith("Flocons, étoiles")));
    }
    if (file.includes("nouvel-an-chinois-")) {
      const gs = file.endsWith("-gs.json");
      assert.equal(pack.subtitle, gs ? "Grande section" : "Moyenne section");
      assert.equal(pack.pageCount, 44);
      assert.equal(pack.worksheetPages, 20);
      const latin = Buffer.from(pack.pdf).toString("latin1");
      assert.equal(latin.includes("\u2014"), false);
      assert.equal(latin.includes("\u2013"), false);
      // Consignes pour l'adulte, propres à ce pack.
      assert.match(latin, /Demandez /);
      assert.equal(latin.includes("CH\u00c8VRE"), false);
      assert.match(pack.listing.text, /^Titre/);
      assert.ok(
        pack.listing.description.startsWith("FICHIER NUM\u00c9RIQUE \u00c0 T\u00c9L\u00c9CHARGER. Aucun envoi postal"),
      );
      assert.match(pack.listing.text, /3,50 EUR/);
      assert.ok(pack.listing.tags.includes("annee de la chevre"));
      assert.ok(labels.includes("La lanterne à décorer"));
      assert.ok(labels.includes("La guirlande de la fête"));
      assert.ok(labels.includes("Colorie la chèvre"));
      assert.ok(labels.includes("Colorie le lion"));
      assert.equal(pack.listing.text.toLowerCase().includes("magique"), false);
      assert.equal(pack.listing.text.toLowerCase().includes("mystère"), false);
      assert.ok(labels.includes(gs ? "Tracer LANTERNE et DRAGON" : "Tracer les chiffres de 1 à 5"));
      assert.ok(labels.includes(gs ? "Écrire le mot sous l'image" : "Les gommettes sur les lanternes"));
    }
  }
});
