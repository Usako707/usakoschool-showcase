"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type AuthRole = "teacher" | "parent" | "admin";

type AuthUser = {
  id: string;
  email: string;
  role: AuthRole;
};

type ForumReportItem = {
  id: string;
  reason: string | null;
  createdAt: string;
  reporter: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
  };
};

type ForumTopicForModeration = {
  id: string;
  slug: string;
  title: string;
  description: string;
  createdAt: string;
  commentsCount: number;
  reportsCount: number;
  reportPreview: string;
  author: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
  };
  reports: ForumReportItem[];
};

type ReportListResponse = {
  topics: ForumTopicForModeration[];
  total: number;
  skip: number;
  limit: number;
};

type ReportOrderBy = "created_desc" | "created_asc" | "reports_count_desc";

function parseDate(value: string) {
  return new Date(value).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function resolveAuthorName(author: { firstName: string | null; lastName: string | null; email: string }) {
  const full = [author.firstName, author.lastName].filter(Boolean).join(" ").trim();
  return full || author.email.split("@")[0] || "Auteure";
}

function resolveDisplayDate(value: string | null) {
  return value ? parseDate(value) : "Sans date";
}

export default function ForumModerationPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState("Vérification de la modération...");
  const [topics, setTopics] = useState<ForumTopicForModeration[]>([]);
  const [totalTopics, setTotalTopics] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [orderBy, setOrderBy] = useState<ReportOrderBy>("created_desc");
  const [isClearingTopic, setIsClearingTopic] = useState<string | null>(null);
  const [isDeletingTopic, setIsDeletingTopic] = useState<string | null>(null);

  const isAdmin = useMemo(() => user?.role === "admin", [user]);

  const loadTopics = useCallback(
    async (options?: { q?: string; order?: ReportOrderBy }) => {
      const queryText = options?.q ?? searchQuery;
      const order = options?.order ?? orderBy;
      const trimmedQuery = queryText.trim();
      const params = new URLSearchParams({
        limit: "50",
      });

      if (trimmedQuery) {
        params.set("q", trimmedQuery);
      }

      if (order && order !== "created_desc") {
        params.set("orderBy", order);
      }

      setIsLoading(true);
      setStatus("Chargement des signalements...");

      try {
        const response = await fetch(`/api/forum/admin/reported-topics?${params.toString()}`);
        const payload = (await response.json()) as ReportListResponse & { error?: string };

        if (!response.ok) {
          setStatus(payload.error ?? "Impossible de charger les signalements.");
          setTopics([]);
          setTotalTopics(0);
          return;
        }

        setTopics(payload.topics ?? []);
        setTotalTopics(payload.total ?? 0);
        setStatus("Modération prête.");
      } catch {
        setStatus("Erreur réseau lors du chargement.");
        setTopics([]);
        setTotalTopics(0);
      } finally {
        setIsLoading(false);
      }
    },
    [searchQuery, orderBy],
  );

  const applyFilters = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      await loadTopics({ q: searchQuery, order: orderBy });
    },
    [loadTopics, searchQuery, orderBy],
  );

  const resetFilters = useCallback(async () => {
    setSearchQuery("");
    setOrderBy("created_desc");
    await loadTopics({ q: "", order: "created_desc" });
  }, [loadTopics]);

  const handleOrderChange = useCallback(
    async (nextOrder: ReportOrderBy) => {
      setOrderBy(nextOrder);
      await loadTopics({ q: searchQuery, order: nextOrder });
    },
    [loadTopics, searchQuery],
  );

  const updateSearchQuery = useCallback((value: string) => {
    setSearchQuery(value);
  }, []);

  useEffect(() => {
    let isCancelled = false;

    async function loadAuth() {
      try {
        const response = await fetch("/api/auth/me");
        const payload = (await response.json()) as { user: AuthUser | null };
        if (isCancelled) {
          return;
        }
        setUser(payload.user);
      } catch {
        if (!isCancelled) {
          setUser(null);
        }
      }
    }

    void loadAuth();
    void loadTopics();

    return () => {
      isCancelled = true;
    };
  }, [loadTopics]);

  const handleClearReports = async (slug: string) => {
    setIsClearingTopic(slug);
    setStatus(`Suppression des signalements de ${slug}...`);

    try {
      const response = await fetch(`/api/forum/topics/${encodeURIComponent(slug)}/reports`, {
        method: "DELETE",
      });

      const payload = (await response.json()) as {
        message?: string;
        error?: string;
      };

      if (!response.ok) {
        setStatus(payload.error ?? "Suppression impossible.");
        return;
      }

      await loadTopics();
      setStatus(payload.message ?? "Signalements supprimés.");
    } catch {
      setStatus("Erreur réseau lors de la suppression.");
    } finally {
      setIsClearingTopic(null);
    }
  };

  const handleDeleteTopic = async (slug: string, title: string) => {
    const confirmDelete = window.confirm(`Supprimer le sujet "${title}" ? Cette action est définitive.`);

    if (!confirmDelete) {
      return;
    }

    setIsDeletingTopic(slug);
    setStatus(`Suppression du sujet ${slug}...`);

    try {
      const response = await fetch(`/api/forum/topics/${encodeURIComponent(slug)}`, {
        method: "DELETE",
      });

      const payload = (await response.json()) as {
        error?: string;
        message?: string;
      };

      if (!response.ok) {
        setStatus(payload.error ?? "Impossible de supprimer le sujet.");
        return;
      }

      await loadTopics();
      setStatus(payload.message ?? "Sujet supprimé.");
    } catch {
      setStatus("Erreur réseau lors de la suppression.");
    } finally {
      setIsDeletingTopic(null);
    }
  };

  if (!isAdmin && user !== null) {
    return (
      <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
        <section
          className="rounded-[24px]"
          style={{
            background: "radial-gradient(ellipse at 50% 0%, rgba(134,98,175,0.12) 0%, rgba(255,255,255,0.95) 70%)",
            backdropFilter: "blur(8px)",
            padding: "40px 32px",
            display: "flex",
            flexDirection: "column",
            gap: "24px",
          }}
        >
          <h1 className="font-title font-bold" style={{ color: "#1c2857", fontSize: "24px", margin: 0 }}>
            Modération forum
          </h1>
          <p style={{ fontSize: "14px", color: "#64748b", margin: 0 }}>Accès réservé à l&apos;administration.</p>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px", marginTop: "12px" }}>
            <Link
              href="/forum"
              className="font-bold rounded-xl text-sm text-white cursor-pointer transition-colors"
              style={{
                background: "linear-gradient(135deg, #8662af, #6b4d91)",
                padding: "10px 20px",
                boxShadow: "0 4px 12px rgba(134,98,175,0.3)",
                border: "none",
                textDecoration: "none",
              }}
            >
              Retour au forum
            </Link>
          </div>
        </section>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
        <section
          className="rounded-[24px]"
          style={{
            background: "radial-gradient(ellipse at 50% 0%, rgba(134,98,175,0.12) 0%, rgba(255,255,255,0.95) 70%)",
            backdropFilter: "blur(8px)",
            padding: "40px 32px",
            display: "flex",
            flexDirection: "column",
            gap: "24px",
          }}
        >
          <h1 className="font-title font-bold" style={{ color: "#1c2857", fontSize: "24px", margin: 0 }}>
            Modération forum
          </h1>
          <p style={{ fontSize: "14px", color: "#64748b", margin: 0 }}>Tu dois être connectée pour accéder à cette page.</p>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px", marginTop: "12px" }}>
            <Link
              href="/teacher/login"
              className="font-bold rounded-xl text-sm text-white cursor-pointer transition-colors"
              style={{
                background: "linear-gradient(135deg, #8662af, #6b4d91)",
                padding: "10px 20px",
                boxShadow: "0 4px 12px rgba(134,98,175,0.3)",
                border: "none",
                textDecoration: "none",
              }}
            >
              Se connecter
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
      <section
        className="rounded-[24px]"
        style={{
          background: "radial-gradient(ellipse at 50% 0%, rgba(134,98,175,0.12) 0%, rgba(255,255,255,0.95) 70%)",
          backdropFilter: "blur(8px)",
          padding: "40px 32px",
          display: "flex",
          flexDirection: "column",
          gap: "24px",
        }}
      >
        <h1 className="font-title font-bold" style={{ color: "#1c2857", fontSize: "24px", margin: 0 }}>
          Modération forum
        </h1>
        <p style={{ fontSize: "15px", color: "#64748b", margin: 0 }}>
          Validation des signalements et suppression des sujets problématiques.
        </p>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px" }}>
          <Link
            href="/forum"
            className="font-bold rounded-xl text-sm text-white cursor-pointer transition-colors"
            style={{
              background: "linear-gradient(135deg, #8662af, #6b4d91)",
              padding: "10px 20px",
              boxShadow: "0 4px 12px rgba(134,98,175,0.3)",
              border: "none",
              textDecoration: "none",
            }}
          >
            Retour au forum
          </Link>
        </div>

        <form
          onSubmit={applyFilters}
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "flex-end",
            gap: "16px",
            marginTop: "12px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "1 1 220px" }}>
            <label htmlFor="forum-admin-search" style={{ fontSize: "14px", fontWeight: 600, color: "#1c2857" }}>
              Rechercher (titre / description)
            </label>
            <input
              id="forum-admin-search"
              value={searchQuery}
              onChange={(event) => {
                updateSearchQuery(event.currentTarget.value);
              }}
              placeholder="Tape une partie du titre ou du sujet..."
              disabled={isLoading}
              style={{
                padding: "10px 14px",
                borderRadius: "12px",
                border: "1px solid rgba(134,98,175,0.25)",
                fontSize: "14px",
                outline: "none",
                background: "rgba(255,255,255,0.9)",
              }}
            />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "0 1 200px" }}>
            <label htmlFor="forum-admin-order" style={{ fontSize: "14px", fontWeight: 600, color: "#1c2857" }}>
              Trier par
            </label>
            <select
              id="forum-admin-order"
              value={orderBy}
              onChange={(event) => {
                void handleOrderChange(event.currentTarget.value as ReportOrderBy);
              }}
              disabled={isLoading}
              style={{
                padding: "10px 14px",
                borderRadius: "12px",
                border: "1px solid rgba(134,98,175,0.25)",
                fontSize: "14px",
                outline: "none",
                background: "rgba(255,255,255,0.9)",
                cursor: "pointer",
              }}
            >
              <option value="created_desc">Plus récents</option>
              <option value="created_asc">Plus anciens</option>
              <option value="reports_count_desc">Plus signalés</option>
            </select>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <button
              type="submit"
              className="font-bold rounded-xl text-sm text-white cursor-pointer transition-colors"
              style={{
                background: "linear-gradient(135deg, #8662af, #6b4d91)",
                padding: "10px 20px",
                boxShadow: "0 4px 12px rgba(134,98,175,0.3)",
                border: "none",
              }}
              disabled={isLoading}
            >
              {isLoading ? "Recherche..." : "Appliquer"}
            </button>
            <button
              type="button"
              style={{
                background: "rgba(242,139,130,0.15)",
                color: "#c0392b",
                border: "1px solid rgba(242,139,130,0.3)",
                padding: "10px 20px",
                borderRadius: "12px",
                fontWeight: 600,
                fontSize: "14px",
                cursor: "pointer",
              }}
              onClick={() => {
                void resetFilters();
              }}
              disabled={isLoading}
            >
              Réinitialiser
            </button>
          </div>
        </form>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px", marginTop: "12px" }}>
          <p style={{ fontSize: "14px", color: "#64748b", margin: 0 }}>
            {totalTopics} sujet{totalTopics > 1 ? "s" : ""} signalé{totalTopics > 1 ? "s" : ""}
          </p>
          <button
            type="button"
            className="font-bold rounded-xl text-sm cursor-pointer transition-colors"
            style={{
              background: "#f7c948",
              color: "#1c2857",
              padding: "10px 20px",
              boxShadow: "0 4px 12px rgba(247,201,72,0.3)",
              border: "none",
              borderRadius: "12px",
              fontWeight: 700,
              fontSize: "14px",
            }}
            onClick={() => {
              void loadTopics();
            }}
            disabled={isLoading}
          >
            {isLoading ? "Actualisation..." : "Actualiser"}
          </button>
        </div>

        {isLoading ? <p style={{ fontSize: "14px", color: "#64748b", margin: 0 }}>Chargement...</p> : null}

        {!isLoading && topics.length === 0 ? (
          <p style={{ fontSize: "14px", color: "#64748b", margin: 0 }}>Aucun signalement pour le moment.</p>
        ) : null}

        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {topics.map((topic) => {
            const authorName = resolveAuthorName(topic.author);

            return (
              <article
                key={topic.id}
                className="rounded-[16px]"
                style={{
                  background: "rgba(255,255,255,0.7)",
                  padding: "24px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "16px",
                }}
              >
                <h2 className="font-title font-bold" style={{ color: "#1c2857", fontSize: "18px", margin: 0 }}>
                  {topic.title}
                </h2>
                <p style={{ fontSize: "13px", color: "#64748b", margin: 0 }}>
                  Créé par {authorName} · {parseDate(topic.createdAt)} · {topic.commentsCount} commentaire(s)
                </p>

                <p style={{ margin: 0 }}>{topic.description}</p>
                <p style={{ fontSize: "14px", color: "#64748b", margin: 0 }}>
                  Aperçu signalements : {topic.reportPreview}
                </p>

                {topic.reports.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "2px" }}>
                    <p className="font-bold" style={{ fontSize: "0.95rem", color: "#1c2857", margin: 0 }}>
                      Derniers signalements
                    </p>
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      {topic.reports.map((report) => (
                        <article
                          key={report.id}
                          className="rounded-[16px]"
                          style={{
                            background: "rgba(255,255,255,0.7)",
                            padding: "16px",
                            display: "flex",
                            flexDirection: "column",
                            gap: "8px",
                          }}
                        >
                          <p style={{ fontSize: "13px", color: "#64748b", margin: 0 }}>
                            {resolveAuthorName(report.reporter)} · {resolveDisplayDate(report.createdAt)}
                          </p>
                          <p style={{ margin: 0 }}>{report.reason || "Sans précision."}</p>
                        </article>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px", marginTop: "8px" }}>
                  <Link
                    href={`/forum/${topic.slug}`}
                    className="font-bold rounded-xl text-sm text-white cursor-pointer transition-colors"
                    style={{
                      background: "linear-gradient(135deg, #8662af, #6b4d91)",
                      padding: "10px 20px",
                      boxShadow: "0 4px 12px rgba(134,98,175,0.3)",
                      border: "none",
                      textDecoration: "none",
                    }}
                  >
                    Ouvrir
                  </Link>
                  <button
                    type="button"
                    className="font-bold rounded-xl text-sm cursor-pointer transition-colors"
                    style={{
                      background: "#f7c948",
                      color: "#1c2857",
                      padding: "10px 20px",
                      boxShadow: "0 4px 12px rgba(247,201,72,0.3)",
                      border: "none",
                      borderRadius: "12px",
                      fontWeight: 700,
                      fontSize: "14px",
                    }}
                    onClick={() => {
                      void handleClearReports(topic.slug);
                    }}
                    disabled={isClearingTopic === topic.slug || isDeletingTopic === topic.slug}
                  >
                    {isClearingTopic === topic.slug ? "Suppression..." : "Marquer lu"}
                  </button>
                  <button
                    type="button"
                    style={{
                      background: "rgba(242,139,130,0.15)",
                      color: "#c0392b",
                      border: "1px solid rgba(242,139,130,0.3)",
                      padding: "10px 20px",
                      borderRadius: "12px",
                      fontWeight: 600,
                      fontSize: "14px",
                      cursor: "pointer",
                    }}
                    onClick={() => {
                      void handleDeleteTopic(topic.slug, topic.title);
                    }}
                    disabled={isDeletingTopic === topic.slug || isClearingTopic === topic.slug}
                  >
                    {isDeletingTopic === topic.slug ? "Suppression..." : "Supprimer le sujet"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        <p
          style={{
            fontSize: "14px",
            color: status.includes("Erreur") || status.includes("impossible") ? "#c0392b" : "#64748b",
            marginTop: "10px",
            marginBottom: 0,
          }}
        >
          {status}
        </p>
      </section>
    </main>
  );
}
