import type { Metadata } from "next";

import { forumTopicMetadata } from "@/lib/forum/public-metadata";

type ForumTopicLayoutProps = {
  children: React.ReactNode;
  params: Promise<{ slug: string; topicSlug: string }>;
};

export async function generateMetadata({ params }: ForumTopicLayoutProps): Promise<Metadata> {
  const { slug, topicSlug } = await params;

  try {
    return await forumTopicMetadata(slug, topicSlug);
  } catch (error) {
    console.error(error);
    return {
      title: "Forum",
      robots: { index: false, follow: false },
    };
  }
}

export default function ForumTopicLayout({ children }: { children: React.ReactNode }) {
  return children;
}
