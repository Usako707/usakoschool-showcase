"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export function SchoolJoinPanel({
  schoolName,
  token,
  code,
}: {
  schoolName: string;
  token: string | null;
  code: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [joinedMessage, setJoinedMessage] = useState("");

  const handleJoin = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/school/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, code }),
      });
      const payload = (await response.json()) as {
        joined?: boolean;
        alreadyMember?: boolean;
        schoolName?: string;
        error?: string;
      };
      if (!response.ok) {
        setError(payload.error ?? "Impossible de rejoindre cette école.");
        return;
      }
      setJoinedMessage(
        payload.alreadyMember
          ? `Tu fais déjà partie de ${payload.schoolName ?? schoolName}. Ton accès Premium est actif !`
          : `Bienvenue dans ${payload.schoolName ?? schoolName} ! Ton accès Premium est maintenant actif.`,
      );
      router.refresh();
    } catch {
      setError("Erreur réseau lors de la validation.");
    } finally {
      setBusy(false);
    }
  };

  if (joinedMessage) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <p
          className="text-sm"
          style={{
            margin: 0,
            padding: "12px 14px",
            borderRadius: 14,
            background: "rgba(99,198,168,0.22)",
            color: "#1c2857",
          }}
        >
          {joinedMessage}
        </p>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
          <Link href="/teacher" style={{ color: "#6b4d91", fontWeight: 700, fontSize: 14 }}>
            Accéder à mon atelier
          </Link>
          <Link href="/teacher/ecole" style={{ color: "#6b4d91", fontWeight: 700, fontSize: 14 }}>
            Voir mon école
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {error ? (
        <p
          className="text-sm"
          style={{
            margin: 0,
            padding: "12px 14px",
            borderRadius: 14,
            background: "rgba(239,68,68,0.12)",
            color: "#b91c1c",
          }}
        >
          {error}
        </p>
      ) : null}
      <div>
        <button
          type="button"
          onClick={() => void handleJoin()}
          disabled={busy}
          style={{
            border: "none",
            borderRadius: 14,
            padding: "12px 20px",
            background: "#6b4d91",
            color: "#fff",
            cursor: "pointer",
            fontWeight: 700,
            fontSize: 14,
          }}
        >
          {busy ? "Activation..." : `Rejoindre ${schoolName}`}
        </button>
      </div>
    </div>
  );
}
