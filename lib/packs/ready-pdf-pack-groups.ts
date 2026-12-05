// Groupes de niveaux des packs PDF prêts à imprimer.
// Un groupe réunit le même thème à plusieurs niveaux (PS, MS, GS) sur une seule
// fiche produit, avec une vignette par niveau, comme les couleurs d'un article.
// Logique pure (sans Prisma) : vignettes, badge, choix du niveau, validation.

import {
  isPackPurchasable,
  parsePriceInput,
  SLUG_PATTERN,
  slugify,
  type ReadyPdfPack,
} from "@/lib/packs/ready-pdf-packs";

export const MAX_GROUP_PACKS = 12;

export type ReadyPdfPackGroupRef = { id: string; slug: string; title: string };

export type ReadyPdfPackGroup = ReadyPdfPackGroupRef & {
  // Prix du lot de tous les niveaux, en centimes. null : pas de lot proposé.
  bundlePriceCents: number | null;
  // Packs du groupe dans l'ordre des vignettes (visibles et masqués).
  packs: ReadyPdfPack[];
};

// Une vignette de la fiche produit.
export type PackVariant = {
  // Valeur de ?niveau= dans l'adresse (ps, ms, gs, lot...).
  key: string;
  // Texte de la vignette ("Petite section", "Les 3 niveaux").
  label: string;
  // Niveau court ("PS"), utilisé pour le badge de la carte.
  shortLevel: string;
  bundle: boolean;
  pack: ReadyPdfPack;
};

const LEVEL_LABELS: Record<string, string> = {
  tps: "Toute petite section",
  ps: "Petite section",
  ms: "Moyenne section",
  gs: "Grande section",
  cp: "CP",
  ce1: "CE1",
  ce2: "CE2",
  "ps-ms": "Petite et moyenne section",
  "ms-gs": "Moyenne et grande section",
};

// "PS" donne "Petite section". Un niveau inconnu est gardé tel quel.
export function levelLongLabel(level: string): string {
  return LEVEL_LABELS[slugify(level)] ?? level.trim();
}

function variantKeyBase(pack: Pick<ReadyPdfPack, "level" | "groupBundle">): string {
  if (pack.groupBundle) return "lot";
  return slugify(pack.level) || "niveau";
}

// Range les packs d'un groupe : ordre du groupe, puis ordre de la boutique.
// Le lot de tous les niveaux passe toujours en dernier.
export function sortGroupPacks<
  T extends Pick<ReadyPdfPack, "groupOrder" | "sortOrder" | "groupBundle" | "id">,
>(packs: readonly T[]): T[] {
  return [...packs].sort(
    (a, b) =>
      Number(a.groupBundle) - Number(b.groupBundle) ||
      a.groupOrder - b.groupOrder ||
      a.sortOrder - b.sortOrder ||
      Number(BigInt(a.id) - BigInt(b.id)),
  );
}

// Construit les vignettes d'un groupe (packs déjà filtrés : visibles seulement en boutique).
export function buildVariants(packs: readonly ReadyPdfPack[]): PackVariant[] {
  const sorted = sortGroupPacks(packs);
  const levels = sorted.filter((pack) => !pack.groupBundle).length;
  const used = new Set<string>();
  return sorted.map((pack) => {
    let key = variantKeyBase(pack);
    if (used.has(key)) key = `${key}-${pack.slug}`;
    used.add(key);
    const custom = pack.variantLabel?.trim();
    const label =
      custom ||
      (pack.groupBundle
        ? levels > 1
          ? `Les ${levels} niveaux`
          : "Tous les niveaux"
        : levelLongLabel(pack.level));
    return { key, label, shortLevel: pack.level.trim(), bundle: pack.groupBundle, pack };
  });
}

// Petit badge de la carte boutique : "PS, MS, GS".
export function variantsBadge(variants: readonly PackVariant[]): string {
  return variants
    .filter((variant) => !variant.bundle)
    .map((variant) => variant.shortLevel)
    .join(", ");
}

// Vignette choisie à partir de ?niveau=. Par défaut le premier niveau (pas le lot).
export function pickVariant(
  variants: readonly PackVariant[],
  niveau: string | string[] | undefined | null,
): PackVariant | null {
  const wanted = (Array.isArray(niveau) ? niveau[0] : niveau)?.trim().toLowerCase();
  if (wanted) {
    const found = variants.find((variant) => variant.key === wanted);
    if (found) return found;
  }
  return variants.find((variant) => !variant.bundle) ?? variants[0] ?? null;
}

