import type { MetadataRoute } from "next";

import { prisma } from "@/lib/db";
import { getSiteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [
    { url: siteUrl, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${siteUrl}/packs`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: `${siteUrl}/forum`, lastModified: now, changeFrequency: "daily", priority: 0.7 },
    {
      url: `${siteUrl}/emploi-du-temps`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${siteUrl}/mentions-legales`,
      lastModified: now,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${siteUrl}/confidentialite`,
      lastModified: now,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${siteUrl}/cgv`,
      lastModified: now,
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];

  if (!process.env.DATABASE_URL) {
    return entries;
  }

  try {
    const [packs, categories, topics] = await Promise.all([
      prisma.lexiconPack.findMany({
        where: { isReadyMade: true, status: "published" },
        select: { slug: true, updatedAt: true },
        orderBy: { title: "asc" },
      }),
      prisma.forumCategory.findMany({
        select: { slug: true, updatedAt: true },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.forumTopic.findMany({
        select: {
          slug: true,
          updatedAt: true,
          category: { select: { slug: true } },
        },
        orderBy: { updatedAt: "desc" },
      }),
    ]);

    for (const pack of packs) {
      entries.push({
        url: `${siteUrl}/packs/${encodeURIComponent(pack.slug)}`,
        lastModified: pack.updatedAt,
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }

    for (const category of categories) {
      entries.push({
        url: `${siteUrl}/forum/${encodeURIComponent(category.slug)}`,
        lastModified: category.updatedAt,
        changeFrequency: "daily",
        priority: 0.6,
      });
    }

    for (const topic of topics) {
      if (!topic.category?.slug) {
        continue;
      }

      entries.push({
        url: `${siteUrl}/forum/${encodeURIComponent(topic.category.slug)}/${encodeURIComponent(topic.slug)}`,
        lastModified: topic.updatedAt,
        changeFrequency: "weekly",
        priority: 0.5,
      });
    }
  } catch (error) {
    console.error(error);
  }

  return entries;
}
