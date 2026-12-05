"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";

type SchoolMemberDto = {
  id: string;
  role: string;
  status: string;
  email: string | null;
  name: string | null;
  inviteUrl: string | null;
  joinedAt: string | null;
  createdAt: string;
};

type OwnedSchoolDto = {
  id: string;
  schoolName: string;
  seatCount: number;
  occupiedSeats: number;
  ownerTakesSeat: boolean;
  canTakeOwnerPlace: boolean;
  canReleaseOwnerPlace: boolean;
  status: string;
  active: boolean;
  currentPeriodEnd: string | null;
  canManageBilling: boolean;
  inviteUrl: string | null;
  members: SchoolMemberDto[];
};

type MemberSchoolDto = {
  id: string;
  schoolName: string;
  ownerName: string;
  status: string;
  currentPeriodEnd: string | null;
  joinedAt: string | null;
};

type SchoolPayload = {
  stripeReady: boolean;
  hasCustomPriceId: boolean;
  seatAmountCents: number;
  minSeats: number;
  minSeatsWithOwnerPlace: number;
  minSeatsWithoutOwnerPlace: number;
  maxSeats: number;
  ownedSchool: OwnedSchoolDto | null;
  memberSchool: MemberSchoolDto | null;
  error?: string;
};

function formatDateFr(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "long",
    timeZone: "Europe/Paris",
  }).format(date);
}

function formatEuro(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",") + " €";
}

function statusLabel(status: string): string {
  switch (status) {
    case "active":
      return "Actif";
    case "trialing":
      return "Essai en cours";
    case "past_due":
      return "Paiement à régulariser";
    case "canceled":
      return "Résilié (actif jusqu'à fin de période)";
    default:
      return "Inactif";
  }
}

const cardStyle = {
  background:
    "radial-gradient(circle at 14% 10%,rgba(255,255,255,.55),transparent 32%),linear-gradient(150deg,rgba(249,253,255,.97),rgba(235,245,255,.97))",
  backdropFilter: "blur(8px)",
  padding: "28px",
  display: "flex",
  flexDirection: "column" as const,
  gap: "18px",
  maxWidth: 780,
};

const inputStyle = {
  width: "100%",
  border: "1px solid rgba(134,98,175,0.28)",
  borderRadius: "12px",
  padding: "10px 14px",
  fontSize: "14px",
  color: "#1c2857",
  background: "#fff",
} as const;

const primaryButtonStyle = {
  border: "none",
  borderRadius: "14px",
  padding: "11px 18px",
  background: "#6b4d91",
  color: "#fff",
  cursor: "pointer",
  fontWeight: 700,
  fontSize: "14px",
} as const;

const secondaryButtonStyle = {
  border: "1px solid rgba(107,77,145,0.3)",
  borderRadius: "12px",
  padding: "8px 14px",
  background: "#fff",
  color: "#6b4d91",
  cursor: "pointer",
  fontWeight: 600,
  fontSize: "13px",
} as const;

