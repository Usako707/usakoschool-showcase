"use client";

import { useEffect, useState } from "react";

import { emitNotificationsChanged } from "@/lib/notification-events";

type DirectoryUser = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
};

type PendingShare = {
  id: string;
  createdAt: string;
  sender: DirectoryUser;
  group: { id: string; name: string } | null;
  resource: { id: string; title: string; fileType: string; level: string; subject: string };
};

function personLabel(user: DirectoryUser) {
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  return name ? `${name} (${user.email})` : user.email;
}

export function PendingShareInbox() {
  const [shares, setShares] = useState<PendingShare[]>([]);
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  async function load() {
    try {
      const response = await fetch("/api/teacher/resources/inbox");
      const payload = (await response.json()) as { shares?: PendingShare[]; error?: string };

      if (!response.ok) {
        setNotice(payload.error ?? "Impossible de charger les partages en attente.");
        return;
      }

      setShares(payload.shares ?? []);
      setNotice("");
    } catch {
      setNotice("Erreur réseau pendant le chargement des partages en attente.");
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function respond(shareId: string, action: "accept" | "block") {
    setBusyId(shareId);

    try {
      const response = await fetch(`/api/teacher/resources/inbox/${shareId}/${action}`, { method: "POST" });
      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        setNotice(payload.error ?? "Action impossible.");
        return;
      }

      await load();
      emitNotificationsChanged();
      setNotice(
        action === "accept"
          ? "Partage accepté. Il est dans ta bibliothèque et suit les mises à jour, sauf si tu gardes une copie. Cette personne est de confiance."
          : "Partage refusé. Cette personne ne peut plus t'envoyer de ressources.",
      );
    } catch {
      setNotice("Erreur réseau pendant l'action.");
    } finally {
      setBusyId(null);
    }
  }

  if (!loaded) {
    return null;
  }

  return (
    <section
      style={{
        background: "rgba(255,255,255,0.92)",
        border: "1px solid rgba(134,98,175,0.28)",
        boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
        borderRadius: "16px",
        padding: "20px",
        display: "flex",
        flexDirection: "column",
        gap: "12px",
      }}
    >
      <div>
        <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
          En attente
        </h2>
        <p className="text-sm" style={{ color: "#64748b", margin: "4px 0 0" }}>
          Ces fiches ne sont pas encore dans ta bibliothèque. Accepter ajoute aussi l&apos;expéditeur à tes expéditeurs de confiance.
          Une fiche acceptée suit les mises à jour, sauf si tu gardes une copie.
        </p>
      </div>
      {notice ? (
        <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
          {notice}
        </p>
      ) : null}
      {shares.length === 0 ? (
        <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
          Aucun partage en attente.
        </p>
      ) : (
        shares.map((share) => {
          const busy = busyId === share.id;

          return (
            <article
              key={share.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: "12px",
                flexWrap: "wrap",
                alignItems: "center",
                borderTop: "1px solid rgba(134,98,175,0.15)",
                paddingTop: "12px",
              }}
            >
              <div>
                <strong className="text-sm" style={{ color: "#1c2857" }}>
                  {share.resource.title}
                </strong>
                <p className="text-sm" style={{ color: "#64748b", margin: "4px 0 0" }}>
                  {personLabel(share.sender)}
                  {share.group ? `, via le groupe ${share.group.name}` : ""}
                </p>
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="rounded-xl text-sm font-bold text-white cursor-pointer disabled:opacity-60"
                  style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "8px 14px" }}
                  disabled={busy}
                  onClick={() => void respond(share.id, "accept")}
                >
                  Accepter
                </button>
                <button
                  type="button"
                  className="rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-60"
                  style={{ background: "rgba(242,139,130,0.12)", color: "#c0392b", padding: "8px 14px" }}
                  disabled={busy}
                  onClick={() => void respond(share.id, "block")}
                >
                  Refuser et bloquer
                </button>
              </div>
            </article>
          );
        })
      )}
    </section>
  );
}
