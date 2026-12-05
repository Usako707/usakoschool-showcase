import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Publier un sujet",
  description: "Publie une ressource pour les autres enseignantes.",
  robots: { index: false, follow: false },
  alternates: { canonical: "/forum/new" },
};

export default function ForumNewLayout({ children }: { children: React.ReactNode }) {
  return children;
}
