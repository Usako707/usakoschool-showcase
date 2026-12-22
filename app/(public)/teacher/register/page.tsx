"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";

import { AuthPageShell } from "@/components/layout/auth-page-shell";
import { PasswordInput } from "@/components/ui/password-input";
import { safeReturnPath } from "@/lib/auth/email-verified";

type AccountRole = "teacher" | "parent";

type RegisterFormState = {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  role: AccountRole | "";
};

const initialState: RegisterFormState = {
  firstName: "",
  lastName: "",
  email: "",
  password: "",
  role: "",
};

const inputStyle = {
  width: "100%",
  border: "1px solid rgba(134,98,175,0.2)",
  borderRadius: "12px",
  padding: "12px 16px",
  fontSize: "14px",
  color: "#1c2857",
  outline: "none",
} as const;

export default function TeacherRegisterPage() {
  const [form, setForm] = useState<RegisterFormState>(initialState);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  // Après une inscription réussie : on affiche un court message, sans quitter la page tout de suite.
  const [success, setSuccess] = useState<{
    email: string;
    emailSent: boolean;
    role: AccountRole;
  } | null>(null);
  // ?email=... (après un achat sans compte) et ?retour=/mes-achats.
  const [returnPath, setReturnPath] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setReturnPath(safeReturnPath(params.get("retour")));
    const email = params.get("email")?.trim().slice(0, 191);
    if (email) setForm((prev) => (prev.email ? prev : { ...prev, email }));
  }, []);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setIsLoading(true);

    const role = form.role;
    if (role !== "teacher" && role !== "parent") {
      setError("Choisis si tu es parent ou enseignant.");
      setIsLoading(false);
      return;
    }

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, role }),
      });

      const payload = (await response.json()) as {
        error?: string;
        emailSent?: boolean;
        user?: { email?: string };
      };

      if (!response.ok) {
        setError(payload.error ?? "Impossible de créer le compte.");
        return;
      }

      setSuccess({
        email: payload.user?.email ?? form.email,
        emailSent: payload.emailSent === true,
        role,
      });
    } catch {
      setError("Une erreur réseau est survenue.");
    } finally {
      setIsLoading(false);
    }
  };

  const continueHref = returnPath ?? "/teacher";
  const codeHref = (() => {
    const path = returnPath && returnPath.startsWith("/mes-achats") ? returnPath : "/mes-achats";
    if (!success?.emailSent) return path;
    return path.includes("?") ? `${path}&codeEnvoye=1` : `${path}?codeEnvoye=1`;
  })();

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
            Créer un compte
          </h1>
          <p className="text-sm text-white" style={{ opacity: 0.7, marginTop: "8px" }}>
            Choisis le compte qui te correspond, puis confirme ton adresse.
          </p>
        </div>

        {/* Formulaire ou message de succès */}
        <div style={{ padding: "32px" }}>
          {success ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <p
                className="text-sm font-semibold"
                style={{ color: "#1c2857", margin: 0, lineHeight: 1.5 }}
              >
                {success.emailSent
                  ? `Ton compte est créé. Un code de confirmation a été envoyé à ${success.email}.`
                  : "Ton compte est créé. Tu pourras demander un code depuis Mes achats pour confirmer ton adresse."}
              </p>
              <Link
                href={codeHref}
                className="w-full font-bold rounded-xl text-white text-center"
                style={{
                  background: "linear-gradient(135deg, #8662af, #6b4d91)",
                  padding: "14px",
                  boxShadow: "0 8px 20px rgba(134,98,175,0.35)",
                  fontSize: "15px",
                  textDecoration: "none",
                  display: "block",
                }}
              >
                Saisir mon code
              </Link>
              {continueHref === "/mes-achats" || continueHref.startsWith("/mes-achats?") ? null : (
                <p className="text-sm text-center" style={{ color: "#64748b", margin: 0 }}>
                  <Link href={continueHref} className="font-semibold" style={{ color: "#8662af" }}>
                    Continuer
                  </Link>
                </p>
              )}
            </div>
          ) : (
            <form
              onSubmit={onSubmit}
              style={{ display: "flex", flexDirection: "column", gap: "20px" }}
            >
              {/* Prénom + Nom */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <label
                    htmlFor="firstName"
                    className="text-sm font-semibold"
                    style={{ color: "#1c2857" }}
                  >
                    Prénom
                  </label>
                  <input
                    id="firstName"
                    type="text"
                    autoComplete="given-name"
                    value={form.firstName}
                    onChange={(e) => setForm((prev) => ({ ...prev, firstName: e.target.value }))}
                    placeholder="Alice"
                    style={inputStyle}
                  />
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <label
                    htmlFor="lastName"
                    className="text-sm font-semibold"
                    style={{ color: "#1c2857" }}
                  >
                    Nom
                  </label>
                  <input
                    id="lastName"
                    type="text"
                    autoComplete="family-name"
                    value={form.lastName}
                    onChange={(e) => setForm((prev) => ({ ...prev, lastName: e.target.value }))}
                    placeholder="Dupont"
                    style={inputStyle}
                  />
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <label
                  htmlFor="email"
                  className="text-sm font-semibold"
                  style={{ color: "#1c2857" }}
                >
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
                  style={inputStyle}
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
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                  placeholder="8 caractères minimum"
                  required
                  minLength={8}
                  style={inputStyle}
                />
              </div>

              <fieldset
                style={{
                  border: "none",
                  margin: 0,
                  padding: 0,
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                }}
              >
                <legend className="text-sm font-semibold" style={{ color: "#1c2857", padding: 0 }}>
                  Ton profil
                </legend>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                  {(
                    [
                      { value: "parent" as const, label: "Je suis parent" },
                      { value: "teacher" as const, label: "Je suis enseignant" },
                    ] as const
                  ).map((option) => {
                    const selected = form.role === option.value;
                    return (
                      <label
                        key={option.value}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          textAlign: "center",
                          border: selected ? "2px solid #8662af" : "1px solid rgba(134,98,175,0.2)",
                          background: selected ? "rgba(134,98,175,0.08)" : "rgba(255,255,255,0.8)",
                          borderRadius: "12px",
                          padding: "12px 10px",
                          fontSize: "14px",
                          fontWeight: 700,
                          color: "#1c2857",
                          cursor: "pointer",
                        }}
                      >
                        <input
                          type="radio"
                          name="role"
                          value={option.value}
                          checked={selected}
                          onChange={() => setForm((prev) => ({ ...prev, role: option.value }))}
                          style={{ position: "absolute", opacity: 0, pointerEvents: "none" }}
                        />
                        {option.label}
                      </label>
                    );
                  })}
                </div>
                <p className="text-sm" style={{ color: "#64748b", margin: 0, lineHeight: 1.45 }}>
                  Les outils de l&apos;atelier sont pour tout le monde. Le partage, la publication
                  et le forum sont réservés aux enseignants vérifiés.
                </p>
              </fieldset>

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
                {isLoading ? "Création..." : "Créer mon compte ✨"}
              </button>
            </form>
          )}

          {!success ? (
            <p className="text-sm text-center" style={{ color: "#64748b", marginTop: "24px" }}>
              Déjà un compte ?{" "}
              <Link
                href={
                  returnPath
                    ? `/teacher/login?retour=${encodeURIComponent(returnPath)}`
                    : "/teacher/login"
                }
                className="font-semibold"
                style={{ color: "#8662af" }}
              >
                Se connecter
              </Link>
            </p>
          ) : null}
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
