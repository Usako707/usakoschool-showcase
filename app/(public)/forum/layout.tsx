import type { Metadata } from "next";

import { forumIndexMetadata } from "@/lib/forum/public-metadata";

export async function generateMetadata(): Promise<Metadata> {
  return {
    ...forumIndexMetadata(),
    title: {
      default: "Forum",
      template: "%s | UsakoSchool",
    },
  };
}

export default function ForumSectionLayout({ children }: { children: React.ReactNode }) {
  return children;
}
