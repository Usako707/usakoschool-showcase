import { prisma } from "@/lib/db";

export function slugifyPackTitle(input: string): string {
  const normalized = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return normalized.slice(0, 150) || "pack";
}

export async function buildUniquePackSlug(baseTitle: string) {
  const base = slugifyPackTitle(baseTitle);
  let attempt = 0;

  while (attempt <= 50) {
    const suffix = attempt === 0 ? "" : `-${attempt}`;
    const candidate = `${base}${suffix}`.slice(0, 160);
    const existing = await prisma.lexiconPack.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });

    if (!existing) {
      return candidate;
    }

    attempt += 1;
  }

  return `${base.slice(0, 140)}-${Date.now().toString().slice(-6)}`;
}
