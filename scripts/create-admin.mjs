// Cree (ou met a jour) un compte admin.
// Usage : node scripts/create-admin.mjs <email> <motdepasse>
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const [, , email, password] = process.argv;

if (!email || !password) {
  console.error("Usage : node scripts/create-admin.mjs <email> <motdepasse>");
  process.exit(1);
}

const prisma = new PrismaClient();
const passwordHash = await bcrypt.hash(password, 12);

const user = await prisma.user.upsert({
  where: { email },
  update: { role: "admin", passwordHash },
  create: { email, passwordHash, role: "admin", firstName: "Usako" },
});

console.log(`Compte admin pret : ${user.email} (id ${user.id}, role ${user.role})`);
await prisma.$disconnect();
