"use client";

import { useState, type CSSProperties, type FormEvent } from "react";

// Mes achats : confirmer l'adresse de connexion avec un code reçu par e-mail,
// pour retrouver les achats faits sans compte avec cette adresse.

const cardStyle: CSSProperties = {
  margin: "0 0 20px",
  padding: "18px 20px",
  borderRadius: "18px",
  background: "linear-gradient(135deg, rgba(134,98,175,0.12), rgba(247,201,72,0.14))",
  border: "1px solid rgba(134,98,175,0.25)",
  color: "#1c2857",
};

const buttonStyle: CSSProperties = {
  background: "linear-gradient(135deg, #8662af, #6b4d91)",
  color: "#ffffff",
  border: "none",
  borderRadius: "12px",
  padding: "11px 18px",
  fontWeight: 700,
  fontSize: "14px",
  cursor: "pointer",
  boxShadow: "0 6px 16px rgba(134,98,175,0.3)",
  fontFamily: "inherit",
};

const inputStyle: CSSProperties = {
  border: "1px solid rgba(134,98,175,0.3)",
  borderRadius: "12px",
  padding: "10px 14px",
  fontSize: "16px",
  letterSpacing: "4px",
  width: "140px",
  color: "#1c2857",
  fontFamily: "inherit",
};

export function EmailConfirmCard({
  email,
  onConfirmed,
  initialSent = false,
}: {
  email: string;
  onConfirmed: () => void;
  // true si un code vient déjà d'être envoyé (inscription), pour éviter
  // un second envoi immédiat bloqué par la limite d'une minute.
  initialSent?: boolean;
}) {
  const [step, setStep] = useState<"idle" | "sent">(initialSent ? "sent" : "idle");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(
    initialSent
      ? `Un code a déjà été envoyé à ${email}. Il expire dans 15 minutes. Pense à regarder dans les indésirables.`
      : null,
  );
  const [error, setError] = useState<string | null>(null);

  async function sendCode() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/email/code", { method: "POST" });
      const data = (await res.json().catch(() => null)) as {
        message?: string;
        error?: string;
      } | null;
      if (res.status === 409) {
        onConfirmed();
        return;
      }
      if (!res.ok) {
        setError(data?.error ?? "Le code n'a pas pu partir. Réessaie dans un instant.");
        return;
      }
      setMessage(data?.message ?? "Code envoyé.");
      setStep("sent");
    } catch {
      setError("Erreur réseau. Réessaie dans un instant.");
    } finally {
      setBusy(false);
    }
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/email/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? "Code incorrect.");
        return;
      }
      onConfirmed();
    } catch {
      setError("Erreur réseau. Réessaie dans un instant.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Confirmer mon adresse" style={cardStyle}>
      <p style={{ margin: 0, fontWeight: 800, fontSize: "16px" }}>
        Confirme ton adresse pour retrouver tes achats faits sans compte ✨
      </p>
      <p style={{ margin: "6px 0 14px", color: "#64748b", fontSize: "14px", lineHeight: 1.5 }}>
        Si tu as déjà acheté des PDF sans être connectée, avec <strong>{email}</strong>, ils
        apparaîtront ici dès que ton adresse sera confirmée. On t&apos;envoie un petit code à 6
        chiffres.
      </p>
      {step === "idle" ? (
        <button type="button" onClick={sendCode} disabled={busy} style={buttonStyle}>
          {busy ? "Envoi..." : "Recevoir mon code"}
        </button>
      ) : (
        <form
          onSubmit={confirm}
          style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}
        >
          <label htmlFor="usako-code-email" style={{ position: "absolute", left: "-9999px" }}>
            Code reçu par e-mail
          </label>
          <input
            id="usako-code-email"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="123456"
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
            style={inputStyle}
          />
          <button type="submit" disabled={busy || code.length !== 6} style={buttonStyle}>
            {busy ? "Vérification..." : "Confirmer"}
          </button>
          <button
            type="button"
            onClick={sendCode}
            disabled={busy}
            style={{
              background: "none",
              border: "none",
              color: "#6b4d91",
              fontWeight: 700,
              cursor: "pointer",
              fontFamily: "inherit",
              fontSize: "14px",
            }}
          >
            Renvoyer un code
          </button>
        </form>
      )}
      {message && step === "sent" ? (
        <p role="status" style={{ margin: "10px 0 0", color: "#64748b", fontSize: "13px" }}>
          {message}
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          style={{ margin: "10px 0 0", color: "#b4363b", fontWeight: 700, fontSize: "14px" }}
        >
          {error}
        </p>
      ) : null}
    </section>
  );
}
