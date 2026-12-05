"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type AuthMode = "loading" | "guest" | "forbidden" | "auth";

export default function AdminForumPage() {
  const [authMode, setAuthMode] = useState<AuthMode>("loading");

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data) => {
        if (!data?.user) {
          setAuthMode("guest");
        } else if (data.user.role !== "admin") {
          setAuthMode("forbidden");
        } else {
          setAuthMode("auth");
        }
      })
      .catch(() => setAuthMode("guest"));
  }, []);

  if (authMode === "loading") {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}>
        <p style={{ color: "#94a3b8", fontSize: "15px" }}>Chargement…</p>
      </div>
    );
  }

  if (authMode !== "auth") {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}>
        <p style={{ color: "#c0392b", fontSize: "15px" }}>
          {authMode === "guest" ? "Non authentifié." : "Accès réservé aux administrateurs."}
        </p>
      </div>
    );
  }

  const cardStyle: React.CSSProperties = {
    background: "#fff",
    borderRadius: "16px",
    padding: "24px",
    boxShadow: "0 2px 12px rgba(134,98,175,0.08)",
    border: "1px solid rgba(134,98,175,0.12)",
    cursor: "pointer",
    transition: "box-shadow 0.15s",
  };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "20px", fontSize: "13px", color: "#94a3b8" }}>
        <Link href="/admin" style={{ color: "#8662af", textDecoration: "none", fontWeight: 600 }}>Administration</Link>
        <span>›</span>
        <span style={{ color: "#1c2857", fontWeight: 600 }}>Forum</span>
      </div>

      <h1 style={{ fontSize: "22px", fontWeight: 700, color: "#1c2857", margin: "0 0 8px" }}>
        Gestion du forum
      </h1>
      <p style={{ color: "#64748b", fontSize: "14px", margin: "0 0 32px" }}>
        Modération, catégories et utilisateurs.
      </p>

      <div style={{ display: "grid", gap: "16px", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
        <Link href="/admin/forum/moderation" style={{ textDecoration: "none" }}>
          <div style={cardStyle}>
            <div style={{ fontSize: "28px", marginBottom: "10px" }}>🛡️</div>
            <div style={{ fontSize: "16px", fontWeight: 700, color: "#1c2857", marginBottom: "4px" }}>Modération</div>
            <div style={{ fontSize: "13px", color: "#64748b" }}>Signalements, suppression, gestion utilisateurs</div>
          </div>
        </Link>
        <Link href="/admin/forum/categories" style={{ textDecoration: "none" }}>
          <div style={cardStyle}>
            <div style={{ fontSize: "28px", marginBottom: "10px" }}>📂</div>
            <div style={{ fontSize: "16px", fontWeight: 700, color: "#1c2857", marginBottom: "4px" }}>Catégories</div>
            <div style={{ fontSize: "13px", color: "#64748b" }}>Sous-forums, organisation des sujets</div>
          </div>
        </Link>
      </div>
    </div>
  );
}
