// Tri de la boutique de PDF prêts à imprimer (cartes, y compris les groupes de niveaux).

import { slugify, type ReadyPdfPack } from "@/lib/packs/ready-pdf-packs";
import {
  groupPriceSummary,
  type CatalogEntry,
  type PackVariant,
} from "@/lib/packs/ready-pdf-pack-groups";

export const PACK_SORTS = [
  { value: "nouveautes", label: "Nouveautés" },
  { value: "prix-asc", label: "Prix croissant" },
  { value: "prix-desc", label: "Prix décroissant" },
  { value: "niveau", label: "Niveau (PS → GS…)" },
] as const;

export type PackSort = (typeof PACK_SORTS)[number]["value"];

export function parsePackSort(raw: string | string[] | undefined | null): PackSort {
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim();
  if (value === "prix-asc" || value === "prix-desc" || value === "niveau" || value === "nouveautes") {
    return value;
  }
  return "nouveautes";
}

export function packsListingHref(opts: {
  tri?: PackSort | string | null;
  theme?: string | null;
  achat?: string | null;
  sessionId?: string | null;
}): string {
  const params = new URLSearchParams();
  if (opts.theme) params.set("theme", opts.theme);
  const tri = parsePackSort(opts.tri);
  params.set("tri", tri);
  if (opts.achat) params.set("achat", opts.achat);
  if (opts.sessionId) params.set("session_id", opts.sessionId);
  return `/packs?${params.toString()}`;
}

// Plus le chiffre est petit, plus le niveau est « tôt » dans la scolarité.
const LEVEL_RANK: Record<string, number> = {
  tps: 10,
  ps: 20,
  "ps-ms": 25,
  ms: 30,
  "ms-gs": 35,
  gs: 40,
  "ps-ms-gs": 42,
  cp: 50,
  ce1: 60,
  ce2: 70,
  "tous-niveaux": 900,
};

export function levelSortRank(level: string): number {
  const key = slugify(level);
  return LEVEL_RANK[key] ?? 800;
}

function packCreatedAtMs(pack: Pick<ReadyPdfPack, "createdAt">): number {
  const ms = Date.parse(pack.createdAt);
  return Number.isFinite(ms) ? ms : 0;
}

function entryCreatedAtMs(entry: CatalogEntry): number {
  if (entry.kind === "pack") return packCreatedAtMs(entry.pack);
  const times = entry.variants.map((variant) => packCreatedAtMs(variant.pack));
  return times.length > 0 ? Math.max(...times) : 0;
}

function entryPriceCents(entry: CatalogEntry): number | null {
  if (entry.kind === "pack") {
    const price = entry.pack.priceCents;
    return price !== null && price > 0 ? price : null;
  }
  return groupPriceSummary(entry.variants).cents;
}

function entryLevelRank(entry: CatalogEntry): number {
  if (entry.kind === "pack") return levelSortRank(entry.pack.level);
  const ranks = entry.variants
    .filter((variant: PackVariant) => !variant.bundle)
    .map((variant) => levelSortRank(variant.pack.level));
  return ranks.length > 0 ? Math.min(...ranks) : 800;
}

function entryTitle(entry: CatalogEntry): string {
  return entry.kind === "pack" ? entry.pack.title : entry.group.title;
}

function entryKey(entry: CatalogEntry): string {
  return entry.kind === "pack" ? entry.pack.slug : `groupe:${entry.group.slug}`;
}

function compareNullablePrice(a: number | null, b: number | null, direction: "asc" | "desc"): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return direction === "asc" ? a - b : b - a;
}

export function sortCatalogEntries(
  entries: readonly CatalogEntry[],
  sort: PackSort,
): CatalogEntry[] {
  return [...entries].sort((left, right) => {
    let result = 0;
    if (sort === "nouveautes") {
      result = entryCreatedAtMs(right) - entryCreatedAtMs(left);
    } else if (sort === "prix-asc") {
      result = compareNullablePrice(entryPriceCents(left), entryPriceCents(right), "asc");
    } else if (sort === "prix-desc") {
      result = compareNullablePrice(entryPriceCents(left), entryPriceCents(right), "desc");
    } else {
      result = entryLevelRank(left) - entryLevelRank(right);
    }
    if (result !== 0) return result;
    const byTitle = entryTitle(left).localeCompare(entryTitle(right), "fr");
    if (byTitle !== 0) return byTitle;
    return entryKey(left).localeCompare(entryKey(right), "fr");
  });
}
