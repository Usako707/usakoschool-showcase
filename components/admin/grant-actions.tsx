"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const field: React.CSSProperties = {
  padding: "8px 10px",
  borderRadius: "10px",
  border: "1px solid #cbd5e1",
  fontSize: "14px",
  width: "100%",
  boxSizing: "border-box",
};

const button: React.CSSProperties = {
  border: "none",
  borderRadius: "12px",
  padding: "10px 16px",
  fontWeight: 700,
  fontSize: "14px",
  cursor: "pointer",
  color: "#fff",
  background: "#6b4d91",
};

async function postJson(url: string, body: unknown): Promise<{ ok: boolean; error?: string }> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  return { ok: response.ok, error: data.error };
}

type PackOption = { id: string; label: string };

// Offrir un Premium ou un pack. Confirmation en deux temps : résumé, puis
// adresse e-mail du compte à recopier. Le serveur revérifie tout.
export function GrantForm({
  userId,
  email,
  packs,
}: {
  userId: string;
  email: string;
  packs: PackOption[];
}) {
  const router = useRouter();
  const [kind, setKind] = useState<"premium" | "pack">("premium");
  const [packId, setPackId] = useState("");
  const [days, setDays] = useState("365");
  const [reason, setReason] = useState("");
  const [confirmEmail, setConfirmEmail] = useState("");
  const [step, setStep] = useState<"edit" | "confirm">("edit");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const packLabel = packs.find((pack) => pack.id === packId)?.label ?? "";
  const summary =
    kind === "premium"
      ? `Offrir Premium pendant ${days || "?"} jours à ${email}`
      : `Offrir le pack ${packLabel || "?"} à ${email}${days ? ` pendant ${days} jours` : ", sans limite de durée"}`;

  async function submit() {
    setBusy(true);
    setMessage(null);
    const result = await postJson(`/api/admin/clients/${userId}/offres`, {
      kind,
      packId: kind === "pack" ? packId : undefined,
      days: days ? Number(days) : undefined,
      reason,
      confirmEmail,
    });
    setBusy(false);
    if (result.ok) {
      setMessage({ ok: true, text: "C'est offert, et noté dans le journal." });
      setStep("edit");
      setReason("");
      setConfirmEmail("");
      router.refresh();
    } else {
      setMessage({ ok: false, text: result.error ?? "Impossible d'enregistrer." });
    }
  }

  return (
    <div style={{ display: "grid", gap: "10px", maxWidth: 520 }}>
      {step === "edit" ? (
        <>
          <label style={{ fontSize: "13px", fontWeight: 700 }}>
            Que veux-tu offrir ?
            <select
              value={kind}
              onChange={(event) => {
                const next = event.target.value === "pack" ? "pack" : "premium";
                setKind(next);
                setDays(next === "premium" ? "365" : "");
              }}
              style={field}
            >
              <option value="premium">Premium gratuit</option>
              <option value="pack">Un pack PDF</option>
            </select>
          </label>
          {kind === "pack" ? (
            <label style={{ fontSize: "13px", fontWeight: 700 }}>
              Pack
              <select
                value={packId}
                onChange={(event) => setPackId(event.target.value)}
                style={field}
              >
                <option value="">Choisir un pack</option>
                {packs.map((pack) => (
                  <option key={pack.id} value={pack.id}>
                    {pack.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label style={{ fontSize: "13px", fontWeight: 700 }}>
            Durée en jours {kind === "pack" ? "(vide : pour toujours)" : ""}
            <input
              type="number"
              min={1}
              max={1095}
              value={days}
              onChange={(event) => setDays(event.target.value)}
              style={field}
            />
          </label>
          <label style={{ fontSize: "13px", fontWeight: 700 }}>
            Raison (gardée dans le journal)
            <input
              value={reason}
              maxLength={240}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Ex. : maîtresse partenaire, geste commercial..."
              style={field}
            />
          </label>
          <div>
            <button
              type="button"
              style={button}
              disabled={
                reason.trim().length < 3 ||
                (kind === "pack" && !packId) ||
                (kind === "premium" && !days)
              }
              onClick={() => setStep("confirm")}
            >
              Continuer
            </button>
          </div>
        </>
      ) : (
        <>
          <p style={{ fontSize: "14px", margin: 0 }}>
            <strong>{summary}.</strong> Raison : {reason}
          </p>
          <label style={{ fontSize: "13px", fontWeight: 700 }}>
            Pour confirmer, recopie l&apos;adresse e-mail du compte
            <input
              value={confirmEmail}
              autoComplete="off"
              onChange={(event) => setConfirmEmail(event.target.value)}
              style={field}
            />
          </label>
          <div style={{ display: "flex", gap: "8px" }}>
            <button type="button" style={button} disabled={busy || !confirmEmail} onClick={submit}>
              {busy ? "Enregistrement..." : "Confirmer"}
            </button>
            <button
              type="button"
              style={{ ...button, background: "#e2e8f0", color: "#1c2857" }}
              onClick={() => setStep("edit")}
            >
              Modifier
            </button>
          </div>
        </>
      )}
      {message ? (
        <p style={{ fontSize: "13px", margin: 0, color: message.ok ? "#15803d" : "#c0392b" }}>
          {message.text}
        </p>
      ) : null}
    </div>
  );
}

// Retirer un accès offert, avec raison et adresse e-mail du compte recopiée.
export function RevokeGrantButton({ grantId, label }: { grantId: string; label: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [confirmEmail, setConfirmEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={{
          ...button,
          background: "#fee2e2",
          color: "#b91c1c",
          padding: "6px 10px",
          fontSize: "12px",
        }}
      >
        Retirer
      </button>
    );
  }
  return (
    <div style={{ display: "grid", gap: "6px", minWidth: 220 }}>
      <span style={{ fontSize: "12px" }}>Retirer : {label}</span>
      <input
        value={reason}
        maxLength={240}
        placeholder="Raison du retrait"
        onChange={(event) => setReason(event.target.value)}
        style={field}
      />
      <input
        value={confirmEmail}
        autoComplete="off"
        placeholder="Adresse e-mail du compte"
        onChange={(event) => setConfirmEmail(event.target.value)}
        style={field}
      />
      <div style={{ display: "flex", gap: "6px" }}>
        <button
          type="button"
          disabled={busy || reason.trim().length < 3 || !confirmEmail}
          style={{ ...button, background: "#b91c1c", padding: "6px 10px", fontSize: "12px" }}
          onClick={async () => {
            setBusy(true);
            setError("");
            const result = await postJson(`/api/admin/offres/${grantId}/retirer`, {
              reason,
              confirmEmail,
            });
            setBusy(false);
            if (result.ok) {
              setOpen(false);
              router.refresh();
            } else setError(result.error ?? "Impossible de retirer.");
          }}
        >
          Confirmer le retrait
        </button>
        <button
          type="button"
          style={{
            ...button,
            background: "#e2e8f0",
            color: "#1c2857",
            padding: "6px 10px",
            fontSize: "12px",
          }}
          onClick={() => setOpen(false)}
        >
          Annuler
        </button>
      </div>
      {error ? <span style={{ fontSize: "12px", color: "#c0392b" }}>{error}</span> : null}
    </div>
  );
}

type StripeSummary = {
  id: string;
  object: string;
  status: string | null;
  livemode: boolean | null;
  amountCents: number | null;
  createdAt: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean | null;
  email: string | null;
};

// Lecture en direct chez Stripe : utile si la cliente dit avoir payé.
export function StripeLiveCheck({ id }: { id: string }) {
  const [state, setState] = useState<{ loading: boolean; data?: StripeSummary; error?: string }>({
    loading: false,
  });
  return (
    <span style={{ display: "inline-block" }}>
      <button
        type="button"
        disabled={state.loading}
        onClick={async () => {
          setState({ loading: true });
          const response = await fetch(`/api/admin/stripe/verifier?id=${encodeURIComponent(id)}`);
          const data = (await response.json().catch(() => ({}))) as {
            object?: StripeSummary;
            error?: string;
          };
          setState(
            response.ok && data.object
              ? { loading: false, data: data.object }
              : { loading: false, error: data.error ?? "Vérification impossible." },
          );
        }}
        style={{
          ...button,
          background: "#ede9fe",
          color: "#4b3a68",
          padding: "4px 8px",
          fontSize: "12px",
        }}
      >
        {state.loading ? "Vérification..." : "Vérifier chez Stripe"}
      </button>
      {state.data ? (
        <span style={{ display: "block", fontSize: "12px", color: "#1c2857", marginTop: 4 }}>
          Statut Stripe : <strong>{state.data.status ?? "inconnu"}</strong>
          {state.data.amountCents !== null
            ? `, ${(state.data.amountCents / 100).toFixed(2).replace(".", ",")} €`
            : ""}
          {state.data.createdAt
            ? `, créé le ${new Date(state.data.createdAt).toLocaleString("fr-FR")}`
            : ""}
          {state.data.currentPeriodEnd
            ? `, période jusqu'au ${new Date(state.data.currentPeriodEnd).toLocaleDateString("fr-FR")}`
            : ""}
          {state.data.cancelAtPeriodEnd ? ", résiliation programmée" : ""}
          {state.data.email ? `, e-mail chez Stripe : ${state.data.email}` : ""}
          {state.data.livemode === false ? " (mode test)" : ""}
        </span>
      ) : null}
      {state.error ? (
        <span style={{ display: "block", fontSize: "12px", color: "#c0392b", marginTop: 4 }}>
          {state.error}
        </span>
      ) : null}
    </span>
  );
}
