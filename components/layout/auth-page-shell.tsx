import type { ReactNode } from "react";

// Même conteneur principal que les autres pages (main + panneau givré),
// pour la connexion et l'inscription : la carte ne flotte plus sur le fond.
export function AuthPageShell({ children }: { children: ReactNode }) {
  return (
    <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
      <div
        className="page-panel"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "min(70vh, 640px)",
        }}
      >
        <div style={{ width: "100%", maxWidth: "420px" }}>{children}</div>
      </div>
    </main>
  );
}
