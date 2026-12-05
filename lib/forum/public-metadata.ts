import type { Metadata } from "next";

import { prisma } from "@/lib/db";
import { metaDescription, pageSocial } from "@/lib/seo";

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export async function forumIndexMetadata(): Promise<Metadata> {
  return pageSocial({
    title: "Forum",
    description:
      "Forum des enseignantes : partages, imagiers et idées autour des packs imprimables pour la maternelle.",
    path: "/forum",
  });
}

export async function forumCategoryMetadata(rawSlug: string): Promise<Metadata> {
  const slug = safeDecode(rawSlug).trim();
  const category = await prisma.forumCategory.findUnique({
    where: { slug },
    select: { slug: true, name: true, description: true },
  });

  if (!category) {
    return {
      title: {
        default: "Catégorie introuvable",
        template: "%s | UsakoSchool",
      },
      robots: { index: false, follow: false },
    };
  }

  return {
    ...pageSocial({
      title: category.name,
      description: metaDescription(
        category.description,
        `Échanges de la catégorie ${category.name} sur le forum des enseignantes.`,
      ),
      path: `/forum/${category.slug}`,
    }),
    title: {
      default: category.name,
      template: "%s | UsakoSchool",
    },
  };
}

export async function forumTopicMetadata(
  rawCategorySlug: string,
  rawTopicSlug: string,
): Promise<Metadata> {
  const categorySlug = safeDecode(rawCategorySlug).trim();
  const topicSlug = safeDecode(rawTopicSlug).trim();
  const topic = await prisma.forumTopic.findUnique({
    where: { slug: topicSlug },
    select: {
      title: true,
      slug: true,
      description: true,
      category: { select: { slug: true } },
    },
  });

  if (!topic) {
    return {
      title: "Sujet introuvable",
      robots: { index: false, follow: false },
    };
  }

  const canonicalCategory = topic.category?.slug ?? categorySlug;
  const description = metaDescription(
    topic.description,
    `Sujet du forum des enseignantes : ${topic.title}`,
  );
  const metadata = pageSocial({
    title: topic.title,
    description,
    path: `/forum/${canonicalCategory}/${topic.slug}`,
  });

  if (topic.category && topic.category.slug !== categorySlug) {
    return {
      ...metadata,
      robots: { index: false, follow: true },
    };
  }

  return metadata;
}
