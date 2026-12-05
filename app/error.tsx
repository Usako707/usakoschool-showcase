"use client";

import { useEffect } from "react";

import { FriendlyError } from "@/components/layout/friendly-error";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <FriendlyError
      title="Oups, quelque chose s'est coincé"
      message="Ce n'est pas de ta faute. Tu peux réessayer, ou revenir à l'accueil."
      onRetry={reset}
    />
  );
}
