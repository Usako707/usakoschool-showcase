"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { AuthPageShell } from "@/components/layout/auth-page-shell";
import { PasswordInput } from "@/components/ui/password-input";
import { safeReturnPath } from "@/lib/auth/email-verified";

type FormState = {
  email: string;
  password: string;
};

export default function TeacherLoginPage() {
  const router = useRouter();
  const [form, setForm] = useState<FormState>({ email: "", password: "" });
  const [error, setError] = useState<string>("");
  const [isLoading, setIsLoading] = useState(false);
  // ?retour=/packs : on revient sur la page d'avant après la connexion.
  const [returnPath, setReturnPath] = useState<string | null>(null);

  useEffect(() => {
    const retour = safeReturnPath(new URLSearchParams(window.location.search).get("retour"));
    setReturnPath(retour);
    let cancelled = false;
    // Déjà connectée : pas besoin de revoir le formulaire.
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => res.json())
      .then((payload: { user?: { role?: string } | null }) => {
        if (cancelled || !payload?.user) return;
        router.replace(retour ?? "/teacher");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [router]);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });

      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        setError(payload.error ?? "Impossible de se connecter.");
        return;
      }

      router.push(returnPath ?? "/teacher");
    } catch {
      setError("Une erreur réseau est survenue.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthPageShell>
      <div
        className="rounded-[20px]"
        style={{
          background: "rgba(255,255,255,0.9)",
          backdropFilter: "blur(6px)",
          boxShadow: "0 4px 20px rgba(29,47,106,0.12)",
          border: "1px solid rgba(255,255,255,0.6)",
          overflow: "hidden",
        }}
      >
        {/* En-tête violet */}
        <div
          className="text-center"
          style={{
            background: "linear-gradient(135deg, #8662af, #6b4d91)",
            padding: "32px",
          }}
        >
          <p
            className="text-white text-xs font-semibold uppercase tracking-wide"
            style={{ opacity: 0.7, marginBottom: "8px" }}
          >
            Usako School
          </p>
          <h1 className="font-title font-bold text-white" style={{ fontSize: "28px" }}>
            Connexion
          </h1>
          <p className="text-sm text-white" style={{ opacity: 0.7, marginTop: "8px" }}>
            Connecte-toi pour accéder à ton espace.
          </p>
        </div>

        {/* Formulaire */}
        <div style={{ padding: "32px" }}>
          <form
            onSubmit={onSubmit}
            style={{ display: "flex", flexDirection: "column", gap: "20px" }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label htmlFor="email" className="text-sm font-semibold" style={{ color: "#1c2857" }}>
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                placeholder="maitresse@ecole.fr"
                required
                className="w-full rounded-xl text-sm transition-colors"
                style={{
                  border: "1px solid rgba(134,98,175,0.2)",
                  padding: "12px 16px",
                  color: "#1c2857",
                  outline: "none",
                }}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label
                htmlFor="password"
                className="text-sm font-semibold"
                style={{ color: "#1c2857" }}
              >
                Mot de passe
              </label>
              <PasswordInput
                id="password"
                autoComplete="current-password"
                value={form.password}
                onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                placeholder="8 caractères minimum"
                required
                minLength={8}
                className="w-full rounded-xl text-sm transition-colors"
                style={{
                  border: "1px solid rgba(134,98,175,0.2)",
                  padding: "12px 16px",
                  color: "#1c2857",
                  outline: "none",
                }}
              />
              <p className="text-sm" style={{ textAlign: "right", margin: 0 }}>
                <Link
                  href="/mot-de-passe-oublie"
                  className="font-semibold"
                  style={{ color: "#8662af" }}
                >
                  Mot de passe oublié ?
                </Link>
              </p>
            </div>

            {error && (
              <p
                className="text-sm font-semibold rounded-xl"
                style={{
                  color: "#c0392b",
                  background: "rgba(242,139,130,0.1)",
                  padding: "12px 16px",
                }}
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full font-bold rounded-xl text-white cursor-pointer transition-colors disabled:opacity-60"
              style={{
                background: "linear-gradient(135deg, #8662af, #6b4d91)",
                padding: "14px",
                border: "none",
                boxShadow: "0 8px 20px rgba(134,98,175,0.35)",
                fontSize: "15px",
              }}
            >
              {isLoading ? "Connexion..." : "Se connecter ✨"}
            </button>
          </form>

          <p className="text-sm text-center" style={{ color: "#64748b", marginTop: "24px" }}>
            Pas encore de compte ?{" "}
            <Link
              href={
                returnPath
                  ? `/teacher/register?retour=${encodeURIComponent(returnPath)}`
                  : "/teacher/register"
              }
              className="font-semibold"
              style={{ color: "#8662af" }}
            >
              Créer un compte
            </Link>
          </p>
        </div>
      </div>

      <p className="text-sm text-center" style={{ marginTop: "20px", color: "#94a3b8" }}>
        <Link href="/" style={{ color: "inherit" }}>
          ← Retour à l&apos;accueil
        </Link>
      </p>
    </AuthPageShell>
  );
}
