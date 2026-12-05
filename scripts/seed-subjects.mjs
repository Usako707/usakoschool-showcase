// Remplit le referentiel des matieres des packs (idempotent, upsert par nom).
// Usage : node scripts/seed-subjects.mjs
import { PrismaClient } from "@prisma/client";

const SUBJECTS = [
  "Vocabulaire",
  "Mathématiques",
  "Écriture",
  "Découverte du monde",
  "Mixte",
];

const prisma = new PrismaClient();

for (const name of SUBJECTS) {
  await prisma.packSubject.upsert({
    where: { name },
    update: {},
    create: { name },
  });
}

const all = await prisma.packSubject.findMany({ orderBy: { name: "asc" } });
console.log(`Matieres en base : ${all.map((s) => s.name).join(" · ")}`);
await prisma.$disconnect();