// Prix affiché sur la carte du groupe : le plus bas des niveaux (le lot n'est pas compté).
// from vaut true si les niveaux n'ont pas tous le même prix ("Dès 2,90 €").
export function groupPriceSummary(variants: readonly PackVariant[]): {
  cents: number | null;
  from: boolean;
} {
  const prices = variants
    .filter((variant) => !variant.bundle)
    .map((variant) => variant.pack.priceCents)
    .filter((price): price is number => price !== null && price > 0);
  if (prices.length === 0) return { cents: null, from: false };
  const lowest = Math.min(...prices);
  return { cents: lowest, from: prices.some((price) => price !== lowest) };
}

// Économie du lot par rapport aux niveaux achetés un par un, null si pas calculable.
export function bundleSavingsCents(variants: readonly PackVariant[]): number | null {
  const bundle = variants.find((variant) => variant.bundle);
  const levels = variants.filter((variant) => !variant.bundle);
  if (!bundle || bundle.pack.priceCents === null || levels.length === 0) return null;
  let total = 0;
  for (const level of levels) {
    if (level.pack.priceCents === null) return null;
    total += level.pack.priceCents;
  }
  const savings = total - bundle.pack.priceCents;
  return savings > 0 ? savings : null;
}

// Adresse de la fiche produit d'un groupe, avec le niveau choisi.
export function groupPageHref(groupSlug: string, variantKey?: string | null): string {
  const base = `/packs/pdf/${groupSlug}`;
  return variantKey ? `${base}?niveau=${encodeURIComponent(variantKey)}` : base;
}

// Une entrée de la boutique : un pack seul (comme avant) ou un groupe de niveaux.
export type CatalogEntry =
  | { kind: "pack"; pack: ReadyPdfPack }
  | { kind: "group"; group: ReadyPdfPackGroupRef; variants: PackVariant[] };

// Remplace les packs d'un même groupe par une seule carte, placée au rang
// du premier de ses packs. Les packs sans groupe restent à leur place.
export function buildCatalogEntries(packs: readonly ReadyPdfPack[]): CatalogEntry[] {
  const byGroup = new Map<string, ReadyPdfPack[]>();
  for (const pack of packs) {
    if (!pack.group) continue;
    const list = byGroup.get(pack.group.id) ?? [];
    list.push(pack);
    byGroup.set(pack.group.id, list);
  }
  const entries: CatalogEntry[] = [];
  const done = new Set<string>();
  for (const pack of packs) {
    if (!pack.group) {
      entries.push({ kind: "pack", pack });
      continue;
    }
    if (done.has(pack.group.id)) continue;
    done.add(pack.group.id);
    entries.push({
      kind: "group",
      group: pack.group,
      variants: buildVariants(byGroup.get(pack.group.id) ?? []),
    });
  }
  return entries;
}

export type GroupFieldsInput = { title: string; slug: string };
export type GroupFields = { title: string; slug: string };

export function validateGroupFields(
  input: GroupFieldsInput,
): { ok: true; fields: GroupFields } | { ok: false; error: string } {
  const title = input.title.trim();
  const slug = (input.slug.trim() || slugify(title)).toLowerCase();
  if (!title || title.length > 160) {
    return { ok: false, error: "Le nom du groupe est obligatoire (160 caractères au plus)." };
  }
  if (!SLUG_PATTERN.test(slug) || slug.length > 120) {
    return {
      ok: false,
      error: "L'identifiant ne doit contenir que des minuscules, chiffres et tirets.",
    };
  }
  return { ok: true, fields: { title, slug } };
}

export type GroupMember = { id: string; variantLabel: string | null; bundle: boolean };

