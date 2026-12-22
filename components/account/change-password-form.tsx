"use client";

import { useState, type FormEvent } from "react";

import { PasswordInput } from "@/components/ui/password-input";

import { PASSWORD_MIN_LENGTH } from "@/lib/auth/password-rules";

const fieldStyle = {
  padding: "10px 12px",
  borderRadius: "10px",
  border: "1px solid rgba(134,98,175,0.25)",
} as const;

export function ChangePasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setDone(null);
    if (next !== confirm) {
      setError("Les deux nouveaux mots de passe ne sont pas identiques.");
      return;
    }
    setSending(true);
    try {
      const response = await fetch("/api/compte/mot-de-passe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motDePasseActuel: current, nouveauMotDePasse: next }),
      });
      const payload = (await response.json().catch(() => null)) as {
        message?: string;
        error?: string;
      } | null;
      if (!response.ok) {
        setError(payload?.error ?? "Le mot de passe n'a pas pu être changé.");
        return;
      }
      setDone(payload?.message ?? "Ton mot de passe est changé.");
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch {
      setError("Le mot de passe n'a pas pu être changé. Réessaie dans un instant.");
    } finally {
      setSending(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      style={{ display: "flex", flexDirection: "column", gap: "12px", maxWidth: "460px" }}
    >
      <label style={{ display: "flex", flexDirection: "column", gap: "6px", fontWeight: 600 }}>
        Mot de passe actuel
        <PasswordInput
          autoComplete="current-password"
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
          required
          style={fieldStyle}
        />
      </label>
      <label style={{ display: "flex", flexDirection: "column", gap: "6px", fontWeight: 600 }}>
        Nouveau mot de passe
        <PasswordInput
          autoComplete="new-password"
          value={next}
          onChange={(event) => setNext(event.target.value)}
          required
          minLength={PASSWORD_MIN_LENGTH}
          placeholder={`${PASSWORD_MIN_LENGTH} caractères minimum`}
          style={fieldStyle}
        />
      </label>
      <label style={{ display: "flex", flexDirection: "column", gap: "6px", fontWeight: 600 }}>
        Répète le nouveau mot de passe
        <PasswordInput
          autoComplete="new-password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          required
          minLength={PASSWORD_MIN_LENGTH}
          style={fieldStyle}
        />
      </label>
      {error ? (
        <p role="alert" style={{ margin: 0, color: "#b42318", fontWeight: 600 }}>
          {error}
        </p>
      ) : null}
      {done ? (
        <p role="status" style={{ margin: 0, color: "#1f7a4d", fontWeight: 600 }}>
          {done}
        </p>
      ) : null}
      <div>
        <button
          type="submit"
          disabled={sending}
          style={{
            padding: "10px 18px",
            borderRadius: "999px",
            border: "none",
            fontWeight: 700,
            cursor: "pointer",
            background: "#6b4d91",
            color: "#fff",
            opacity: sending ? 0.6 : 1,
          }}
        >
          {sending ? "Enregistrement…" : "Changer mon mot de passe"}
        </button>
      </div>
    </form>
  );
}
