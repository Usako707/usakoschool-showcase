import { accessSync } from "node:fs";
import { cache } from "react";

import type { ResourceTheme } from "@prisma/client";

import { prisma } from "@/lib/db";
import { resolvePackCoverUrl } from "@/lib/packs/covers";
import { resourceThemeLabel } from "@/lib/packs/theme-label";
import { metaDescription } from "@/lib/seo";
import {
  findSiteGalleryImageForLabelSync,
  isSiteGalleryFileUrl,
  listSiteGalleryImages,
  normalizeGalleryLabel,
  resolveSiteGalleryPath,
  type SiteGalleryImage,
} from "@/lib/site-gallery";

const CARD_PREVIEW_LIMIT = 4;
const DETAIL_PREVIEW_LIMIT = 12;

export type PublicPackPreview = {
  label: string;
  alt: string;
  imageUrl?: string;
  color?: string;
  shape?: string;
};

export type PublicPackSummary = {
  slug: string;
  title: string;
  description: string | null;
  theme: ResourceTheme;
  level: string;
  subject: string;
  previews: PublicPackPreview[];
};

export type PublicPackDetail = PublicPackSummary & {
  fullDescription: string | null;
};

export function publicThemeLabel(theme: ResourceTheme) {
  return resourceThemeLabel(theme);
}

export function parsePublicTheme(value: string | string[] | undefined): ResourceTheme | undefined {
  const raw = Array.isArray(value) ? value[0] : value;

  if (raw === "Fantasy" || raw === "General") {
    return raw;
  }

  return undefined;
}

function resolvePublicPreviewUrl(
  imageUrl: string | null | undefined,
  label: string,
  gallery: SiteGalleryImage[],
) {
  if (imageUrl && isSiteGalleryFileUrl(imageUrl) && resolveSiteGalleryPath(imageUrl)) {
    return imageUrl;
  }

  return findSiteGalleryImageForLabelSync(label, gallery)?.imageUrl ?? null;
}

const COLOR_BY_LABEL: Record<string, string> = {
  rouge: "#e23d3d",
  carmin: "#960018",
  rose: "#f4a4b8",
  bordeaux: "#6d1220",
  bleu: "#3b82f6",
  azur: "#4aa3df",
  indigo: "#3f2e7a",
  turquoise: "#2ec4b6",
  vert: "#3cb371",
  olive: "#808000",
  emeraude: "#2e8b57",
  lime: "#b6e23a",
  jaune: "#f7c948",
  or: "#d4a017",
  ambre: "#ffbf00",
  citron: "#fff44f",
  marron: "#8b5a2b",
  gris: "#9aa0a6",
  noir: "#1c2857",
  blanc: "#f7f4ef",
  violet: "#8662af",
};

const SHAPE_LABELS = new Set([
  "cercle",
  "carre",
  "triangle",
  "rectangle",
  "ovale",
  "losange",
  "trapeze",
  "pentagone",
  "etoile",
  "coeur",
  "croissant",
  "croix",
  "hexagone",
  "octogone",
  "demicercle",
  "fleche",
]);

function existingCoverUrl(slug: string, title: string) {
  const imageUrl = resolvePackCoverUrl({ slug, title });
  if (!imageUrl) {
    return null;
  }

  const filePath = resolveSiteGalleryPath(imageUrl);
  if (!filePath) {
    return null;
  }

  try {
    accessSync(filePath);
    return imageUrl;
  } catch {
    return null;
  }
}

function symbolicPreviews(
  title: string,
  labels: string[],
  limit: number,
): PublicPackPreview[] | null {
  if (labels.length === 0) {
    return null;
  }

  const colors = labels.filter((label) => COLOR_BY_LABEL[normalizeGalleryLabel(label)]);
  const shapes = labels.filter((label) => SHAPE_LABELS.has(normalizeGalleryLabel(label)));
  const colorShare = colors.length / labels.length;
  const shapeShare = shapes.length / labels.length;

  if (colors.length > 0 && colorShare >= 0.6 && colors.length >= shapes.length) {
    return colors.slice(0, limit).map((label) => ({
      label,
      color: COLOR_BY_LABEL[normalizeGalleryLabel(label)],
      alt: `${label}, couleur du pack ${title}`,
    }));
  }

  if (shapes.length > 0 && shapeShare >= 0.6 && shapes.length > colors.length) {
    return shapes.slice(0, limit).map((label) => ({
      label,
      shape: normalizeGalleryLabel(label),
      alt: `${label}, forme du pack ${title}`,
    }));
  }

  return null;
}

