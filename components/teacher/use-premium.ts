"use client";

import { useEffect, useState } from "react";

// Lit le droit Premium de la personne connectée, via /api/auth/me.
// Tant que la réponse n'est pas arrivée, on considère qu'il n'est pas Premium
// (les modèles gratuits restent utilisables).
export function usePremium(): boolean {
  const [premium, setPremium] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((response) => response.json())
      .then((data: { user?: { premium?: boolean } | null }) => {
        if (!cancelled) setPremium(Boolean(data.user?.premium));
      })
      .catch(() => {
        if (!cancelled) setPremium(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return premium;
}