// Lit la liste des packs d'un groupe envoyée par l'admin, dans l'ordre des vignettes.
export function parseGroupMembers(
  raw: unknown,
): { ok: true; members: GroupMember[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: "Liste des packs invalide." };
  if (raw.length > MAX_GROUP_PACKS) {
    return { ok: false, error: `${MAX_GROUP_PACKS} packs au plus par groupe.` };
  }
  const members: GroupMember[] = [];
  for (const item of raw) {
    const entry = item as { id?: unknown; variantLabel?: unknown; bundle?: unknown } | null;
    const id = typeof entry?.id === "string" ? entry.id : "";
    if (!/^\d{1,19}$/.test(id)) return { ok: false, error: "Liste des packs invalide." };
    if (members.some((member) => member.id === id)) continue;
    const label = typeof entry?.variantLabel === "string" ? entry.variantLabel.trim() : "";
    if (label.length > 60) {
      return { ok: false, error: "Le nom du niveau fait 60 caractères au plus." };
    }
    members.push({ id, variantLabel: label || null, bundle: entry?.bundle === true });
  }
  if (members.filter((member) => member.bundle).length > 1) {
    return { ok: false, error: "Un seul lot « tous les niveaux » par groupe." };
  }
  return { ok: true, members };
}

// Ce que la fiche produit envoie au navigateur : jamais les noms des fichiers PDF privés.
export type PublicPackVariant = {
  key: string;
  label: string;
  shortLevel: string;
  bundle: boolean;
  slug: string;
  title: string;
  level: string;
  description: string;
  pagesLabel: string | null;
  priceCents: number | null;
  pdfCount: number;
  previews: string[];
  purchasable: boolean;
  // Déjà acheté par la personne connectée (seul ou dans un lot).
  owned: boolean;
};

export function toPublicVariant(
  variant: PackVariant,
  previews: string[],
  purchasable: boolean,
  owned = false,
): PublicPackVariant {
  const { pack } = variant;
  return {
    key: variant.key,
    label: variant.label,
    shortLevel: variant.shortLevel,
    bundle: variant.bundle,
    slug: pack.slug,
    title: pack.title,
    level: pack.level,
    description: pack.description,
    pagesLabel: pack.pagesLabel,
    priceCents: pack.priceCents,
    pdfCount: pack.files.length,
    previews,
    purchasable,
    owned,
  };
}

// ---------------------------------------------------------------------------
// Lot de tous les niveaux ("Les 3 niveaux").
// Le lot n'est plus un pack séparé avec ses propres PDF : le groupe porte un prix
// de lot, et l'achat débloque les PDF de chaque pack du groupe.
// ---------------------------------------------------------------------------

// Valeur de ?niveau= pour la vignette du lot.
export const BUNDLE_VARIANT_KEY = "lot";
export const MAX_BUNDLE_PRICE_CENTS = 999_999;

// Texte de la vignette du lot selon le nombre de packs.
export function bundleLabel(packCount: number): string {
  if (packCount === 2) return "Les 2 niveaux";
  if (packCount === 3) return "Les 3 niveaux";
  if (packCount > 3 && packCount <= 6) return `Les ${packCount} niveaux`;
  return "Tous les niveaux";
}

// Packs compris dans le lot : niveaux visibles et achetables, sans l'ancien lot
// (pack séparé group_bundle), dans l'ordre des vignettes.
export function bundleIncludedPacks(packs: readonly ReadyPdfPack[]): ReadyPdfPack[] {
  return sortGroupPacks(packs.filter((pack) => !pack.groupBundle && isPackPurchasable(pack)));
}

// Somme des prix des packs achetés un par un (null si un prix manque).
export function sumPackPrices(packs: readonly Pick<ReadyPdfPack, "priceCents">[]): number | null {
  let total = 0;
  for (const pack of packs) {
    if (pack.priceCents === null) return null;
    total += pack.priceCents;
  }
  return total;
}

// Économie du lot (positive) par rapport aux packs achetés un par un, sinon null.
export function bundleSavingFor(
  bundlePriceCents: number | null,
  packs: readonly Pick<ReadyPdfPack, "priceCents">[],
): number | null {
  if (bundlePriceCents === null || packs.length === 0) return null;
  const total = sumPackPrices(packs);
  if (total === null) return null;
  const saving = total - bundlePriceCents;
  return saving > 0 ? saving : null;
}

export type GroupBundleOffer = {
  key: string;
  label: string;
  priceCents: number;
  // Somme des prix des niveaux achetés un par un.
  separateTotalCents: number | null;
  savingCents: number | null;
  packs: ReadyPdfPack[];
};

