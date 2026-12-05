/**
 * Seed ready-made lexicon packs (text only, no images).
 * Usage: node scripts/seed-ready-packs.cjs
 * Mirror of seed-ready-packs.mjs (npm run seed:ready-packs).
 * Idempotent by slug. Owner = first admin else first teacher.
 * Packs are 4 families × 4 members, except Corps humain (primary-school list,
 * uneven families) and Couleurs (Famille neutre, plus Famille violet with one
 * word). Normalized labels must stay unique: the site gallery
 * matches an image to a word globally, not per pack.
 */
const { PrismaClient } = require("@prisma/client");

function normalizeLabel(label) {
  return String(label || "")
    .replace(/Œ/g, "oe")
    .replace(/œ/g, "oe")
    .replace(/Æ/g, "ae")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "");
}

const PACKS = [
  {
    slug: "catalogue-animaux",
    title: "Animaux",
    description: "Pack prêt : vocabulaire animaux regroupé en familles. Textes seuls.",
    subject: "Vocabulaire",
    level: "Maternelle",
    families: [
      { name: "Famille chat", members: ["chat", "chaton"] },
      { name: "Famille chien", members: ["chien", "chiot"] },
      { name: "Famille oiseau", members: ["oiseau", "poussin", "poule", "coq"] },
      { name: "Famille vache", members: ["vache", "taureau", "veau"] },
    ],
  },
  {
    slug: "catalogue-couleurs",
    title: "Couleurs",
    description: "Pack prêt : couleurs et nuances en familles. Textes seuls.",
    subject: "Vocabulaire",
    level: "Maternelle",
    families: [
      { name: "Famille rouge", members: ["rouge", "carmin", "rose", "bordeaux"] },
      { name: "Famille bleu", members: ["bleu", "azur", "indigo", "turquoise"] },
      { name: "Famille vert", members: ["vert", "olive", "émeraude", "lime"] },
      { name: "Famille jaune", members: ["jaune", "or", "ambre", "citron"] },
      { name: "Famille neutre", members: ["marron", "gris", "noir", "blanc"] },
      { name: "Famille violet", members: ["violet"] },
    ],
  },
  {
    slug: "catalogue-emotions",
    title: "Émotions",
    description: "Pack prêt : émotions et sentiments en familles. Textes seuls.",
    subject: "Vocabulaire",
    level: "Maternelle",
    families: [
      { name: "Famille joie", members: ["joie", "bonheur", "rire", "sourire"] },
      { name: "Famille tristesse", members: ["tristesse", "chagrin", "larme", "peine"] },
      { name: "Famille colère", members: ["colère", "rage", "furie", "énervement"] },
      { name: "Famille peur", members: ["peur", "frayeur", "inquiétude", "anxiété"] },
    ],
  },
  {
    slug: "catalogue-formes",
    title: "Formes",
    description: "Pack prêt : formes géométriques regroupées en familles. Textes seuls.",
    subject: "Vocabulaire",
    level: "Maternelle",
    families: [
      { name: "Famille des bases", members: ["cercle", "carré", "triangle", "rectangle"] },
      { name: "Famille des variantes", members: ["ovale", "losange", "trapèze", "pentagone"] },
      { name: "Famille déco", members: ["étoile", "cœur", "croissant", "croix"] },
      { name: "Famille des autres", members: ["hexagone", "octogone", "demi-cercle", "flèche"] },
    ],
  },
  {
    slug: "catalogue-corps",
    title: "Corps humain",
    description: "Pack prêt : vocabulaire du corps humain regroupé en familles. Textes seuls.",
    subject: "Vocabulaire",
    level: "Maternelle",
    families: [
      {
        name: "Famille de la tête",
        members: ["tête", "cheveux", "yeux", "nez", "bouche", "oreilles"],
      },
      { name: "Famille du tronc", members: ["cou", "nuque", "épaule", "ventre", "dos"] },
      { name: "Famille des bras", members: ["bras", "coude", "main", "doigts"] },
      { name: "Famille des jambes", members: ["jambe", "genou", "pied", "orteils"] },
    ],
  },
  {
    slug: "catalogue-famille",
    title: "Famille",
    description: "Pack prêt : vocabulaire de la famille regroupé en familles. Textes seuls.",
    subject: "Vocabulaire",
    level: "Maternelle",
    families: [
      { name: "Famille des parents", members: ["maman", "papa", "bébé", "enfant"] },
      {
        name: "Famille des grands-parents",
        members: ["grand-mère", "grand-père"],
      },
      { name: "Famille des frères et sœurs", members: ["frère", "sœur", "cousin", "cousine"] },
      { name: "Famille des proches", members: ["oncle", "tante"] },
    ],
  },
  {
    slug: "catalogue-fruits",
    title: "Fruits",
    description: "Pack prêt : vocabulaire des fruits regroupé en familles. Textes seuls.",
    subject: "Vocabulaire",
    level: "Maternelle",
    families: [
      { name: "Famille du verger", members: ["pomme", "poire", "cerise", "prune"] },
      { name: "Famille des fruits rouges", members: ["fraise", "framboise", "mûre", "myrtille"] },
      { name: "Famille des fruits exotiques", members: ["banane", "ananas", "mangue", "kiwi"] },
      { name: "Famille de l'été", members: ["pêche", "abricot", "raisin", "pastèque"] },
    ],
  },
  {
    slug: "catalogue-legumes",
    title: "Légumes",
    description: "Pack prêt : vocabulaire des légumes regroupé en familles. Textes seuls.",
    subject: "Vocabulaire",
    level: "Maternelle",
    families: [
      { name: "Famille du jardin", members: ["carotte", "tomate", "concombre", "radis"] },
      { name: "Famille des feuilles", members: ["salade", "épinard", "chou", "poireau"] },
      {
        name: "Famille sous la terre",
        members: ["pomme de terre", "betterave", "navet", "oignon"],
      },
      { name: "Famille du soleil", members: ["courgette", "aubergine", "poivron", "maïs"] },
    ],
  },
  {
    slug: "catalogue-vetements",
    title: "Vêtements",
    description: "Pack prêt : vocabulaire des vêtements regroupé en familles. Textes seuls.",
    subject: "Vocabulaire",
    level: "Maternelle",
    families: [
      { name: "Famille du haut", members: ["pull", "t-shirt", "chemise", "veste"] },
      { name: "Famille du bas", members: ["pantalon", "jupe", "short", "robe"] },
      { name: "Famille des pieds", members: ["chaussette", "chaussure", "botte", "sandale"] },
      { name: "Famille des accessoires", members: ["bonnet", "écharpe", "gant", "casquette"] },
    ],
  },
  {
    slug: "catalogue-meteo",
    title: "Météo",
    description: "Pack prêt : vocabulaire de la météo regroupé en familles. Textes seuls.",
    subject: "Vocabulaire",
    level: "Maternelle",
    families: [
      { name: "Famille du ciel", members: ["soleil", "nuage", "pluie", "vent"] },
      { name: "Famille de l'orage", members: ["orage", "éclair", "tonnerre", "arc-en-ciel"] },
      { name: "Famille du froid", members: ["neige", "grêle", "givre", "brouillard"] },
      { name: "Famille des averses", members: ["bruine", "averse", "tempête", "éclaircie"] },
    ],
  },
  {
    slug: "catalogue-saisons",
    title: "Saisons",
    description: "Pack prêt : vocabulaire des saisons regroupé en familles. Textes seuls.",
    subject: "Vocabulaire",
    level: "Maternelle",
    families: [
      { name: "Famille du printemps", members: ["printemps", "bourgeon", "tulipe", "abeille"] },
      { name: "Famille de l'été", members: ["été", "chaleur", "plage", "piscine"] },
      { name: "Famille de l'automne", members: ["automne", "feuille", "champignon", "châtaigne"] },
      { name: "Famille de l'hiver", members: ["hiver", "luge", "cheminée", "moufle"] },
    ],
  },
  {
    slug: "catalogue-scolaire",
    title: "Matériel scolaire",
    description: "Pack prêt : matériel scolaire regroupé en familles. Textes seuls.",
    subject: "Vocabulaire",
    level: "Maternelle",
    families: [
      { name: "Famille de l'écriture", members: ["crayon", "stylo", "gomme", "feutre"] },
      { name: "Famille du bricolage", members: ["règle", "ciseaux", "colle", "taille-crayon"] },
      { name: "Famille du cartable", members: ["cartable", "trousse", "casier", "étagère"] },
      { name: "Famille de la classe", members: ["tableau", "bureau", "chaise", "cahier"] },
    ],
  },
  {
    slug: "catalogue-vehicules",
    title: "Véhicules",
    description: "Pack prêt : vocabulaire des véhicules regroupé en familles. Textes seuls.",
    subject: "Vocabulaire",
    level: "Maternelle",
    families: [
      { name: "Famille de la route", members: ["voiture", "bus", "camion", "ambulance", "pompier", "police"] },
      { name: "Famille des petits engins", members: ["vélo", "moto", "trottinette", "tracteur"] },
      { name: "Famille du ciel", members: ["avion", "hélicoptère", "fusée", "montgolfière"] },
      { name: "Famille de l'eau", members: ["bateau", "voilier", "kayak", "sous-marin"] },
    ],
  },
];

