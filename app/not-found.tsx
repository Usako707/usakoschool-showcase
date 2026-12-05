import type { Metadata } from "next";

import { FriendlyError } from "@/components/layout/friendly-error";

export const metadata: Metadata = {
  title: "Page introuvable",
  robots: { index: false, follow: false },
};

export default function NotFoundPage() {
  return (
    <FriendlyError
      title="Page introuvable"
      message="Cette page n'existe pas, ou le lien est incomplet. Tu peux revenir à l'accueil pour continuer."
    />
  );
}
