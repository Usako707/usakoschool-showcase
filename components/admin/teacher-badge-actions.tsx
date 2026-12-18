"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const button: React.CSSProperties = {
  border: "none",
  borderRadius: "12px",
  padding: "10px 16px",
  fontWeight: 700,
  fontSize: "14px",
  cursor: "pointer",
};

// Valider ou retirer le badge « Enseignant vérifié » depuis la fiche d'un compte.
// Le retrait demande une confirmation. Le serveur revérifie le rôle admin.
export function TeacherBadgeActions({ userId, verified }: { userId: string; verified: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function send(action: "validate" | "remove") {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/clients/${userId}/badge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "remove" ? { action, confirm: true } : { action }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setMessage({ ok: false, text: data.error ?? "Action impossible." });
        return;
      }
      setMessage({
        ok: true,
        text: action === "remove" ? "Badge retiré." : "Badge validé.",
      });
      setConfirming(false);
      router.refresh();
    } catch {
      setMessage({ ok: false, text: "Erreur réseau." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      {verified ? (
        confirming ? (
          <div
            role="alertdialog"
            aria-label="Confirmer le retrait du badge"
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              padding: "12px 14px",
              borderRadius: "12px",
              background: "rgba(242,139,130,0.10)",
            }}
          >
            <p style={{ margin: 0, fontSize: "14px", color: "#1c2857" }}>
              Retirer le badge de ce compte ? Il perdra les partages, la bibliothèque Tout le monde
              et le forum, comme un compte jamais vérifié, et pourra refaire une vérification.
            </p>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                disabled={busy}
                onClick={() => void send("remove")}
                style={{ ...button, background: "#c0392b", color: "#fff" }}
              >
                {busy ? "Retrait..." : "Oui, retirer le badge"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming(false)}
                style={{ ...button, background: "#e2e8f0", color: "#1c2857" }}
              >
                Annuler
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirming(true)}
            style={{
              ...button,
              alignSelf: "flex-start",
              background: "rgba(242,139,130,0.12)",
              color: "#c0392b",
            }}
          >
            Retirer le badge
          </button>
        )
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void send("validate")}
          style={{ ...button, alignSelf: "flex-start", background: "#6b4d91", color: "#fff" }}
        >
          {busy ? "Validation..." : "Valider le badge"}
        </button>
      )}
      {message ? (
        <p
          role="status"
          style={{ margin: 0, fontSize: "14px", color: message.ok ? "#1f7a5c" : "#c0392b" }}
        >
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