function collectPreviews(
  pack: { slug: string; title: string },
  items: Array<{ label: string; assets: Array<{ imageUrl: string }> }>,
  gallery: SiteGalleryImage[],
  limit: number,
) {
  const previews: PublicPackPreview[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    if (previews.length >= limit) {
      break;
    }

    const imageUrl = resolvePublicPreviewUrl(item.assets[0]?.imageUrl, item.label, gallery);

    if (!imageUrl || seen.has(imageUrl)) {
      continue;
    }

    seen.add(imageUrl);
    const label = item.label.trim() || pack.title;
    previews.push({
      label,
      imageUrl,
      alt: `${label}, illustration du pack ${pack.title}`,
    });
  }

  if (previews.length > 0) {
    return previews;
  }

  const labels = items.map((item) => item.label.trim()).filter(Boolean);
  const symbolic = symbolicPreviews(pack.title, labels, limit);
  if (symbolic) {
    return symbolic;
  }

  const coverUrl = existingCoverUrl(pack.slug, pack.title);
  if (coverUrl) {
    return [
      {
        label: pack.title,
        imageUrl: coverUrl,
        alt: `Aperçu illustré du pack ${pack.title}`,
      },
    ];
  }

  return [];
}

const publishedReadyWhere = {
  isReadyMade: true,
  status: "published" as const,
};

async function loadPackRows(theme?: ResourceTheme) {
  const gallery = await listSiteGalleryImages();
  const packs = await prisma.lexiconPack.findMany({
    where: {
      ...publishedReadyWhere,
      ...(theme ? { theme } : {}),
    },
    orderBy: [{ title: "asc" }],
    select: {
      slug: true,
      title: true,
      description: true,
      theme: true,
      level: true,
      subject: true,
      items: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: {
          label: true,
          assets: {
            where: { status: "approved" },
            orderBy: [{ createdAt: "desc" }],
            take: 1,
            select: { imageUrl: true },
          },
        },
      },
    },
  });

  return { gallery, packs };
}

export async function listPublicPacks(theme?: ResourceTheme): Promise<PublicPackSummary[]> {
  const { gallery, packs } = await loadPackRows(theme);

  return packs.map((pack) => ({
    slug: pack.slug,
    title: pack.title,
    description: metaDescription(pack.description, "", 140) || null,
    theme: pack.theme,
    level: pack.level,
    subject: pack.subject,
    previews: collectPreviews(pack, pack.items, gallery, CARD_PREVIEW_LIMIT),
  }));
}

export const getPublicPack = cache(async (slug: string): Promise<PublicPackDetail | null> => {
  const gallery = await listSiteGalleryImages();
  const pack = await prisma.lexiconPack.findFirst({
    where: {
      slug,
      ...publishedReadyWhere,
    },
    select: {
      slug: true,
      title: true,
      description: true,
      theme: true,
      level: true,
      subject: true,
      items: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: {
          label: true,
          assets: {
            where: { status: "approved" },
            orderBy: [{ createdAt: "desc" }],
            take: 1,
            select: { imageUrl: true },
          },
        },
      },
    },
  });

  if (!pack) {
    return null;
  }

  const fullDescription = pack.description?.replace(/\s+/g, " ").trim() || null;

  return {
    slug: pack.slug,
    title: pack.title,
    description: metaDescription(fullDescription, "", 220) || null,
    fullDescription,
    theme: pack.theme,
    level: pack.level,
    subject: pack.subject,
    previews: collectPreviews(pack, pack.items, gallery, DETAIL_PREVIEW_LIMIT),
  };
});
