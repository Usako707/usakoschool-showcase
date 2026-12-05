"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { emitNotificationsChanged } from "@/lib/notification-events";

type AuthMode = "loading" | "guest" | "forbidden" | "auth";

type NotificationItem = {
  id: string;
  type:
    | "contact_request"
    | "contact_accepted"
    | "contact_declined"
    | "resource_shared"
    | "resource_share_request"
    | "resource_share_accepted";
  title: string;
  body: string | null;
  readAt: string | null;
  createdAt: string;
  contactRequest: { id: string; status: "pending" | "accepted" | "declined" } | null;
  resource: { id: string; title: string } | null;
};

const sectionCardStyle: React.CSSProperties = {
  background: "rgba(255,255,255,0.92)",
  border: "1px solid rgba(255,255,255,0.8)",
  boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
  borderRadius: "16px",
  padding: "20px",
  display: "flex",
  flexDirection: "column",
  gap: "8px",
};

function statusLabel(status: "pending" | "accepted" | "declined") {
  if (status === "accepted") {
    return "Acceptée";
  }

  if (status === "declined") {
    return "Refusée";
  }

  return "En attente";
}

export default function TeacherNotificationsPage() {
  const [authMode, setAuthMode] = useState<AuthMode>("loading");
  const [notice, setNotice] = useState("Vérification de la session...");
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isMarkingAll, setIsMarkingAll] = useState(false);

  async function loadNotifications() {
    try {
      const response = await fetch("/api/teacher/notifications?limit=80");
      const payload = (await response.json()) as {
        notifications?: NotificationItem[];
        unreadCount?: number;
        error?: string;
      };

      if (!response.ok) {
        setNotice(payload.error ?? "Impossible de charger les notifications.");
        return false;
      }

      setItems(payload.notifications ?? []);
      setUnreadCount(payload.unreadCount ?? 0);
      return true;
    } catch {
      setNotice("Erreur réseau pendant le chargement des notifications.");
      return false;
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const meResponse = await fetch("/api/auth/me");
        const mePayload = (await meResponse.json()) as {
          user: { role: "teacher" | "parent" | "admin" } | null;
        };

        if (cancelled) {
          return;
        }

        if (!mePayload.user) {
          setAuthMode("guest");
          setNotice("Connecte-toi pour lire tes notifications.");
          return;
        }

        if (mePayload.user.role === "parent") {
          setAuthMode("forbidden");
          setNotice("Accès réservé aux comptes enseignant et admin.");
          return;
        }

        setAuthMode("auth");
        const ready = await loadNotifications();
        if (!cancelled && ready) {
          setNotice("Notifications à jour.");
        }
      } catch {
        if (!cancelled) {
          setAuthMode("guest");
          setNotice("Connexion indisponible. Réessaie après le login.");
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, []);

  async function runAction(notificationId: string, path: string, success: string) {
    setBusyId(notificationId);

    try {
      const response = await fetch(path, { method: "POST" });
      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        setNotice(payload.error ?? "Action impossible.");
        return;
      }

      const ready = await loadNotifications();
      emitNotificationsChanged();
      if (ready) {
        setNotice(success);
      }
    } catch {
      setNotice("Erreur réseau pendant l'action.");
    } finally {
      setBusyId(null);
    }
  }

  async function onMarkAll() {
    setIsMarkingAll(true);

    try {
      const response = await fetch("/api/teacher/notifications/read-all", { method: "POST" });
      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        setNotice(payload.error ?? "Impossible de tout marquer comme lu.");
        return;
      }

      const ready = await loadNotifications();
      emitNotificationsChanged();
      if (ready) {
        setNotice("Notifications marquées comme lues.");
      }
    } catch {
      setNotice("Erreur réseau.");
    } finally {
      setIsMarkingAll(false);
    }
  }

  if (authMode !== "auth") {
    return (
      <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
        <div className="teacher-chrome">
          <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857" }}>
            Notifications
          </h1>
          <p className="text-sm" style={{ color: "#64748b" }}>
            {notice}
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="w-full max-w-screen-2xl mx-auto px-4 py-8" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <div className="teacher-chrome">
        <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", flexWrap: "wrap", alignItems: "center" }}>
          <div>
            <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857" }}>
              Notifications
            </h1>
            <p className="text-sm" style={{ color: "#64748b", marginTop: "4px" }}>
              {unreadCount} non lue(s). Contacts et ressources partagées, dans l&apos;application.
            </p>
          </div>
          <button
            type="button"
            className="rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-60"
            style={{ background: "rgba(134,98,175,0.1)", color: "#6b4d91", padding: "10px 16px" }}
            disabled={isMarkingAll || unreadCount === 0}
            onClick={() => void onMarkAll()}
          >
            {isMarkingAll ? "Mise à jour..." : "Tout marquer comme lu"}
          </button>
        </div>
        <p className="text-sm" style={{ color: "#64748b" }}>
          {notice}
        </p>
      </div>

      {items.length === 0 ? (
        <section style={sectionCardStyle}>
          <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
            Aucune notification.
          </p>
        </section>
      ) : (
        items.map((item) => {
          const contactPending = item.type === "contact_request" && item.contactRequest?.status === "pending";
          const sharePending = item.type === "resource_share_request" && !item.readAt;
          const canRespond = contactPending || sharePending;
          const busy = busyId === item.id;

          return (
            <article
              key={item.id}
              style={{
                ...sectionCardStyle,
                border: item.readAt ? "1px solid rgba(255,255,255,0.8)" : "1px solid rgba(134,98,175,0.35)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                <strong className="text-sm" style={{ color: "#1c2857" }}>
                  {item.readAt ? item.title : `🔔 ${item.title}`}
                </strong>
                <span className="text-xs" style={{ color: "#94a3b8" }}>
                  {new Date(item.createdAt).toLocaleString("fr-FR")}
                </span>
              </div>
              {item.body ? (
                <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
                  {item.body}
                </p>
              ) : null}
              {item.contactRequest && item.type === "contact_request" ? (
                <p className="text-xs" style={{ color: "#8662af", margin: 0 }}>
                  {statusLabel(item.contactRequest.status)}
                </p>
              ) : null}
              {item.resource ? (
                <Link href="/teacher/resources" className="text-sm" style={{ color: "#6b4d91", fontWeight: 600 }}>
                  Ouvrir la bibliothèque ({item.resource.title})
                </Link>
              ) : null}
              {sharePending ? (
                <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
                  Si tu acceptes, la fiche suit les mises à jour, sauf si tu gardes une copie.
                </p>
              ) : null}
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {canRespond ? (
                  <>
                    <button
                      type="button"
                      className="rounded-xl text-sm font-bold text-white cursor-pointer disabled:opacity-60"
                      style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "8px 14px" }}
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          item.id,
                          `/api/teacher/notifications/${item.id}/accept`,
                          sharePending
                            ? "Partage accepté. Il suit les mises à jour, sauf si tu gardes une copie. Les prochains envois de cette personne arrivent directement."
                            : "Demande acceptée.",
                        )
                      }
                    >
                      Accepter
                    </button>
                    <button
                      type="button"
                      className="rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-60"
                      style={{ background: "rgba(242,139,130,0.12)", color: "#c0392b", padding: "8px 14px" }}
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          item.id,
                          `/api/teacher/notifications/${item.id}/decline`,
                          sharePending
                            ? "Partage refusé. Cette personne ne peut plus t'envoyer de ressources."
                            : "Demande refusée.",
                        )
                      }
                    >
                      {sharePending ? "Refuser et bloquer" : "Refuser"}
                    </button>
                  </>
                ) : null}
                {!item.readAt && !canRespond ? (
                  <button
                    type="button"
                    className="rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-60"
                    style={{ background: "rgba(134,98,175,0.1)", color: "#6b4d91", padding: "8px 14px" }}
                    disabled={busy}
                    onClick={() => void runAction(item.id, `/api/teacher/notifications/${item.id}/read`, "Notification marquée comme lue.")}
                  >
                    Marquer comme lu
                  </button>
                ) : null}
              </div>
            </article>
          );
        })
      )}
    </main>
  );
}