// Offre de lot d'un groupe, ou null : pas de prix de lot, ou moins de 2 packs achetables.
export function buildGroupBundleOffer(group: {
  bundlePriceCents: number | null;
  packs: readonly ReadyPdfPack[];
}): GroupBundleOffer | null {
  const price = group.bundlePriceCents;
  if (price === null || price <= 0) return null;
  const packs = bundleIncludedPacks(group.packs);
  if (packs.length < 2) return null;
  return {
    key: BUNDLE_VARIANT_KEY,
    label: bundleLabel(packs.length),
    priceCents: price,
    separateTotalCents: sumPackPrices(packs),
    savingCents: bundleSavingFor(price, packs),
    packs,
  };
}

// Vignettes de la fiche quand le groupe a un prix de lot : l'ancien lot (pack séparé)
// est masqué pour ne pas afficher deux vignettes « Les 3 niveaux ».
export function variantsWithoutLegacyBundle(
  variants: readonly PackVariant[],
  offer: GroupBundleOffer | null,
): PackVariant[] {
  return offer ? variants.filter((variant) => !variant.bundle) : [...variants];
}

// Prix du lot saisi dans l'admin : vide donne null (pas de lot).
export function parseBundlePriceInput(
  raw: unknown,
): { ok: true; cents: number | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined) return { ok: true, cents: null };
  if (typeof raw === "number") {
    if (!Number.isInteger(raw) || raw <= 0 || raw > MAX_BUNDLE_PRICE_CENTS) {
      return { ok: false, error: "Prix du lot invalide." };
    }
    return { ok: true, cents: raw };
  }
  if (typeof raw !== "string") return { ok: false, error: "Prix du lot invalide." };
  const parsed = parsePriceInput(raw);
  if (parsed === "invalide") {
    return { ok: false, error: "Prix du lot invalide (exemple : 8,90)." };
  }
  if (parsed !== null && (parsed <= 0 || parsed > MAX_BUNDLE_PRICE_CENTS)) {
    return { ok: false, error: "Prix du lot invalide (exemple : 8,90)." };
  }
  return { ok: true, cents: parsed };
}

// Ce que la fiche produit envoie au navigateur pour le lot : jamais les fichiers privés.
export type PublicBundleOffer = {
  key: string;
  label: string;
  groupSlug: string;
  priceCents: number;
  separateTotalCents: number | null;
  savingCents: number | null;
  pdfCount: number;
  // Niveaux compris, dans l'ordre ("Petite section", ...).
  includes: string[];
  previews: string[];
  // Prix pour la personne connectée : packs du groupe déjà achetés déduits.
  // Égal à priceCents si elle n'a rien acheté du groupe (ou n'est pas connectée).
  buyerPriceCents: number;
  // Niveaux déjà achetés ("PS", "MS"), vide si aucun.
  ownedLevels: string[];
  // Tous les packs du lot sont déjà achetés : le lot n'est plus proposé.
  allOwned: boolean;
};

// Prix du lot recalculé pour la personne connectée (voir buyerBundlePrice).
export type BundleBuyerView = {
  priceCents: number | null;
  ownedPackIds: readonly string[];
};

export function toPublicBundleOffer(
  offer: GroupBundleOffer,
  groupSlug: string,
  variants: readonly PackVariant[],
  previewsOf: (pack: ReadyPdfPack) => string[],
  buyer?: BundleBuyerView | null,
): PublicBundleOffer {
  const labelOf = new Map(variants.map((variant) => [variant.pack.id, variant.label]));
  const ownedIds = new Set(buyer?.ownedPackIds ?? []);
  const ownedPacks = offer.packs.filter((pack) => ownedIds.has(pack.id));
  return {
    key: offer.key,
    label: offer.label,
    groupSlug,
    priceCents: offer.priceCents,
    separateTotalCents: offer.separateTotalCents,
    savingCents: offer.savingCents,
    pdfCount: offer.packs.reduce((total, pack) => total + pack.files.length, 0),
    includes: offer.packs.map((pack) => labelOf.get(pack.id) ?? levelLongLabel(pack.level)),
    previews: offer.packs
      .map((pack) => previewsOf(pack)[0])
      .filter((url): url is string => typeof url === "string"),
    buyerPriceCents: buyer?.priceCents ?? offer.priceCents,
    ownedLevels: ownedPacks.map((pack) => pack.level.trim()),
    allOwned: ownedPacks.length === offer.packs.length,
  };
}
