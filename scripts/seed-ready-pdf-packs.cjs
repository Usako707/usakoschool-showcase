/**
 * Importe en base les packs PDF prêts à imprimer qui étaient écrits en dur
 * dans lib/packs/ready-pdf-packs.ts, avec leurs aperçus de public/pdf-prets.
 * Usage : node scripts/seed-ready-pdf-packs.cjs (npm run seed:ready-pdf-packs)
 * Idempotent par slug : un pack déjà présent n'est pas modifié (les changements
 * faits depuis /admin/pdf-prets sont conservés).
 * Aucun PDF n'est importé : les fichiers se déposent ensuite depuis l'admin
 * (plusieurs PDF par pack possibles, par exemple 3 pour le lot lettres et nombres).
 * Reprise : un ancien PDF unique (pdf_file_key) sans ligne dans ready_pdf_pack_files
 * y est recopié, au cas où la table aurait été créée par prisma db push.
 * Groupes de niveaux (GROUPS) : le groupe est créé s'il manque, et seuls les packs
 * encore sans groupe y sont rattachés (un choix fait depuis l'admin n'est pas écrasé).
 */
const { PrismaClient } = require("@prisma/client");

function previews(base) {
  return [
    `/pdf-prets/${base}.svg`,
    `/pdf-prets/${base}-2.svg`,
    `/pdf-prets/${base}-3.svg`,
    `/pdf-prets/${base}-4.svg`,
  ];
}

const PACKS = [
  {
    slug: "calendrier-avent-ms-gs",
    title: "Calendrier de l'Avent maternelle",
    level: "MS-GS",
    description: "24 fiches de Noël, une par jour, avec le calendrier à afficher et les consignes.",
    pagesLabel: "24 fiches",
    priceCents: 490,
  },
  {
    slug: "noel-ms-gs",
    title: "Pack Noël maternelle",
    level: "MS-GS",
    description: "20 fiches avec corrigés : compter jusqu'à 10, graphisme, coloriages mystères.",
    pagesLabel: "20 fiches + corrigés",
    priceCents: 350,
  },
  {
    slug: "flocons-bonhomme-ps",
    title: "Flocons et bonhomme de neige",
    level: "PS",
    description: "20 fiches : compter jusqu'à 3, graphisme, formes, émotions et coloriage mystère.",
    pagesLabel: "20 fiches + corrigés",
    priceCents: 350,
  },
  {
    slug: "flocons-bonhomme-ms",
    title: "Flocons et bonhomme de neige",
    level: "MS",
    description: "20 fiches : compter jusqu'à 5, graphisme, formes, émotions et coloriage mystère.",
    pagesLabel: "20 fiches + corrigés",
    priceCents: 350,
  },
  {
    slug: "flocons-bonhomme-gs",
    title: "Flocons et bonhomme de neige",
    level: "GS",
    description:
      "20 fiches : compter jusqu'à 10, graphisme, formes, émotions et coloriage mystère.",
    pagesLabel: "20 fiches + corrigés",
    priceCents: 350,
  },
  {
    slug: "nouvel-an-chinois-ms",
    title: "Nouvel An chinois",
    level: "MS",
    description:
      "20 fiches pour l'année de la Chèvre : compter jusqu'à 5, graphisme, mots de la fête, lanterne à décorer et coloriages.",
    pagesLabel: "20 fiches + corrigés, 44 pages",
    priceCents: 350,
  },
  {
    slug: "nouvel-an-chinois-gs",
    title: "Nouvel An chinois",
    level: "GS",
    description:
      "20 fiches pour l'année de la Chèvre : compter jusqu'à 10, graphisme, mots à relier et à écrire, suites logiques et coloriages.",
    pagesLabel: "20 fiches + corrigés, 44 pages",
    priceCents: 350,
  },
  {
    slug: "lettres-alphabet-gs",
    title: "Les lettres et l'alphabet",
    level: "GS",
    description: "Tracer les lettres, trouver la première lettre, relier majuscules et script.",
    pagesLabel: "20 fiches + corrigés, 44 pages",
    priceCents: 390,
  },
  {
    slug: "nombres-5-ms",
    title: "Les nombres jusqu'à 5",
    level: "MS",
    description: "Compter, tracer les chiffres, gommettes, dominos et coloriage magique.",
    pagesLabel: "20 fiches + corrigés, 44 pages",
    priceCents: 290,
  },
  {
    slug: "nombres-10-ms-gs",
    title: "Les nombres jusqu'à 10",
    level: "MS-GS",
    description: "Compter des collections jusqu'à 10, tracer et écrire les chiffres, dominos.",
    pagesLabel: "20 fiches + corrigés, 44 pages",
    priceCents: 350,
  },
  {
    slug: "lot-lettres-nombres-ms-gs",
    title: "Lot lettres et nombres",
    level: "MS-GS",
    description: "Les 3 packs lettres, nombres jusqu'à 5 et jusqu'à 10 réunis. 2,40 € d'économie.",
    pagesLabel: "3 PDF, 60 fiches + corrigés",
    priceCents: 790,
  },
  {
    slug: "animaux-ferme-ps",
    title: "Les animaux de la ferme",
    level: "PS",
    description: "Vocabulaire, gommettes, découpage et coloriage magique sur la ferme.",
    pagesLabel: "20 fiches",
    priceCents: null,
  },
  {
    slug: "animaux-ferme-gs",
    title: "Les animaux de la ferme",
    level: "GS",
    description: "Vocabulaire, gommettes, dominos et coloriage magique sur la ferme.",
    pagesLabel: "20 fiches",
    priceCents: null,
  },
  {
    slug: "calendrier-2027",
    title: "Calendrier 2027 à imprimer",
    level: "Tous niveaux",
    description: "Un mois par page, vacances scolaires zones A, B, C et jours fériés.",
    pagesLabel: "Année complète",
    priceCents: 390,
  },
].map((pack, index) => ({
  ...pack,
  visible: true,
  sortOrder: (index + 1) * 10,
  previewKeys: previews(pack.slug),
}));

