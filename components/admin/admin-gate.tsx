"use client";

import { useEffect, useState, type ReactNode } from "react";

type AuthMode = "loading" | "guest" | "forbidden" | "auth";

// Même vérification que la page /admin : compte connecté avec le rôle admin.
// Les routes /api/admin contrôlent aussi le rôle côté serveur.
export function AdminGate({ children }: { children: ReactNode }) {
  const [authMode, setAuthMode] = useState<AuthMode>("loading");

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data) => {
        if (!data?.user) setAuthMode("guest");
        else if (data.user.role !== "admin") setAuthMode("forbidden");
        else setAuthMode("auth");
      })
      .catch(() => setAuthMode("guest"));
  }, []);

  if (authMode === "auth") return <>{children}</>;

  const message =
    authMode === "loading"
      ? "Chargement…"
      : authMode === "guest"
        ? "Non authentifié."
        : "Accès réservé aux administrateurs.";
  return (
    <div
      style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}
    >
      <p style={{ color: authMode === "forbidden" ? "#c0392b" : "#94a3b8", fontSize: "15px" }}>
        {message}
      </p>
    </div>
  );
}
