import type { Metadata } from "next";

export const SITE_NAME = "UsakoSchool";

export const SITE_DESCRIPTION =
  "Coloriages mystère, fiches de maths, vocabulaire et packs imprimables pour les enseignantes de maternelle et de primaire, et les parents en IEF.";

export function getSiteUrl() {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();

  if (raw) {
    try {
      const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      return new URL(withProtocol).origin;
    } catch {
      // URL invalide: repli local.
    }
  }

  return "http://localhost:3000";
}

/** Site de test : SITE_NOINDEX=1, ou hôte public qui commence par test. */
export function isStagingNoindex() {
  if (process.env.SITE_NOINDEX === "1") {
    return true;
  }

  try {
    return new URL(getSiteUrl()).hostname.startsWith("test.");
  } catch {
    return false;
  }
}

export function metaDescription(value: string | null | undefined, fallback: string, max = 160) {
  const cleaned = value?.replace(/\s+/g, " ").trim();

  if (!cleaned) {
    return fallback;
  }

  if (cleaned.length <= max) {
    return cleaned;
  }

  const sliced = cleaned.slice(0, max - 1).trimEnd();
  const lastSpace = sliced.lastIndexOf(" ");
  const base = lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced;
  return `${base}...`;
}

type SocialInput = {
  title: string;
  description: string;
  path: string;
  images?: { url: string; alt: string }[];
};

export function pageSocial({ title, description, path, images }: SocialInput): Metadata {
  return {
    title,
    description,
    alternates: {
      canonical: path,
    },
    openGraph: {
      title,
      description,
      url: path,
      locale: "fr_FR",
      type: "website",
      siteName: SITE_NAME,
      images,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: images?.map((image) => image.url),
    },
  };
}

export function jsonLd(data: unknown) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
