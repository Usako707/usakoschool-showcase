"use client";

import { useId, useState } from "react";

import { UPCOMING_PACK_LEVELS } from "@/lib/packs/ready-pdf-pack-filter";

type Status =
  | { kind: "idle" }
  | { kind: "ok"; message: string }
  | { kind: "error"; message: string };

const chipBase = {
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  padding: "5px 6px 5px 14px",
  borderRadius: "999px",
  fontWeight: 700,
  fontSize: "14px",
  background: "rgba(148,163,184,0.10)",
  color: "#94a3b8",
  border: "1px dashed rgba(148,163,184,0.55)",
  cursor: "pointer",
} as const;

const badgeStyle = {
  borderRadius: "999px",
  padding: "2px 7px",
  fontSize: "10px",
  fontWeight: 700,
  color: "#6b4d91",
  background: "rgba(134,98,175,0.12)",
  whiteSpace: "nowrap",
} as const;

const chipSelected = {
  ...chipBase,
  background: "rgba(134,98,175,0.12)",
  color: "#6b4d91",
  border: "1px solid rgba(134,98,175,0.45)",
} as const;

// Les niveaux pas encore ouverts. On clique sur l'un d'eux pour demander a
// etre prevenu quand il arrive.
export function LevelWaitlistForm() {
  const emailId = useId();
  const newsletterId = useId();
  const [level, setLevel] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [newsletter, setNewsletter] = useState(false);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  function pick(value: string) {
    setStatus({ kind: "idle" });
    setLevel((current) => (current === value ? null : value));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!level || sending) return;
    setSending(true);
    setStatus({ kind: "idle" });
    try {
      const response = await fetch("/api/niveaux/previens-moi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, level, newsletter }),
      });
      const data = (await response.json().catch(() => null)) as {
        message?: string;
        error?: string;
      } | null;
      if (!response.ok) {
        setStatus({
          kind: "error",
          message: data?.error ?? "La demande n'a pas pu être envoyée.",
        });
        return;
      }
      setStatus({ kind: "ok", message: data?.message ?? "C'est noté." });
      setEmail("");
      setNewsletter(false);
      setLevel(null);
    } catch {
      setStatus({ kind: "error", message: "Connexion impossible. Réessaie dans un moment." });
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <ul
        aria-label="Niveaux à venir"
        style={{
          listStyle: "none",
          margin: 0,
          padding: 0,
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: "8px",
        }}
      >
        {UPCOMING_PACK_LEVELS.map((value) => (
          <li key={value}>
            <button
              type="button"
              onClick={() => pick(value)}
              aria-pressed={level === value}
              style={level === value ? chipSelected : chipBase}
            >
              <span>{value}</span>
              <span className="sr-only">, bientôt disponible, me prévenir</span>
              <span aria-hidden="true" style={badgeStyle}>
                Bientôt disponible
              </span>
            </button>
          </li>
        ))}
      </ul>

      {level ? (
        <form
          onSubmit={submit}
          style={{
            marginTop: "6px",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            alignItems: "center",
            maxWidth: "420px",
            width: "100%",
          }}
        >
          <label
            htmlFor={emailId}
            className="text-sm"
            style={{ color: "#1c2857", fontWeight: 600 }}
          >
            Ton e-mail pour être prévenue de l&apos;ouverture du {level}
          </label>
          <input
            id={emailId}
            type="email"
            required
            autoComplete="email"
            maxLength={191}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="prenom@exemple.fr"
            style={{
              width: "100%",
              padding: "10px 14px",
              borderRadius: "10px",
              border: "1px solid rgba(134,98,175,0.35)",
              fontSize: "15px",
            }}
          />
          <label
            htmlFor={newsletterId}
            className="text-sm"
            style={{ color: "#64748b", display: "flex", gap: "8px", alignItems: "flex-start" }}
          >
            <input
              id={newsletterId}
              type="checkbox"
              checked={newsletter}
              onChange={(event) => setNewsletter(event.target.checked)}
              style={{ marginTop: "3px" }}
            />
            <span>
              Je veux aussi recevoir les nouveautés du site par e-mail (facultatif, désinscription à
              tout moment).
            </span>
          </label>
          <button
            type="submit"
            disabled={sending}
            className="font-title"
            style={{
              padding: "10px 22px",
              borderRadius: "999px",
              border: "none",
              background: sending ? "rgba(134,98,175,0.45)" : "#8662af",
              color: "white",
              fontWeight: 700,
              fontSize: "15px",
              cursor: sending ? "progress" : "pointer",
            }}
          >
            {sending ? "Envoi..." : "Préviens-moi"}
          </button>
          <p className="text-xs" style={{ color: "#94a3b8", margin: 0, textAlign: "center" }}>
            Ton adresse sert uniquement à t&apos;annoncer ce niveau. Elle n&apos;est jamais
            transmise à un tiers.
          </p>
        </form>
      ) : null}

      {status.kind !== "idle" ? (
        <p
          role="status"
          className="text-sm"
          style={{
            margin: 0,
            fontWeight: 600,
            color: status.kind === "ok" ? "#2f855a" : "#b91c1c",
          }}
        >
          {status.message}
        </p>
      ) : null}
    </>
  );
}