const FOUR_BY_FOUR_EXCEPTIONS = new Set(["catalogue-corps", "catalogue-couleurs", "catalogue-animaux", "catalogue-vehicules", "catalogue-famille"]);

function assertPackCatalog(packs) {
  const seen = new Map();
  for (const pack of packs) {
    const relaxShape = FOUR_BY_FOUR_EXCEPTIONS.has(pack.slug);
    if (!Array.isArray(pack.families) || pack.families.length === 0) {
      throw new Error(`${pack.slug} doit avoir au moins une famille.`);
    }
    if (!relaxShape && pack.families.length !== 4) {
      throw new Error(`${pack.slug} doit avoir 4 familles.`);
    }
    for (const family of pack.families) {
      if (!Array.isArray(family.members) || family.members.length === 0) {
        throw new Error(`${pack.slug} / ${family.name} doit avoir au moins un mot.`);
      }
      if (!relaxShape && family.members.length !== 4) {
        throw new Error(`${pack.slug} / ${family.name} doit avoir 4 mots.`);
      }
      for (const label of family.members) {
        const key = normalizeLabel(label);
        if (!key) throw new Error(`Label vide dans ${pack.slug}.`);
        const previous = seen.get(key);
        if (previous) {
          throw new Error(
            `Collision « ${label} » (${key}) entre ${previous} et ${pack.slug} / ${family.name}.`,
          );
        }
        seen.set(key, `${pack.slug} / ${family.name}`);
      }
    }
  }
}

