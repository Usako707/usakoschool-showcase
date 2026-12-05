import type { Metadata } from "next";

import { forumCategoryMetadata } from "@/lib/forum/public-metadata";

type ForumCategoryLayoutProps = {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: ForumCategoryLayoutProps): Promise<Metadata> {
  const { slug } = await params;

  try {
    return await forumCategoryMetadata(slug);
  } catch (error) {
    console.error(error);
    return {
      title: "Forum",
      robots: { index: false, follow: false },
    };
  }
}

export default function ForumCategoryLayout({ children }: { children: React.ReactNode }) {
  return children;
}