// Même thème à plusieurs niveaux : une seule fiche en boutique, une vignette par niveau.
const GROUPS = [
  {
    slug: "flocons-bonhomme-neige",
    title: "Flocons et bonhomme de neige",
    packs: ["flocons-bonhomme-ps", "flocons-bonhomme-ms", "flocons-bonhomme-gs"],
  },
  {
    slug: "nouvel-an-chinois",
    title: "Nouvel An chinois",
    packs: ["nouvel-an-chinois-ms", "nouvel-an-chinois-gs"],
  },
];

async function seedGroups(prisma) {
  for (const group of GROUPS) {
    let row = await prisma.readyPdfPackGroup.findUnique({ where: { slug: group.slug } });
    if (!row) {
      row = await prisma.readyPdfPackGroup.create({
        data: { slug: group.slug, title: group.title },
      });
      console.log(`Groupe ajouté : ${group.slug}`);
    } else {
      console.log(`Groupe déjà présent : ${group.slug}`);
    }
    for (const [index, slug] of group.packs.entries()) {
      const attached = await prisma.readyPdfPack.updateMany({
        where: { slug, groupId: null },
        data: { groupId: row.id, groupOrder: (index + 1) * 10 },
      });
      if (attached.count > 0) console.log(`  ${slug} rattaché au groupe`);
    }
  }
}

async function main() {
  const prisma = new PrismaClient();
  try {
    let created = 0;
    for (const pack of PACKS) {
      const existing = await prisma.readyPdfPack.findUnique({
        where: { slug: pack.slug },
        select: { id: true },
      });
      if (existing) {
        console.log(`Déjà présent : ${pack.slug}`);
        continue;
      }
      await prisma.readyPdfPack.create({ data: pack });
      created += 1;
      console.log(`Ajouté : ${pack.slug}`);
    }
    console.log(`${created} pack(s) ajouté(s), ${PACKS.length - created} déjà présent(s).`);

    const legacy = await prisma.readyPdfPack.findMany({
      where: { pdfFileKey: { not: null }, files: { none: {} } },
      select: { id: true, title: true, pdfFileKey: true },
    });
    for (const pack of legacy) {
      const used = await prisma.readyPdfPackFile.findUnique({
        where: { fileKey: pack.pdfFileKey },
      });
      if (used) continue;
      await prisma.readyPdfPackFile.create({
        data: { packId: pack.id, displayName: pack.title, fileKey: pack.pdfFileKey, sortOrder: 10 },
      });
      console.log(`PDF repris : ${pack.title}`);
    }

    await seedGroups(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}

module.exports = { PACKS, GROUPS };
