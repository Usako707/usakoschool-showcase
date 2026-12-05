import { access, readdir } from "node:fs/promises";
import path from "node:path";

import { CATALOGUE_ASSET_PREFIX } from "@/lib/catalogue-assets";
import { resolveManagedResourcePath } from "@/lib/resource-file-storage";

export const SITE_GALLERY_URL_PREFIX = CATALOGUE_ASSET_PREFIX;

const PUBLIC_PACKS_ROOT = path.resolve(process.cwd(), "public", "assets", "packs");

const PACK_TITLES: Record<string, string> = {
  emotions: "Émotions",
  animaux: "Animaux",
  couleurs: "Couleurs",
  formes: "Formes",
  corps: "Corps humain",
  famille: "Famille",
  fruits: "Fruits",
  legumes: "Légumes",
  vetements: "Vêtements",
  meteo: "Météo",
  saisons: "Saisons",
  scolaire: "Matériel scolaire",
  vehicules: "Véhicules",
};

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);

export type SiteGalleryImage = {
  id: string;
  label: string;
  displayLabel: string;
  packKey: string;
  packTitle: string;
  imageUrl: string;
  fileName: string;
};

/**
 * Fold a label to the gallery basename.
 * French ligatures (œ, æ) are expanded first: NFD does not decompose them,
 * so « cœur » must match `coeur.png` rather than collapsing to `cur`.
 */
export function normalizeGalleryLabel(label: string) {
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

function toDisplayLabel(fileBase: string) {
  if (!fileBase) return fileBase;
  return fileBase.charAt(0).toUpperCase() + fileBase.slice(1);
}

function resolveInsidePacksRoot(relativePath: string) {
  const normalized = relativePath.replace(/\\/g, "/").replace(/^\/+/, "");
  const resolved = path.resolve(PUBLIC_PACKS_ROOT, normalized);

  if (resolved === PUBLIC_PACKS_ROOT || !resolved.startsWith(`${PUBLIC_PACKS_ROOT}${path.sep}`)) {
    return null;
  }

  return resolved;
}

export function isSiteGalleryFileUrl(fileUrl: string) {
  return fileUrl.startsWith(SITE_GALLERY_URL_PREFIX);
}

export function resolveSiteGalleryPath(fileUrl: string): string | null {
  if (!isSiteGalleryFileUrl(fileUrl)) {
    return null;
  }

  const relativeFromPacks = fileUrl.slice(SITE_GALLERY_URL_PREFIX.length);
  return resolveInsidePacksRoot(relativeFromPacks);
}

/** Resolve a lexicon asset image from private storage or the site gallery. */
export function resolveLexiconImagePath(fileUrl: string): string | null {
  return resolveManagedResourcePath(fileUrl) ?? resolveSiteGalleryPath(fileUrl);
}

export function inferLexiconImageContentType(fileUrl: string) {
  const extension = path.extname(fileUrl).toLowerCase();

  if (extension === ".jpg" || extension === ".jpeg") return "image/jpeg";
  if (extension === ".webp") return "image/webp";
  if (extension === ".gif") return "image/gif";
  return "image/png";
}

export function isLexiconImageFile(fileUrl: string) {
  const extension = path.extname(fileUrl).toLowerCase();
  return IMAGE_EXTENSIONS.has(extension);
}

async function fileExists(filePath: string) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function listSiteGalleryImages(): Promise<SiteGalleryImage[]> {
  if (!(await fileExists(PUBLIC_PACKS_ROOT))) {
    return [];
  }

  const entries = await readdir(PUBLIC_PACKS_ROOT, { withFileTypes: true });
  const images: SiteGalleryImage[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }

    const packKey = entry.name;
    const packDir = path.join(PUBLIC_PACKS_ROOT, packKey);
    const files = await readdir(packDir, { withFileTypes: true });

    for (const file of files) {
      if (!file.isFile()) continue;

      const extension = path.extname(file.name).toLowerCase();
      if (!IMAGE_EXTENSIONS.has(extension)) continue;

      const fileBase = path.basename(file.name, extension);
      const label = normalizeGalleryLabel(fileBase);
      if (!label) continue;

      const imageUrl = `${SITE_GALLERY_URL_PREFIX}${packKey}/${file.name}`.replace(/\\/g, "/");

      images.push({
        id: `${packKey}/${fileBase}`,
        label,
        displayLabel: toDisplayLabel(fileBase),
        packKey,
        packTitle: PACK_TITLES[packKey] ?? packKey,
        imageUrl,
        fileName: file.name,
      });
    }
  }

  images.sort((a, b) => {
    const packCmp = a.packTitle.localeCompare(b.packTitle, "fr");
    if (packCmp !== 0) return packCmp;
    return a.displayLabel.localeCompare(b.displayLabel, "fr");
  });

  return images;
}

export type SiteGalleryPackSummary = {
  packKey: string;
  packTitle: string;
  count: number;
};

/** Keep every image, or only those whose folder key matches `packKey`. */
export function filterSiteGalleryImages(
  images: SiteGalleryImage[],
  packKey?: string | null,
): SiteGalleryImage[] {
  const key = String(packKey ?? "").trim();
  if (!key || key === "all" || key === "*") return images;
  return images.filter((image) => image.packKey === key);
}

/** One entry per pack folder that currently has at least one image. */
export function summarizeSiteGalleryPacks(images: SiteGalleryImage[]): SiteGalleryPackSummary[] {
  const byKey = new Map<string, SiteGalleryPackSummary>();

  for (const image of images) {
    const current = byKey.get(image.packKey);
    if (current) {
      current.count += 1;
      continue;
    }
    byKey.set(image.packKey, {
      packKey: image.packKey,
      packTitle: image.packTitle,
      count: 1,
    });
  }

  return [...byKey.values()].sort((a, b) => a.packTitle.localeCompare(b.packTitle, "fr"));
}

export async function findSiteGalleryImageForLabel(
  label: string,
): Promise<SiteGalleryImage | null> {
  const normalized = normalizeGalleryLabel(label);
  if (!normalized) return null;

  const images = await listSiteGalleryImages();
  return images.find((image) => image.label === normalized) ?? null;
}

export function findSiteGalleryImageForLabelSync(
  label: string,
  images: SiteGalleryImage[],
): SiteGalleryImage | null {
  const normalized = normalizeGalleryLabel(label);
  if (!normalized) return null;
  return images.find((image) => image.label === normalized) ?? null;
}
