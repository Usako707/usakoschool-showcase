"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

import { PasswordInput } from "@/components/ui/password-input";
import {
  AuthCard,
  FormMessage,
  authButtonStyle,
  authFieldStyle,
} from "@/components/account/auth-card";
import { PASSWORD_MIN_LENGTH } from "@/lib/auth/password-rules";

export function ResetPasswordForm() {
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    // Le jeton est lu dans l'adresse, puis retiré de la barre d'adresse.
    const found = new URLSearchParams(window.location.search).get("token") ?? "";
    setToken(found);
    if (found) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Les deux mots de passe ne sont pas identiques.");
      return;
    }
    setSending(true);
    try {
      const response = await fetch("/api/auth/reinitialiser-mot-de-passe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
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
    } catch {
      setError("Une erreur réseau est survenue.");
    } finally {
      setSending(false);
    }
  }

  const missing = token === "";

  return (
    <AuthCard title="Nouveau mot de passe" subtitle="Choisis un mot de passe que tu retiendras.">
      {done ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <FormMessage kind="ok">{done}</FormMessage>
          <Link
            href="/teacher/login"
            className="w-full font-bold rounded-xl text-white text-center"
            style={{ ...authButtonStyle, display: "block", textDecoration: "none" }}
          >
            Me connecter
          </Link>
        </div>
      ) : missing ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <FormMessage kind="error">
            Ce lien est incomplet. Demande un nouveau lien depuis la page « Mot de passe oublié ».
          </FormMessage>
          <Link
            href="/mot-de-passe-oublie"
            className="text-sm font-semibold"
            style={{ color: "#8662af" }}
          >
            Demander un nouveau lien
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label
              htmlFor="password"
              className="text-sm font-semibold"
              style={{ color: "#1c2857" }}
            >
              Nouveau mot de passe
            </label>
            <PasswordInput
              id="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={`${PASSWORD_MIN_LENGTH} caractères minimum`}
              required
              minLength={PASSWORD_MIN_LENGTH}
              className="w-full rounded-xl text-sm transition-colors"
              style={authFieldStyle}
            />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label htmlFor="confirm" className="text-sm font-semibold" style={{ color: "#1c2857" }}>
              Répète le mot de passe
            </label>
            <PasswordInput
              id="confirm"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              required
              minLength={PASSWORD_MIN_LENGTH}
              className="w-full rounded-xl text-sm transition-colors"
              style={authFieldStyle}
            />
          </div>
          {error ? (
            <>
              <FormMessage kind="error">{error}</FormMessage>
              <Link
                href="/mot-de-passe-oublie"
                className="text-sm font-semibold"
                style={{ color: "#8662af" }}
              >
                Demander un nouveau lien
              </Link>
            </>
          ) : null}
          <button
            type="submit"
            disabled={sending || token === null}
            className="w-full font-bold rounded-xl text-white cursor-pointer transition-colors disabled:opacity-60"
            style={authButtonStyle}
          >
            {sending ? "Enregistrement..." : "Changer mon mot de passe"}
          </button>
        </form>
      )}
    </AuthCard>
  );
}