export function SchoolSubscriptionPanel({ initialNotice }: { initialNotice?: string }) {
  const [data, setData] = useState<SchoolPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(initialNotice ?? "");

  const [schoolName, setSchoolName] = useState("");
  const [seatCount, setSeatCount] = useState(3);
  const [editSeats, setEditSeats] = useState(3);
  const [ownerTakesSeat, setOwnerTakesSeat] = useState(true);
  const [inviteEmail, setInviteEmail] = useState("");
  const [lastCreatedInviteUrl, setLastCreatedInviteUrl] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const response = await fetch("/api/school", { cache: "no-store" });
      const payload = (await response.json()) as SchoolPayload;
      if (!response.ok) {
        setError(payload.error ?? "Impossible de charger l'espace École.");
        return;
      }
      setData(payload);
      if (payload.ownedSchool) {
        setSchoolName(payload.ownedSchool.schoolName);
        setSeatCount(payload.ownedSchool.seatCount);
        setEditSeats(payload.ownedSchool.seatCount);
        setOwnerTakesSeat(payload.ownedSchool.ownerTakesSeat);
      }
    } catch {
      setError("Impossible de contacter le serveur.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/school", { cache: "no-store" })
      .then(async (response) => ({
        ok: response.ok,
        payload: (await response.json()) as SchoolPayload,
      }))
      .then(({ ok, payload }) => {
        if (cancelled) return;
        if (!ok) {
          setError(payload.error ?? "Impossible de charger l'espace École.");
          return;
        }
        setData(payload);
        if (payload.ownedSchool) {
          setSchoolName(payload.ownedSchool.schoolName);
          setSeatCount(payload.ownedSchool.seatCount);
          setEditSeats(payload.ownedSchool.seatCount);
          setOwnerTakesSeat(payload.ownedSchool.ownerTakesSeat);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Impossible de contacter le serveur.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback(`${label} copié dans le presse-papiers.`);
    } catch {
      setFeedback("Copie manuelle : sélectionne le lien affiché.");
    }
  };

  const handleCheckout = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setFeedback("");
    setBusyAction("checkout");
    try {
      const response = await fetch("/api/school/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ schoolName, seatCount, ownerTakesSeat }),
      });
      const payload = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !payload.url) {
        setError(payload.error ?? "Impossible de lancer le paiement.");
        return;
      }
      window.location.assign(payload.url);
    } catch {
      setError("Erreur réseau lors de la création du paiement.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleUpdateSeats = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setFeedback("");
    setBusyAction("seats");
    try {
      const response = await fetch("/api/school/seats", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seatCount: editSeats }),
      });
      const payload = (await response.json()) as { seatCount?: number; error?: string };
      if (!response.ok) {
        setError(payload.error ?? "Impossible de modifier le nombre de sièges.");
        return;
      }
      setFeedback(`Nombre de sièges mis à jour (${payload.seatCount} sièges).`);
      await loadData();
    } catch {
      setError("Erreur réseau lors de la mise à jour des sièges.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleInviteEmail = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setFeedback("");
    setLastCreatedInviteUrl(null);
    setBusyAction("invite");
    try {
      const response = await fetch("/api/school/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail }),
      });
      const payload = (await response.json()) as {
        invitedEmail?: string;
        inviteUrl?: string;
        mailSent?: boolean;
        error?: string;
      };
      if (!response.ok) {
        setError(payload.error ?? "Impossible d'envoyer l'invitation.");
        return;
      }
      setInviteEmail("");
      setLastCreatedInviteUrl(payload.inviteUrl ?? null);
      setFeedback(
        payload.mailSent
          ? `Invitation envoyée par e-mail à ${payload.invitedEmail}.`
          : `Invitation créée pour ${payload.invitedEmail}. Partage le lien ci-dessous avec ta collègue.`,
      );
      await loadData();
    } catch {
      setError("Erreur réseau lors de l'envoi de l'invitation.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    setError("");
    setFeedback("");
    setBusyAction(`remove-${memberId}`);
    try {
      const response = await fetch(`/api/school/members/${memberId}`, { method: "DELETE" });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(payload.error ?? "Impossible de retirer ce membre.");
        return;
      }
      setFeedback("Le siège a été libéré.");
      await loadData();
    } catch {
      setError("Erreur réseau.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleInviteLinkAction = async (method: "POST" | "DELETE") => {
    setError("");
    setFeedback("");
    setBusyAction("link");
    try {
      const response = await fetch("/api/school/invite-link", { method });
      const payload = (await response.json()) as { inviteUrl?: string | null; error?: string };
      if (!response.ok) {
        setError(payload.error ?? "Action impossible sur le lien d'invitation.");
        return;
      }
      setFeedback(
        payload.inviteUrl
          ? "Nouveau lien d'invitation généré."
          : "Le lien d'invitation partagé a été désactivé.",
      );
      await loadData();
    } catch {
      setError("Erreur réseau.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleLeaveSchool = async (schoolId: string) => {
    setError("");
    setFeedback("");
    setBusyAction("leave");
    try {
      const response = await fetch("/api/school/leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ schoolId }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(payload.error ?? "Impossible de quitter cette école.");
        return;
      }
      setFeedback("Tu as quitté cet abonnement École.");
      await loadData();
    } catch {
      setError("Erreur réseau.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleOwnerPlace = async (takesSeat: boolean) => {
    setError("");
    setFeedback("");
    setBusyAction("owner-seat");
    try {
      const response = await fetch("/api/school/owner-seat", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ takesSeat }),
      });
      const payload = (await response.json()) as { ownerTakesSeat?: boolean; error?: string };
      if (!response.ok) {
        setError(payload.error ?? "Impossible de modifier ta place.");
        return;
      }
      setFeedback(
        payload.ownerTakesSeat
          ? "Tu utilises maintenant une place Premium de l'école."
          : "Tu as libéré ta place. Tes collègues peuvent l'utiliser, et tu gères toujours l'école.",
      );
      await loadData();
    } catch {
      setError("Erreur réseau.");
    } finally {
      setBusyAction(null);
    }
  };

  if (loading) {
    return (
      <div className="rounded-[24px] border border-white/60 shadow-card" style={cardStyle}>
        <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
          Chargement de ton espace École...
        </p>
      </div>
    );
  }

  const owned = data?.ownedSchool ?? null;
  const memberSchool = data?.memberSchool ?? null;
  const minSeatsWithOwner = data?.minSeatsWithOwnerPlace ?? 2;
  const minSeatsWithoutOwner = data?.minSeatsWithoutOwnerPlace ?? 1;
  const checkoutMinSeats = ownerTakesSeat ? minSeatsWithOwner : minSeatsWithoutOwner;
  const maxSeats = data?.maxSeats ?? 100;
  const seatAmountCents = data?.seatAmountCents ?? 399;
  const managedMinSeats = owned
    ? Math.max(
        owned.ownerTakesSeat ? minSeatsWithOwner : minSeatsWithoutOwner,
        owned.occupiedSeats,
      )
    : checkoutMinSeats;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div className="rounded-[24px] border border-white/60 shadow-card" style={cardStyle}>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#8662af" }}>
            Offre de groupe enseignants
          </p>
          <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857", marginTop: 4 }}>
            Abonnement École
          </h1>
          <p className="text-sm" style={{ color: "#64748b", marginTop: 6 }}>
            Réservé aux maîtresses et équipes pédagogiques : paie par siège et invite tes collègues
            par e-mail ou par lien.
          </p>
        </div>

        {feedback ? (
          <p
            className="text-sm"
            style={{
              margin: 0,
              padding: "12px 14px",
              borderRadius: 14,
              background: "rgba(99,198,168,0.22)",
              color: "#1c2857",
            }}
          >
            {feedback}
          </p>
        ) : null}

        {error ? (
          <p
            className="text-sm"
            style={{
              margin: 0,
              padding: "12px 14px",
              borderRadius: 14,
              background: "rgba(239,68,68,0.12)",
              color: "#b91c1c",
            }}
          >
            {error}
          </p>
        ) : null}

        {memberSchool ? (
          <section
            style={{
              padding: 16,
              borderRadius: 16,
              background: "rgba(255,255,255,0.8)",
              border: "1px solid rgba(134,98,175,0.2)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <p className="text-sm font-bold" style={{ color: "#1c2857", margin: 0 }}>
              Tu bénéficies de l&apos;abonnement École : {memberSchool.schoolName}
            </p>
            <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
              Géré par {memberSchool.ownerName} ({statusLabel(memberSchool.status)}
              {formatDateFr(memberSchool.currentPeriodEnd)
                ? `, période jusqu'au ${formatDateFr(memberSchool.currentPeriodEnd)}`
                : ""}
              ). Ton accès Premium et ton espace 1 Go sont actifs tant que l&apos;abonnement de
              l&apos;école est actif.
            </p>
            <div>
              <button
                type="button"
                onClick={() => void handleLeaveSchool(memberSchool.id)}
                disabled={busyAction === "leave"}
                style={secondaryButtonStyle}
              >
                {busyAction === "leave" ? "Sortie..." : "Quitter cette école"}
              </button>
            </div>
          </section>
        ) : null}

        {owned && owned.active ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <section
              style={{
                padding: 18,
                borderRadius: 16,
                background: "rgba(255,255,255,0.85)",
                border: "1px solid rgba(134,98,175,0.2)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 10,
                }}
              >
                <div>
                  <h2 className="font-title text-lg font-bold" style={{ color: "#1c2857", margin: 0 }}>
                    {owned.schoolName}
                  </h2>
                  <p className="text-xs" style={{ color: "#64748b", margin: "4px 0 0" }}>
                    Statut : <strong>{statusLabel(owned.status)}</strong>
                    {formatDateFr(owned.currentPeriodEnd)
                      ? ` · Prochaine échéance : ${formatDateFr(owned.currentPeriodEnd)}`
                      : ""}
                  </p>
                </div>
                <span
                  className="text-xs font-bold"
                  style={{
                    padding: "6px 12px",
                    borderRadius: 999,
                    background: "rgba(99,198,168,0.25)",
                    color: "#0e603f",
                  }}
                >
                  {owned.occupiedSeats} / {owned.seatCount} sièges utilisés
                </span>
              </div>

              {owned.canManageBilling ? (
                <form action="/api/school/portal" method="post" style={{ marginTop: 4 }}>
                  <button type="submit" style={secondaryButtonStyle}>
                    Gérer le paiement et les factures (Stripe)
                  </button>
                </form>
              ) : null}

              <div
                style={{
                  marginTop: 8,
                  padding: "12px 14px",
                  borderRadius: 12,
                  background: "rgba(134,98,175,0.08)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <p className="text-sm" style={{ color: "#1c2857", margin: 0 }}>
                  {owned.ownerTakesSeat
                    ? "Tu utilises une place Premium de cet abonnement."
                    : "Tu gères l'école sans utiliser de place Premium : toutes les places sont pour tes collègues."}
                </p>
                {owned.ownerTakesSeat ? (
                  <div>
                    <button
                      type="button"
                      disabled={busyAction === "owner-seat" || !owned.canReleaseOwnerPlace}
                      onClick={() => void handleOwnerPlace(false)}
                      style={secondaryButtonStyle}
                    >
                      {busyAction === "owner-seat" ? "Mise à jour..." : "Libérer ma place"}
                    </button>
                  </div>
                ) : (
                  <div>
                    <button
                      type="button"
                      disabled={busyAction === "owner-seat" || !owned.canTakeOwnerPlace}
                      onClick={() => void handleOwnerPlace(true)}
                      style={secondaryButtonStyle}
                    >
                      {busyAction === "owner-seat" ? "Mise à jour..." : "Prendre une place"}
                    </button>
                    {!owned.canTakeOwnerPlace ? (
                      <p className="text-xs" style={{ color: "#64748b", margin: "6px 0 0" }}>
                        {owned.seatCount < minSeatsWithOwner
                          ? "Ajoute d'abord un siège (minimum 2 si tu utilises une place)."
                          : "Aucun siège n'est libre. Ajoute un siège ou retire une invitation pour prendre une place."}
                      </p>
                    ) : null}
                  </div>
                )}
              </div>
            </section>

            {owned.status !== "canceled" ? (
              <section
                style={{
                  padding: 18,
                  borderRadius: 16,
                  background: "rgba(255,255,255,0.85)",
                  border: "1px solid rgba(134,98,175,0.2)",
                }}
              >
                <h3 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 8px" }}>
                  Ajuster le nombre de sièges
                </h3>
                <p className="text-xs" style={{ color: "#64748b", margin: "0 0 12px" }}>
                  {owned.ownerTakesSeat
                    ? "Ta place de référente est incluse dans le total."
                    : "Tu ne prends pas de place : tous les sièges sont destinés à tes collègues."}{" "}
                  La mise à jour met immédiatement à jour la quantité facturée sur Stripe (au
                  prorata).
                </p>
                <form
                  onSubmit={handleUpdateSeats}
                  style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}
                >
                  <input
                    type="number"
                    min={managedMinSeats}
                    max={maxSeats}
                    value={editSeats}
                    onChange={(event) => setEditSeats(Number(event.target.value))}
                    style={{ ...inputStyle, width: 110 }}
                    aria-label="Nombre de sièges"
                  />
                  <button
                    type="submit"
                    disabled={busyAction === "seats"}
                    style={primaryButtonStyle}
                  >
                    {busyAction === "seats" ? "Mise à jour..." : "Mettre à jour les sièges"}
                  </button>
                  {!data?.hasCustomPriceId ? (
                    <span className="text-xs" style={{ color: "#64748b" }}>
                      Soit {formatEuro(editSeats * seatAmountCents)} TTC / mois
                    </span>
                  ) : null}
                </form>
              </section>
            ) : null}

            <section
              style={{
                padding: 18,
                borderRadius: 16,
                background: "rgba(255,255,255,0.85)",
                border: "1px solid rgba(134,98,175,0.2)",
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <h3 className="text-sm font-bold" style={{ color: "#1c2857", margin: 0 }}>
                Inviter des collègues enseignantes
              </h3>

              <form
                onSubmit={handleInviteEmail}
                style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}
              >
                <input
                  type="email"
                  required
                  placeholder="collegue@ecole.fr"
                  value={inviteEmail}
                  onChange={(event) => setInviteEmail(event.target.value)}
                  style={{ ...inputStyle, flex: "1 1 240px" }}
                />
                <button
                  type="submit"
                  disabled={busyAction === "invite"}
                  style={primaryButtonStyle}
                >
                  {busyAction === "invite" ? "Envoi..." : "Inviter par e-mail"}
                </button>
              </form>

              {lastCreatedInviteUrl ? (
                <div
                  className="text-xs"
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: "rgba(134,98,175,0.1)",
                    color: "#1c2857",
                  }}
                >
                  Lien personnel créé : <code>{lastCreatedInviteUrl}</code>{" "}
                  <button
                    type="button"
                    onClick={() => void copyText(lastCreatedInviteUrl, "Lien d'invitation")}
                    style={{ ...secondaryButtonStyle, marginLeft: 8, padding: "4px 10px" }}
                  >
                    Copier
                  </button>
                </div>
              ) : null}

              <div
                style={{
                  borderTop: "1px solid rgba(134,98,175,0.15)",
                  paddingTop: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <p className="text-xs font-semibold" style={{ color: "#1c2857", margin: 0 }}>
                  Lien d&apos;invitation partagé de l&apos;école
                </p>
                {owned.inviteUrl ? (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <input
                      type="text"
                      readOnly
                      value={owned.inviteUrl}
                      style={{ ...inputStyle, flex: "1 1 260px", fontSize: 12 }}
                      onFocus={(event) => event.target.select()}
                    />
                    <button
                      type="button"
                      onClick={() => void copyText(owned.inviteUrl!, "Lien partagé")}
                      style={secondaryButtonStyle}
                    >
                      Copier le lien
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === "link"}
                      onClick={() => void handleInviteLinkAction("POST")}
                      style={secondaryButtonStyle}
                    >
                      Renouveler
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === "link"}
                      onClick={() => void handleInviteLinkAction("DELETE")}
                      style={{ ...secondaryButtonStyle, color: "#b91c1c" }}
                    >
                      Désactiver
                    </button>
                  </div>
                ) : (
                  <div>
                    <button
                      type="button"
                      disabled={busyAction === "link"}
                      onClick={() => void handleInviteLinkAction("POST")}
                      style={secondaryButtonStyle}
                    >
                      Créer un lien d&apos;invitation partagé
                    </button>
                  </div>
                )}
              </div>
            </section>

            <section
              style={{
                padding: 18,
                borderRadius: 16,
                background: "rgba(255,255,255,0.85)",
                border: "1px solid rgba(134,98,175,0.2)",
              }}
            >
              <h3 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 12px" }}>
                Membres et invitations ({owned.occupiedSeats}/{owned.seatCount})
              </h3>
              <ul
                style={{
                  listStyle: "none",
                  padding: 0,
                  margin: 0,
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                {owned.members.map((member) => (
                  <li
                    key={member.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 12,
                      flexWrap: "wrap",
                      padding: "10px 12px",
                      borderRadius: 12,
                      background: "rgba(249,253,255,0.9)",
                      border: "1px solid rgba(134,98,175,0.14)",
                    }}
                  >
                    <div>
                      <p className="text-sm font-semibold" style={{ color: "#1c2857", margin: 0 }}>
                        {member.name ?? member.email ?? "Collègue"}
                      </p>
                      <p className="text-xs" style={{ color: "#64748b", margin: "2px 0 0" }}>
                        {member.email} ·{" "}
                        {member.role === "owner"
                          ? "Référente (siège inclus)"
                          : member.status === "pending"
                            ? "Invitation en attente"
                            : "Membre actif"}
                      </p>
                    </div>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      {member.inviteUrl ? (
                        <button
                          type="button"
                          onClick={() => void copyText(member.inviteUrl!, "Lien personnel")}
                          style={secondaryButtonStyle}
                        >
                          Copier le lien
                        </button>
                      ) : null}
                      {member.role !== "owner" ? (
                        <button
                          type="button"
                          disabled={busyAction === `remove-${member.id}`}
                          onClick={() => void handleRemoveMember(member.id)}
                          style={{ ...secondaryButtonStyle, color: "#b91c1c" }}
                        >
                          {member.status === "pending" ? "Annuler" : "Retirer"}
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        ) : (
          <section>
            <ul
              className="text-sm"
              style={{ color: "#1c2857", margin: "0 0 16px", paddingLeft: 18 }}
            >
              <li>
                {data?.hasCustomPriceId
                  ? "Tarif dégressif par siège enseignant"
                  : `${formatEuro(seatAmountCents)} TTC par mois et par siège (au lieu de 4,99 € en individuel)`}
              </li>
              <li>
                {ownerTakesSeat
                  ? "Tu peux utiliser une place, ou laisser toutes les places à tes collègues"
                  : "Toutes les places iront à tes collègues : tu gères l'école sans place Premium"}
              </li>
              <li>Chaque membre qui occupe une place obtient l&apos;accès Premium et 1 Go d&apos;espace de fichiers</li>
              <li>Ajout ou retrait de sièges à tout moment, sans engagement</li>
            </ul>

            {data?.stripeReady ? (
              <form
                onSubmit={handleCheckout}
                style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 480 }}
              >
                <div>
                  <label
                    htmlFor="school-name"
                    className="text-sm font-semibold"
                    style={{ color: "#1c2857", display: "block", marginBottom: 6 }}
                  >
                    Nom de l&apos;école
                  </label>
                  <input
                    id="school-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={160}
                    placeholder="Ex : École maternelle des Lilas"
                    value={schoolName}
                    onChange={(event) => setSchoolName(event.target.value)}
                    style={inputStyle}
                  />
                </div>

                <label
                  htmlFor="owner-takes-seat"
                  className="text-sm"
                  style={{
                    color: "#1c2857",
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 10,
                    cursor: "pointer",
                  }}
                >
                  <input
                    id="owner-takes-seat"
                    type="checkbox"
                    checked={ownerTakesSeat}
                    onChange={(event) => {
                      const next = event.target.checked;
                      setOwnerTakesSeat(next);
                      const nextMin = next ? minSeatsWithOwner : minSeatsWithoutOwner;
                      setSeatCount((current) => (current < nextMin ? nextMin : current));
                    }}
                    style={{ marginTop: 3 }}
                  />
                  <span>
                    <strong>J&apos;utilise moi-même une place</strong>
                    <span style={{ display: "block", color: "#64748b", fontSize: 12, marginTop: 2 }}>
                      {ownerTakesSeat
                        ? "Tu occuperas un siège Premium (minimum 2 sièges : toi et au moins une collègue)."
                        : "Tu gères l'école (paiements, sièges, invitations) sans accès Premium via cet abonnement. Minimum 1 siège, pour une collègue."}
                    </span>
                  </span>
                </label>

                <div>
                  <label
                    htmlFor="seat-count"
                    className="text-sm font-semibold"
                    style={{ color: "#1c2857", display: "block", marginBottom: 6 }}
                  >
                    Nombre de sièges (minimum {checkoutMinSeats}
                    {ownerTakesSeat ? ", dont le tien" : ", pour tes collègues"})
                  </label>
                  <input
                    id="seat-count"
                    type="number"
                    required
                    min={checkoutMinSeats}
                    max={maxSeats}
                    value={seatCount}
                    onChange={(event) => setSeatCount(Number(event.target.value))}
                    style={{ ...inputStyle, width: 140 }}
                  />
                  {!data?.hasCustomPriceId && Number.isFinite(seatCount) ? (
                    <p className="text-xs" style={{ color: "#64748b", margin: "6px 0 0" }}>
                      Total estimé :{" "}
                      <strong>
                        {formatEuro(Math.max(checkoutMinSeats, seatCount) * seatAmountCents)}
                      </strong>{" "}
                      TTC / mois pour {Math.max(checkoutMinSeats, seatCount)} sièges.
                    </p>
                  ) : null}
                </div>

                <div>
                  <button
                    type="submit"
                    disabled={busyAction === "checkout"}
                    style={primaryButtonStyle}
                  >
                    {busyAction === "checkout"
                      ? "Redirection vers Stripe..."
                      : "Souscrire pour mon école"}
                  </button>
                </div>
              </form>
            ) : (
              <p className="text-sm" style={{ color: "#64748b" }}>
                Le paiement Stripe n&apos;est pas encore activé sur cet environnement.
              </p>
            )}
          </section>
        )}

        <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
          <Link href="/teacher/premium" style={{ color: "#6b4d91", fontWeight: 700 }}>
            Voir l&apos;abonnement individuel
          </Link>
          {" · "}
          <Link href="/teacher" style={{ color: "#6b4d91", fontWeight: 700 }}>
            Retour à mon atelier
          </Link>
        </p>
      </div>
    </div>
  );
}
