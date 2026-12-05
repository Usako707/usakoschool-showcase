"use client";

import { useEffect } from "react";

export default function GlobalError({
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
    <html lang="fr">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          fontFamily: "Nunito, Gill Sans, Trebuchet MS, sans-serif",
          color: "#1c2857",
          background: "#f4c7b0",
        }}
      >
        <main style={{ width: "100%", maxWidth: "56rem", margin: "0 auto", padding: "32px 16px" }}>
          <h1 style={{ fontSize: "2rem", fontWeight: 800, color: "#1c2857", margin: 0 }}>
            Le site a rencontré un problème
          </h1>
          <p style={{ fontSize: "1rem", lineHeight: 1.6, color: "#64748b", marginTop: "12px" }}>
            Ce n&apos;est pas de ta faute. Tu peux réessayer, ou revenir à l&apos;accueil.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", marginTop: "20px" }}>
            <button
              type="button"
              onClick={reset}
              style={{
                display: "inline-block",
                background: "white",
                color: "#6b4d91",
                boxShadow: "inset 0 0 0 2px rgba(134, 98, 175, 0.35)",
                padding: "12px 22px",
                border: "none",
                borderRadius: "12px",
                fontWeight: 700,
                fontSize: "14px",
                cursor: "pointer",
              }}
            >
              Réessayer
            </button>
            {/* Lien natif : le routeur Next peut être hors service ici. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              style={{
                display: "inline-block",
                background: "linear-gradient(135deg, #8662af, #6b4d91)",
                padding: "12px 22px",
                color: "white",
                textDecoration: "none",
                borderRadius: "12px",
                fontWeight: 700,
                fontSize: "14px",
              }}
            >
              Retour à l&apos;accueil
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
