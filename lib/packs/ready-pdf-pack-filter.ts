// Recherche et filtre par niveau pour la boutique de PDF prêts à imprimer
// et la page Mes achats. Sans Prisma, pour rester testable.

import { slugify } from "@/lib/packs/ready-pdf-packs";

export const PACK_LEVEL_FILTERS = [
  { value: "", label: "Tous" },
  { value: "PS", label: "PS" },
  { value: "MS", label: "MS" },
  { value: "GS", label: "GS" },
] as const;

// Niveaux annoncés mais pas encore au catalogue : affichés grisés, non cliquables.
export const UPCOMING_PACK_LEVELS = ["CE1", "CE2", "CM1", "CM2"] as const;

export type PackLevelFilter = (typeof PACK_LEVEL_FILTERS)[number]["value"];

export function parsePackLevelFilter(raw: string | string[] | undefined | null): PackLevelFilter {
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim().toUpperCase();
  if (value === "PS" || value === "MS" || value === "GS") return value;
  return "";
}

// Retire les accents et met en minuscules, pour une recherche insensible à la casse.
export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export type PackSearchFields = {
  title: string;
  theme?: string | null;
  description?: string | null;
};

// Chaque mot de la requête doit apparaître dans le titre, le thème ou la description.
export function matchesPackSearch(item: PackSearchFields, query: string): boolean {
  const words = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = normalizeSearchText(
    [item.title, item.theme ?? "", item.description ?? ""].join(" "),
  );
  return words.every((word) => haystack.includes(word));
}

// Un pack "MS-GS" correspond aux filtres MS et GS. "Tous" accepte tout.
export function packLevelMatches(level: string, filter: PackLevelFilter): boolean {
  if (!filter) return true;
  const tokens = slugify(level)
    .split("-")
    .filter((token) => token.length > 0);
  return tokens.includes(slugify(filter));
}

export type PackFilterInput = PackSearchFields & {
  levels: readonly string[];
};

export function packMatchesFilters(
  item: PackFilterInput,
  query: string,
  level: PackLevelFilter,
): boolean {
  if (!matchesPackSearch(item, query)) return false;
  if (!level) return true;
  return item.levels.some((packLevel) => packLevelMatches(packLevel, level));
}

export type PurchaseFilterPack = { title: string; level: string };

// Garde les packs d'un achat qui correspondent à la recherche et au niveau.
// Si le titre de l'achat (ex. le nom du lot) correspond, tous les packs du lot
// restent candidats, puis le filtre de niveau s'applique.
export function filterPurchasePacks<T extends PurchaseFilterPack>(
  purchase: { title: string; packs: readonly T[] },
  query: string,
  level: PackLevelFilter,
): T[] {
  const titleMatches = matchesPackSearch({ title: purchase.title, theme: purchase.title }, query);
  return purchase.packs.filter((pack) => {
    const textMatches =
      titleMatches || matchesPackSearch({ title: pack.title, theme: purchase.title }, query);
    return textMatches && packLevelMatches(pack.level, level);
  });
}

export function filterPurchases<T extends { title: string; packs: readonly PurchaseFilterPack[] }>(
  purchases: readonly T[],
  query: string,
  level: PackLevelFilter,
): Array<Omit<T, "packs"> & { packs: Array<T["packs"][number]> }> {
  const results: Array<Omit<T, "packs"> & { packs: Array<T["packs"][number]> }> = [];
  for (const purchase of purchases) {
    const packs = filterPurchasePacks(purchase, query, level);
    if (packs.length > 0) results.push({ ...purchase, packs });
  }
  return results;
}