assertPackCatalog(PACKS);

const prisma = new PrismaClient();

async function main() {
  const owner =
    (await prisma.user.findFirst({
      where: { role: "admin" },
      orderBy: { id: "asc" },
      select: { id: true, email: true, role: true },
    })) ??
    (await prisma.user.findFirst({
      where: { role: "teacher" },
      orderBy: { id: "asc" },
      select: { id: true, email: true, role: true },
    }));

  if (!owner) {
    throw new Error("Aucun utilisateur admin/teacher trouvé. Crée un compte puis relance.");
  }

  console.log(`Owner des packs prêts : ${owner.email} (${owner.role})`);

  for (const packDef of PACKS) {
    const existing = await prisma.lexiconPack.findUnique({
      where: { slug: packDef.slug },
      select: { id: true, title: true, isReadyMade: true },
    });

    if (existing) {
      console.log(`Skip (existe déjà) : ${packDef.slug} → #${existing.id.toString()}`);
      if (!existing.isReadyMade) {
        await prisma.lexiconPack.update({
          where: { id: existing.id },
          data: { isReadyMade: true, status: "published", publishedAt: new Date() },
        });
        console.log("  → flag isReadyMade activé");
      }
      continue;
    }

    let sortOrder = 0;
    const itemsData = [];
    for (const family of packDef.families) {
      for (const label of family.members) {
        itemsData.push({ label, hint: family.name, sortOrder });
        sortOrder += 1;
      }
    }

    const created = await prisma.lexiconPack.create({
      data: {
        slug: packDef.slug,
        title: packDef.title,
        description: packDef.description,
        level: packDef.level,
        subject: packDef.subject,
        theme: "Fantasy",
        status: "published",
        isReadyMade: true,
        createdBy: owner.id,
        publishedAt: new Date(),
        items: { create: itemsData },
      },
      select: {
        id: true,
        slug: true,
        title: true,
        _count: { select: { items: true } },
      },
    });

    console.log(
      `Créé : ${created.title} (${created.slug}), ${created._count.items} items, id ${created.id.toString()}`,
    );
  }

  console.log("Seed packs prêts terminé.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
