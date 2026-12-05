// Packs PDF prêts à imprimer.
// Les packs sont rangés en base (table ready_pdf_packs) et gérés depuis /admin/pdf-prets.
// Ce fichier ne contient que la logique pure (sans Prisma) : prix, aperçus, validation.

export const MAX_PREVIEWS = 4;
export const MAX_PDF_FILES = 10;

export type ReadyPdfPackFile = {
  id: string;
  name: string;
  fileKey: string;
};

export type ReadyPdfPack = {
  id: string;
  slug: string;
  title: string;
  level: string;
  description: string;
  pagesLabel: string | null;
  // Prix en centimes d'euro, null si le prix n'est pas encore fixé.
  priceCents: number | null;
  visible: boolean;
  sortOrder: number;
  files: ReadyPdfPackFile[];
  previewKeys: string[];
  // Groupe de niveaux (null : pack seul, affiché comme avant).
  group: { id: string; slug: string; title: string } | null;
  groupOrder: number;
  // Nom du niveau sur la vignette, null : déduit du niveau.
  variantLabel: string | null;
  // Lot qui réunit tous les niveaux du groupe.
  groupBundle: boolean;
  // Date d'ajout en boutique (ISO), pour le tri « Nouveautés ».
  createdAt: string;
};

export function formatPackPrice(priceCents: number | null): string {
  if (priceCents === null) return "Prix à venir";
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(
    priceCents / 100,
  );
}

// Clé d'aperçu déposé depuis l'admin : fichier privé servi par /api/pdf-prets/apercu.
export const UPLOADED_PREVIEW_NAME = /^apercu-[0-9a-f]{32}\.(png|jpg|webp)$/;
// Clé d'aperçu historique : fichier statique de public/pdf-prets.
const STATIC_PREVIEW_PATH = /^\/pdf-prets\/[a-z0-9-]+\.(svg|png|jpg|webp)$/;

export function isValidPreviewKey(key: string): boolean {
  return UPLOADED_PREVIEW_NAME.test(key) || STATIC_PREVIEW_PATH.test(key);
}

// URL publique d'un aperçu à partir de sa clé.
export function previewUrl(key: string): string | null {
  if (STATIC_PREVIEW_PATH.test(key)) return key;
  if (UPLOADED_PREVIEW_NAME.test(key)) return `/api/pdf-prets/apercu/${key}`;
  return null;
}

export function packPreviewUrls(pack: Pick<ReadyPdfPack, "previewKeys">): string[] {
  return pack.previewKeys
    .map(previewUrl)
    .filter((url): url is string => url !== null)
    .slice(0, MAX_PREVIEWS);
}

// Lit la colonne JSON preview_keys sans faire confiance à son contenu.
export function parsePreviewKeys(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((key): key is string => typeof key === "string" && isValidPreviewKey(key));
}

// "4,90", "4.90", "4,9 €" donnent 490. Vide donne null (prix à venir).
export function parsePriceInput(raw: string): number | null | "invalide" {
  const cleaned = raw.replace(/€/g, "").replace(/\s/g, "").replace(",", ".");
  if (cleaned === "") return null;
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(cleaned)) return "invalide";
  return Math.round(Number(cleaned) * 100);
}

export function priceInputValue(priceCents: number | null): string {
  if (priceCents === null) return "";
  return (priceCents / 100).toFixed(2).replace(".", ",");
}

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

export type PackFieldsInput = {
  slug: string;
  title: string;
  level: string;
  description: string;
  pagesLabel: string;
  price: string;
};

export type PackFields = {
  slug: string;
  title: string;
  level: string;
  description: string;
  pagesLabel: string | null;
  priceCents: number | null;
};

// Valide les champs texte du formulaire admin. Renvoie un message d'erreur en français.
export function validatePackFields(
  input: PackFieldsInput,
): { ok: true; fields: PackFields } | { ok: false; error: string } {
  const title = input.title.trim();
  const level = input.level.trim();
  const description = input.description.trim();
  const pagesLabel = input.pagesLabel.trim();
  const slug = (input.slug.trim() || slugify(`${title} ${level}`)).toLowerCase();

  if (!title || title.length > 160)
    return { ok: false, error: "Le titre est obligatoire (160 caractères au plus)." };
  if (!level || level.length > 60)
    return { ok: false, error: "Le niveau est obligatoire (60 caractères au plus)." };
  if (!description || description.length > 2000) {
    return { ok: false, error: "La description est obligatoire (2000 caractères au plus)." };
  }
  if (pagesLabel.length > 120) return { ok: false, error: "Le nombre de pages est trop long." };
  if (!SLUG_PATTERN.test(slug) || slug.length > 120) {
    return {
      ok: false,
      error: "L'identifiant ne doit contenir que des minuscules, chiffres et tirets.",
    };
  }
  const priceCents = parsePriceInput(input.price);
  if (priceCents === "invalide")
    return { ok: false, error: "Le prix doit ressembler à 3,90 (ou rester vide)." };

  return {
    ok: true,
    fields: { slug, title, level, description, pagesLabel: pagesLabel || null, priceCents },
  };
}

// Calcule le nouvel ordre après un déplacement d'un cran vers le haut ou le bas.
// Renvoie la liste des ids dans le nouvel ordre, ou null si le déplacement est impossible.
export function movePackOrder(
  orderedIds: string[],
  id: string,
  direction: "haut" | "bas",
): string[] | null {
  const index = orderedIds.indexOf(id);
  if (index === -1) return null;
  const target = direction === "haut" ? index - 1 : index + 1;
  if (target < 0 || target >= orderedIds.length) return null;
  const next = [...orderedIds];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

// Un pack peut être acheté s'il est visible, a un prix et au moins un PDF déposé.
export function isPackPurchasable(
  pack: Pick<ReadyPdfPack, "visible" | "priceCents"> & { files: readonly unknown[] },
): boolean {
  return pack.visible && pack.priceCents !== null && pack.priceCents > 0 && pack.files.length > 0;
}

// Nom affiché d'un PDF : celui saisi, sinon le nom du fichier envoyé sans extension.
export function pdfDisplayName(raw: string, fallbackFileName = ""): string | null {
  const name = (
    raw.trim() ||
    fallbackFileName
      .replace(/\.pdf$/i, "")
      .replace(/[-_]+/g, " ")
      .trim()
  ).slice(0, 160);
  return name || null;
}
