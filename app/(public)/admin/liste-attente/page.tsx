"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { UPCOMING_PACK_LEVELS } from "@/lib/packs/ready-pdf-pack-filter";

type Entry = {
  email: string;
  level: string;
  newsletterConsent: boolean;
  consentAt: string;
  createdAt: string;
  notifiedAt: string | null;
};

type Counts = {
  byLevel: Record<string, number>;
  pendingByLevel: Record<string, number>;
  newsletter: number;
  total: number;
};

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; entries: Entry[]; counts: Counts };

function jour(iso: string) {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

const actionStyle: React.CSSProperties = {
  padding: "5px 11px",
  borderRadius: "999px",
  border: "1px solid rgba(134,98,175,0.3)",
  background: "#fff",
  color: "#4b3a68",
  fontSize: "12px",
  fontWeight: 700,
  cursor: "pointer",
};

const cellStyle: React.CSSProperties = {
  padding: "10px 12px",
  borderBottom: "1px solid rgba(134,98,175,0.12)",
  fontSize: "14px",
  color: "#1c2857",
  textAlign: "left",
};

async function chargerListe(query: string): Promise<State> {
  try {
    const response = await fetch(`/api/admin/liste-attente?${query}`);
    if (response.status === 403) {
      return { kind: "error", message: "Accès réservé aux administrateurs." };
    }
    if (!response.ok) {
      return { kind: "error", message: "La liste n'a pas pu être chargée." };
    }
    const data = (await response.json()) as { entries: Entry[]; counts: Counts };
    return { kind: "ready", entries: data.entries, counts: data.counts };
  } catch {
    return { kind: "error", message: "Connexion impossible." };
  }
}

export default function AdminWaitlistPage() {
  const [level, setLevel] = useState<string>("");
  const [newsletterOnly, setNewsletterOnly] = useState(false);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState<{ kind: "ok" | "error"; message: string } | null>(null);
  const [rechargement, setRechargement] = useState(0);

  const query = `${level ? `niveau=${level}&` : ""}${newsletterOnly ? "lettre=1" : ""}`;

  // Les lignes deja affichees restent a l'ecran pendant le chargement du
  // filtre suivant : pas de clignotement a chaque changement.
  useEffect(() => {
    let actif = true;
    void (async () => {
      const resultat = await chargerListe(query);
      if (actif) setState(resultat);
    })();
    return () => {
      actif = false;
    };
  }, [query, rechargement]);

  async function prevenir(level: string, essai: boolean) {
    setBusy(`${level}:${essai ? "essai" : "reel"}`);
    setEnvoi(null);
    try {
      const response = await fetch("/api/admin/liste-attente/prevenir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ level, essai }),
      });
      const data = (await response.json().catch(() => null)) as {
        message?: string;
        error?: string;
      } | null;
      if (!response.ok) {
        setEnvoi({ kind: "error", message: data?.error ?? "L'envoi a échoué." });
        return;
      }
      setEnvoi({ kind: "ok", message: data?.message ?? "Envoi effectué." });
      if (!essai) setRechargement((n) => n + 1);
    } catch {
      setEnvoi({ kind: "error", message: "Connexion impossible." });
    } finally {
      setBusy(null);
      setConfirming(null);
    }
  }

  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
          marginBottom: "20px",
          fontSize: "13px",
          color: "#94a3b8",
        }}
      >
        <Link href="/admin" style={{ color: "#8662af", textDecoration: "none", fontWeight: 600 }}>
          Administration
        </Link>
        <span>›</span>
        <span style={{ color: "#1c2857", fontWeight: 600 }}>Liste d&apos;attente</span>
      </div>

      <h1 style={{ fontSize: "22px", fontWeight: 700, color: "#1c2857", margin: "0 0 8px" }}>
        Qui attend quel niveau
      </h1>
      <p style={{ color: "#64748b", fontSize: "14px", margin: "0 0 24px" }}>
        Les visiteurs qui ont demandé à être prévenus de l&apos;ouverture d&apos;un niveau. Seuls
        ceux qui ont coché la case peuvent recevoir la lettre d&apos;information.
      </p>

      {state.kind === "ready" ? (
        <div
          style={{
            display: "grid",
            gap: "12px",
            gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
            marginBottom: "24px",
          }}
        >
          {UPCOMING_PACK_LEVELS.map((value) => {
            const total = state.counts.byLevel[value] ?? 0;
            const attente = state.counts.pendingByLevel[value] ?? 0;
            return (
              <div
                key={value}
                style={{
                  background: "#fff",
                  borderRadius: "14px",
                  padding: "14px 16px",
                  border: "1px solid rgba(134,98,175,0.12)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                }}
              >
                <div style={{ fontSize: "13px", color: "#64748b", fontWeight: 600 }}>{value}</div>
                <div style={{ fontSize: "24px", fontWeight: 700, color: "#1c2857" }}>{total}</div>
                <div style={{ fontSize: "12px", color: attente > 0 ? "#6b4d91" : "#94a3b8" }}>
                  {attente > 0 ? `${attente} à prévenir` : "tous prévenus"}
                </div>

                {confirming === value ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <span style={{ fontSize: "12px", color: "#b91c1c", fontWeight: 600 }}>
                      Envoyer à {attente} personne{attente > 1 ? "s" : ""} ? C&apos;est définitif.
                    </span>
                    <div style={{ display: "flex", gap: "6px" }}>
                      <button
                        type="button"
                        onClick={() => void prevenir(value, false)}
                        disabled={busy !== null}
                        style={{ ...actionStyle, background: "#b91c1c", color: "#fff" }}
                      >
                        {busy === `${value}:reel` ? "Envoi..." : "Oui, envoyer"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirming(null)}
                        disabled={busy !== null}
                        style={actionStyle}
                      >
                        Annuler
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      onClick={() => void prevenir(value, true)}
                      disabled={busy !== null}
                      style={actionStyle}
                      title="M'envoie un exemplaire à moi seule, sans prévenir personne"
                    >
                      {busy === `${value}:essai` ? "Envoi..." : "Essai"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEnvoi(null);
                        setConfirming(value);
                      }}
                      disabled={busy !== null || attente === 0}
                      style={{
                        ...actionStyle,
                        background: attente > 0 ? "#8662af" : "rgba(148,163,184,0.2)",
                        color: attente > 0 ? "#fff" : "#94a3b8",
                        cursor: attente > 0 ? "pointer" : "not-allowed",
                      }}
                    >
                      Prévenir
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          <div
            style={{
              background: "rgba(134,98,175,0.10)",
              borderRadius: "14px",
              padding: "14px 16px",
              border: "1px solid rgba(134,98,175,0.22)",
            }}
          >
            <div style={{ fontSize: "13px", color: "#6b4d91", fontWeight: 600 }}>
              Accords lettre
            </div>
            <div style={{ fontSize: "24px", fontWeight: 700, color: "#6b4d91" }}>
              {state.counts.newsletter}
            </div>
          </div>
        </div>
      ) : null}

      {envoi ? (
        <p
          role="status"
          style={{
            margin: "0 0 18px",
            padding: "10px 14px",
            borderRadius: "12px",
            fontSize: "14px",
            fontWeight: 600,
            color: envoi.kind === "ok" ? "#2f855a" : "#b91c1c",
            background: envoi.kind === "ok" ? "rgba(47,133,90,0.08)" : "rgba(185,28,28,0.08)",
          }}
        >
          {envoi.message}
        </p>
      ) : null}

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "10px",
          alignItems: "center",
          marginBottom: "18px",
        }}
      >
        <label style={{ fontSize: "14px", color: "#64748b", fontWeight: 600 }}>
          Niveau{" "}
          <select
            value={level}
            onChange={(event) => setLevel(event.target.value)}
            style={{
              padding: "6px 10px",
              borderRadius: "10px",
              border: "1px solid rgba(134,98,175,0.3)",
              fontSize: "14px",
            }}
          >
            <option value="">Tous</option>
            {UPCOMING_PACK_LEVELS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label
          style={{
            fontSize: "14px",
            color: "#64748b",
            display: "flex",
            gap: "6px",
            alignItems: "center",
          }}
        >
          <input
            type="checkbox"
            checked={newsletterOnly}
            onChange={(event) => setNewsletterOnly(event.target.checked)}
          />
          Seulement les accords à la lettre
        </label>
        <a
          href={`/api/admin/liste-attente/export?${query}`}
          style={{
            marginLeft: "auto",
            padding: "8px 16px",
            borderRadius: "999px",
            background: "#8662af",
            color: "#fff",
            fontSize: "14px",
            fontWeight: 700,
            textDecoration: "none",
          }}
        >
          Exporter en CSV
        </a>
      </div>

      {state.kind === "loading" ? (
        <p style={{ color: "#94a3b8", fontSize: "15px" }}>Chargement...</p>
      ) : null}

      {state.kind === "error" ? (
        <p style={{ color: "#c0392b", fontSize: "15px" }}>{state.message}</p>
      ) : null}

      {state.kind === "ready" && state.entries.length === 0 ? (
        <p style={{ color: "#94a3b8", fontSize: "15px" }}>
          Personne pour l&apos;instant avec ce filtre.
        </p>
      ) : null}

      {state.kind === "ready" && state.entries.length > 0 ? (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", background: "#fff" }}>
            <caption className="sr-only">Inscriptions à la liste d&apos;attente</caption>
            <thead>
              <tr>
                <th scope="col" style={{ ...cellStyle, fontWeight: 700, color: "#64748b" }}>
                  E-mail
                </th>
                <th scope="col" style={{ ...cellStyle, fontWeight: 700, color: "#64748b" }}>
                  Niveau
                </th>
                <th scope="col" style={{ ...cellStyle, fontWeight: 700, color: "#64748b" }}>
                  Lettre
                </th>
                <th scope="col" style={{ ...cellStyle, fontWeight: 700, color: "#64748b" }}>
                  Inscrite le
                </th>
              </tr>
            </thead>
            <tbody>
              {state.entries.map((entry) => (
                <tr key={`${entry.email}-${entry.level}`}>
                  <td style={cellStyle}>{entry.email}</td>
                  <td style={cellStyle}>{entry.level}</td>
                  <td style={cellStyle}>{entry.newsletterConsent ? "oui" : "non"}</td>
                  <td style={cellStyle}>{jour(entry.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ color: "#94a3b8", fontSize: "13px", marginTop: "10px" }}>
            {state.entries.length} ligne{state.entries.length > 1 ? "s" : ""} affichée
            {state.entries.length > 1 ? "s" : ""}, les 200 plus récentes.
          </p>
        </div>
      ) : null}
    </div>
  );
}
