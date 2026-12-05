"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { CatalogueShell } from "@/components/packs/public-catalogue-ui";

export default function RetrouverAchatPage() {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    const form = new FormData(event.currentTarget);
    setSending(true);
    try {
      const res = await fetch("/api/pdf-prets/achats/renvoyer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email") ?? "" }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? "Envoi impossible.");
        return;
      }
      setMessage(data.message);
    } catch {
      setError("Envoi impossible.");
    } finally {
      setSending(false);
    }
  }

  return (
    <CatalogueShell>
      <p style={{ margin: 0 }}>
        <Link href="/packs" style={{ color: "#6b4d91", fontSize: "14px" }}>
          ‹ PDF prêts à imprimer
        </Link>
      </p>
      <h1
        className="font-title text-4xl font-bold"
        style={{ color: "#1c2857", margin: "12px 0 8px" }}
      >
        Retrouver un achat
      </h1>
      <p style={{ color: "#64748b", maxWidth: "640px" }}>
        Indique l&apos;e-mail utilisé lors du paiement. S&apos;il existe des achats pour cette
        adresse, tu recevras de nouveaux liens de téléchargement, valables 48 heures.
      </p>
      <form
        onSubmit={onSubmit}
        style={{ display: "flex", flexDirection: "column", gap: "12px", maxWidth: "420px" }}
      >
        <label
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "6px",
            fontWeight: 600,
            color: "#1c2857",
          }}
        >
          E-mail
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            style={{
              padding: "10px 12px",
              borderRadius: "10px",
              border: "1px solid rgba(134,98,175,0.25)",
            }}
          />
        </label>
        <button
          type="submit"
          disabled={sending}
          style={{
            padding: "10px 18px",
            borderRadius: "999px",
            border: "none",
            background: "#8662af",
            color: "#fff",
            fontWeight: 700,
            cursor: "pointer",
            alignSelf: "flex-start",
          }}
        >
          {sending ? "Envoi…" : "Recevoir mes liens"}
        </button>
      </form>
      {error ? (
        <p role="alert" style={{ color: "#c0392b", marginTop: "16px" }}>
          {error}
        </p>
      ) : null}
      {message ? (
        <p role="status" style={{ color: "#15803d", marginTop: "16px" }}>
          {message}
        </p>
      ) : null}
    </CatalogueShell>
  );
}
