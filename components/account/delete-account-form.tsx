"use client";

import { useState, type FormEvent } from "react";

import { PasswordInput } from "@/components/ui/password-input";
const fieldStyle = {
  padding: "10px 12px",
  borderRadius: "10px",
  border: "1px solid rgba(134,98,175,0.25)",
} as const;

const buttonBase = {
  padding: "10px 18px",
  borderRadius: "999px",
  border: "none",
  fontWeight: 700,
  cursor: "pointer",
} as const;

export function DeleteAccountForm() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [askFinal, setAskFinal] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setOpen(false);
    setAskFinal(false);
    setPassword("");
    setUnderstood(false);
    setError(null);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!password || !understood) {
      setError("Indique ton mot de passe et coche la case pour continuer.");
      return;
    }
    setAskFinal(true);
  }

  async function confirmDeletion() {
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/compte/supprimer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motDePasse: password, confirmation: true }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? "La suppression n'a pas pu aboutir.");
        setAskFinal(false);
        return;
      }
      window.location.replace("/mon-compte?supprime=1");
    } catch {
      setError("La suppression n'a pas pu aboutir. Réessaie dans un instant.");
      setAskFinal(false);
    } finally {
      setSending(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={{ ...buttonBase, background: "#fff", color: "#b42318", border: "1px solid #f3b4ae" }}
      >
        Supprimer mon compte
      </button>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        maxWidth: "460px",
        padding: "18px",
        borderRadius: "16px",
        border: "1px solid #f3b4ae",
        background: "#fff7f6",
      }}
    >
      <label style={{ display: "flex", flexDirection: "column", gap: "6px", fontWeight: 600 }}>
        Ton mot de passe
        <PasswordInput
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          disabled={askFinal || sending}
          style={fieldStyle}
        />
      </label>
      <label style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
        <input
          type="checkbox"
          checked={understood}
          onChange={(event) => setUnderstood(event.target.checked)}
          disabled={askFinal || sending}
          style={{ marginTop: "5px" }}
        />
        <span>J&apos;ai compris que la suppression est définitive.</span>
      </label>

      {askFinal ? (
        <div role="alertdialog" aria-live="assertive" style={{ display: "grid", gap: "10px" }}>
          <p style={{ margin: 0, fontWeight: 700, color: "#b42318" }}>
            Dernière vérification : on supprime vraiment ton compte&nbsp;?
          </p>
          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={confirmDeletion}
              disabled={sending}
              style={{ ...buttonBase, background: "#b42318", color: "#fff" }}
            >
              {sending ? "Suppression…" : "Oui, supprimer définitivement"}
            </button>
            <button
              type="button"
              onClick={() => setAskFinal(false)}
              disabled={sending}
              style={{ ...buttonBase, background: "#ede7f6", color: "#4c3670" }}
            >
              Non, je garde mon compte
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <button type="submit" style={{ ...buttonBase, background: "#b42318", color: "#fff" }}>
            Continuer
          </button>
          <button
            type="button"
            onClick={reset}
            style={{ ...buttonBase, background: "#ede7f6", color: "#4c3670" }}
          >
            Annuler
          </button>
        </div>
      )}

      {error ? (
        <p role="alert" style={{ margin: 0, color: "#b42318" }}>
          {error}
        </p>
      ) : null}
    </form>
  );
}
