"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type ProofRow = {
  userId: string;
  email: string;
  name: string;
  fileName: string | null;
  schoolName: string | null;
  submittedAt: string;
};

export default function AdminVerificationsPage() {
  const [mode, setMode] = useState<"loading" | "guest" | "forbidden" | "auth">("loading");
  const [rows, setRows] = useState<ProofRow[]>([]);
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    const response = await fetch("/api/admin/verifications");
    const payload = (await response.json()) as { proofs?: ProofRow[]; error?: string };

    if (!response.ok) {
      setNotice(payload.error ?? "Impossible de charger les justificatifs.");
      return;
    }

    setRows(payload.proofs ?? []);
    setNotice(payload.proofs?.length ? "Justificatifs en attente." : "Aucun justificatif en attente.");
  }

  useEffect(() => {
    let cancelled = false;

    async function start() {
      const meResponse = await fetch("/api/auth/me");
      const mePayload = (await meResponse.json()) as { user: { role: string } | null };

      if (cancelled) {
        return;
      }

      if (!mePayload.user) {
        setMode("guest");
        return;
      }

      if (mePayload.user.role !== "admin") {
        setMode("forbidden");
        return;
      }

      setMode("auth");
      await load();
    }

    void start();

    return () => {
      cancelled = true;
    };
  }, []);

  async function decide(userId: string, decision: "approve" | "reject") {
    setBusyId(userId);

    try {
      const response = await fetch(`/api/admin/verifications/${userId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        setNotice(payload.error ?? "Décision impossible.");
        return;
      }

      await load();
      setNotice(decision === "approve" ? "Compte vérifié." : "Justificatif refusé.");
    } catch {
      setNotice("Erreur réseau.");
    } finally {
      setBusyId(null);
    }
  }

  if (mode !== "auth") {
    return (
      <p style={{ color: "#64748b", fontSize: "14px" }}>
        {mode === "forbidden" ? "Accès réservé aux administrateurs." : "Chargement..."}
      </p>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <div>
        <h1 style={{ fontSize: "22px", fontWeight: 700, color: "#1c2857", margin: "0 0 8px" }}>
          Vérifications enseignantes
        </h1>
        <p style={{ color: "#64748b", fontSize: "14px", margin: 0 }}>{notice}</p>
      </div>
      <Link href="/admin" style={{ color: "#6b4d91", fontWeight: 600, fontSize: "14px" }}>
        Retour à l&apos;administration
      </Link>
      {rows.length === 0 ? (
        <p style={{ color: "#64748b", fontSize: "14px" }}>Rien à valider.</p>
      ) : (
        rows.map((row) => (
          <article
            key={row.userId}
            style={{
              background: "#fff",
              borderRadius: "16px",
              padding: "20px",
              border: "1px solid rgba(134,98,175,0.12)",
              display: "flex",
              flexDirection: "column",
              gap: "8px",
            }}
          >
            <strong style={{ color: "#1c2857" }}>{row.name}</strong>
            <span style={{ color: "#64748b", fontSize: "14px" }}>
              {row.email}
              {row.schoolName ? ` · ${row.schoolName}` : ""}
            </span>
            <a href={`/api/admin/verifications/${row.userId}/proof`} style={{ color: "#6b4d91", fontWeight: 600, fontSize: "14px" }}>
              Ouvrir le justificatif{row.fileName ? ` (${row.fileName})` : ""}
            </a>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                disabled={busyId === row.userId}
                onClick={() => void decide(row.userId, "approve")}
                style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", color: "#fff", border: 0, borderRadius: "12px", padding: "8px 14px", fontWeight: 700, cursor: "pointer" }}
              >
                Accepter
              </button>
              <button
                type="button"
                disabled={busyId === row.userId}
                onClick={() => void decide(row.userId, "reject")}
                style={{ background: "rgba(242,139,130,0.12)", color: "#c0392b", border: 0, borderRadius: "12px", padding: "8px 14px", fontWeight: 600, cursor: "pointer" }}
              >
                Refuser
              </button>
            </div>
          </article>
        ))
      )}
    </div>
  );
}
