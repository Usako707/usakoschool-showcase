"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import {
  AuthCard,
  FormMessage,
  authButtonStyle,
  authFieldStyle,
} from "@/components/account/auth-card";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSending(true);
    try {
      const response = await fetch("/api/auth/mot-de-passe-oublie", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const payload = (await response.json().catch(() => null)) as {
        message?: string;
        error?: string;
      } | null;
      if (!response.ok) {
        setError(payload?.error ?? "La demande n'a pas pu aboutir. Réessaie dans un instant.");
        return;
      }
      setMessage(payload?.message ?? "");
    } catch {
      setError("Une erreur réseau est survenue.");
    } finally {
      setSending(false);
    }
  }

  return (
    <AuthCard
      title="Mot de passe oublié"
      subtitle="Indique ton e-mail, on t'envoie un lien pour en choisir un nouveau."
    >
      {message ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <FormMessage kind="ok">{message}</FormMessage>
        </div>
      ) : (
        <form onSubmit={onSubmit} style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label htmlFor="email" className="text-sm font-semibold" style={{ color: "#1c2857" }}>
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="maitresse@ecole.fr"
              required
              className="w-full rounded-xl text-sm transition-colors"
              style={authFieldStyle}
            />
          </div>
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          <button
            type="submit"
            disabled={sending}
            className="w-full font-bold rounded-xl text-white cursor-pointer transition-colors disabled:opacity-60"
            style={authButtonStyle}
          >
            {sending ? "Envoi..." : "Recevoir le lien"}
          </button>
        </form>
      )}
      <p className="text-sm text-center" style={{ color: "#64748b", marginTop: "24px" }}>
        <Link href="/teacher/login" className="font-semibold" style={{ color: "#8662af" }}>
          Retour à la connexion
        </Link>
      </p>
    </AuthCard>
  );
}
