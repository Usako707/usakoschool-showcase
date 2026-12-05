"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";

type AuthRole = "teacher" | "parent" | "admin";

type AuthUser = {
  id: string;
  email: string;
  role: AuthRole;
};

type ForumReportItem = {
  id: string;
  commentId: string | null;
  commentExcerpt: string | null;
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
  categorySlug: string | null;
  author: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
  };
  reports: ForumReportItem[];
};

type ForumUserItem = {
  id: string;
  email: string;
  displayName: string;
  role: string;
  createdAt: string;
  forumBanned: boolean;
  forumModerationCount: number;
  topicsCount: number;
  commentsCount: number;
};

type UserHistoryReport = {
  id: string;
  isComment: boolean;
  contentExcerpt: string;
  topicUrl: string | null;
  reason: string | null;
  reporterName: string;
  createdAt: string;
};

type UserHistory = {
  adminNote: string | null;
  reports: UserHistoryReport[];
};

type ReportOrderBy = "created_desc" | "created_asc" | "reports_count_desc";
type UserFilter = "all" | "banned" | "moderated";
type PageTab = "reports" | "users";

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
  return full || author.email.split("@")[0] || "Membre";
}

const pillBase: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  padding: "2px 10px",
  borderRadius: "99px",
  fontSize: "12px",
  fontWeight: 600,
};

export default function AdminForumPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [activeTab, setActiveTab] = useState<PageTab>("reports");

  // --- Reports tab state ---
  const [topics, setTopics] = useState<ForumTopicForModeration[]>([]);
  const [totalTopics, setTotalTopics] = useState(0);
  const [reportsQuery, setReportsQuery] = useState("");
  const [reportsOrder, setReportsOrder] = useState<ReportOrderBy>("created_desc");
  const [isLoadingReports, setIsLoadingReports] = useState(false);
  const [isClearingTopic, setIsClearingTopic] = useState<string | null>(null);
  const [isDeletingTopic, setIsDeletingTopic] = useState<string | null>(null);
  const [reportsNotice, setReportsNotice] = useState("");

  // --- Users tab state ---
  const [forumUsers, setForumUsers] = useState<ForumUserItem[]>([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [usersQuery, setUsersQuery] = useState("");
  const [usersFilter, setUsersFilter] = useState<UserFilter>("all");
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [usersNotice, setUsersNotice] = useState("");
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [userHistories, setUserHistories] = useState<Record<string, UserHistory>>({});
  const [loadingHistoryId, setLoadingHistoryId] = useState<string | null>(null);
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [editingNotes, setEditingNotes] = useState<Record<string, string>>({});

  const isAdmin = user?.role === "admin";

  // --- Auth ---
  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data: { user: AuthUser | null }) => {
        setUser(data.user);
        setAuthChecked(true);
      })
      .catch(() => {
        setUser(null);
        setAuthChecked(true);
      });
  }, []);

  // --- Load reported topics ---
  const loadTopics = useCallback(async (options?: { q?: string; order?: ReportOrderBy }) => {
    const q = (options?.q ?? reportsQuery).trim();
    const order = options?.order ?? reportsOrder;
    const params = new URLSearchParams({ limit: "50" });
    if (q) params.set("q", q);
    if (order !== "created_desc") params.set("orderBy", order);

    setIsLoadingReports(true);
    setReportsNotice("Chargement...");
    try {
      const res = await fetch(`/api/forum/admin/reported-topics?${params.toString()}`);
      const data = (await res.json()) as { topics?: ForumTopicForModeration[]; total?: number; error?: string };
      if (!res.ok) { setReportsNotice(data.error ?? "Erreur."); setTopics([]); setTotalTopics(0); return; }
      setTopics(data.topics ?? []);
      setTotalTopics(data.total ?? 0);
      setReportsNotice("");
    } catch {
      setReportsNotice("Erreur réseau.");
    } finally {
      setIsLoadingReports(false);
    }
  }, [reportsQuery, reportsOrder]);

  // --- Load users ---
  const loadUsers = useCallback(async (options?: { q?: string; filter?: UserFilter }) => {
    const q = (options?.q ?? usersQuery).trim();
    const filter = options?.filter ?? usersFilter;
    const params = new URLSearchParams({ limit: "50" });
    if (q) params.set("q", q);
    if (filter !== "all") params.set("filter", filter);

    setIsLoadingUsers(true);
    setUsersNotice("Chargement...");
    try {
      const res = await fetch(`/api/admin/forum/users?${params.toString()}`);
      const data = (await res.json()) as { users?: ForumUserItem[]; total?: number; error?: string };
      if (!res.ok) { setUsersNotice(data.error ?? "Erreur."); setForumUsers([]); setTotalUsers(0); return; }
      setForumUsers(data.users ?? []);
      setTotalUsers(data.total ?? 0);
      setUsersNotice("");
    } catch {
      setUsersNotice("Erreur réseau.");
    } finally {
      setIsLoadingUsers(false);
    }
  }, [usersQuery, usersFilter]);

  // Load initial data per tab
  useEffect(() => {
    if (!isAdmin) return;
    if (activeTab === "reports") void loadTopics();
    if (activeTab === "users") void loadUsers();
  }, [activeTab, isAdmin, loadTopics, loadUsers]);

  // --- Report actions ---
  const handleClearReports = async (slug: string) => {
    setIsClearingTopic(slug);
    try {
      const res = await fetch(`/api/forum/topics/${encodeURIComponent(slug)}/reports`, { method: "DELETE" });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) { setReportsNotice(data.error ?? "Erreur."); return; }
      setReportsNotice(data.message ?? "Signalements effacés.");
      await loadTopics();
    } catch {
      setReportsNotice("Erreur réseau.");
    } finally {
      setIsClearingTopic(null);
    }
  };

  const handleDeleteTopic = async (slug: string, title: string) => {
    if (!window.confirm(`Supprimer "${title}" ? Action définitive.`)) return;
    setIsDeletingTopic(slug);
    try {
      const res = await fetch(`/api/forum/topics/${encodeURIComponent(slug)}`, { method: "DELETE" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) { setReportsNotice(data.error ?? "Erreur."); return; }
      setReportsNotice("Sujet supprimé.");
      await loadTopics();
    } catch {
      setReportsNotice("Erreur réseau.");
    } finally {
      setIsDeletingTopic(null);
    }
  };

  // --- User actions ---
  const handleToggleBan = async (userId: string, currentBanned: boolean) => {
    const action = currentBanned ? "débannir" : "bannir";
    if (!window.confirm(`${action.charAt(0).toUpperCase() + action.slice(1)} cet utilisateur du forum ?`)) return;
    setUpdatingUserId(userId);
    try {
      const res = await fetch(`/api/admin/forum/users?userId=${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forumBanned: !currentBanned }),
      });
      const data = (await res.json()) as { user?: ForumUserItem; error?: string };
      if (!res.ok) { setUsersNotice(data.error ?? "Erreur."); return; }
      setForumUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, forumBanned: data.user?.forumBanned ?? !currentBanned } : u))
      );
      setUsersNotice(currentBanned ? "Utilisateur débanni." : "Utilisateur banni.");
    } catch {
      setUsersNotice("Erreur réseau.");
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleResetModerationCount = async (userId: string) => {
    if (!window.confirm("Remettre le compteur de modérations à 0 ?")) return;
    setUpdatingUserId(userId);
    try {
      const res = await fetch(`/api/admin/forum/users?userId=${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resetModerationCount: true }),
      });
      const data = (await res.json()) as { user?: ForumUserItem; error?: string };
      if (!res.ok) { setUsersNotice(data.error ?? "Erreur."); return; }
      setForumUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, forumModerationCount: 0 } : u))
      );
      setUsersNotice("Compteur remis à 0.");
    } catch {
      setUsersNotice("Erreur réseau.");
    } finally {
      setUpdatingUserId(null);
    }
  };

  // --- History ---
  const toggleHistory = async (userId: string) => {
    if (expandedUserId === userId) { setExpandedUserId(null); return; }
    setExpandedUserId(userId);
    if (userHistories[userId]) return;
    setLoadingHistoryId(userId);
    try {
      const res = await fetch(`/api/admin/forum/users/${userId}`);
      const data = (await res.json()) as UserHistory & { error?: string };
      if (!res.ok) return;
      setUserHistories((prev) => ({ ...prev, [userId]: data }));
      setEditingNotes((prev) => ({ ...prev, [userId]: data.adminNote ?? "" }));
    } finally {
      setLoadingHistoryId(null);
    }
  };

  const handleSaveNote = async (userId: string) => {
    setSavingNoteId(userId);
    try {
      const res = await fetch(`/api/admin/forum/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adminNote: editingNotes[userId]?.trim() || null }),
      });
      if (!res.ok) return;
      setUserHistories((prev) => prev[userId] ? { ...prev, [userId]: { ...prev[userId], adminNote: editingNotes[userId]?.trim() || null } } : prev);
      setUsersNotice("Note enregistrée.");
    } finally {
      setSavingNoteId(null);
    }
  };

  // --- Guards ---
  if (!authChecked) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}>
        <p style={{ color: "#94a3b8", fontSize: "15px" }}>Chargement…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}>
        <p style={{ color: "#94a3b8", fontSize: "15px" }}>Non authentifié.</p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}>
        <p style={{ color: "#c0392b", fontSize: "15px" }}>Accès réservé aux administrateurs.</p>
      </div>
    );
  }

  const cardStyle: React.CSSProperties = {
    background: "#fff",
    borderRadius: "16px",
    padding: "20px 24px",
    boxShadow: "0 2px 12px rgba(134,98,175,0.08)",
    border: "1px solid rgba(134,98,175,0.1)",
    display: "flex",
    flexDirection: "column",
    gap: "12px",
  };

  const btnPrimary: React.CSSProperties = {
    background: "linear-gradient(135deg, #8662af, #6b4d91)",
    color: "#fff",
    border: "none",
    borderRadius: "12px",
    padding: "9px 18px",
    fontSize: "13px",
    fontWeight: 700,
    cursor: "pointer",
  };

  const btnDanger: React.CSSProperties = {
    background: "rgba(242,139,130,0.12)",
    color: "#c0392b",
    border: "1px solid rgba(242,139,130,0.3)",
    borderRadius: "12px",
    padding: "9px 18px",
    fontSize: "13px",
    fontWeight: 600,
    cursor: "pointer",
  };

  const btnGold: React.CSSProperties = {
    background: "#f7c948",
    color: "#1c2857",
    border: "none",
    borderRadius: "12px",
    padding: "9px 18px",
    fontSize: "13px",
    fontWeight: 700,
    cursor: "pointer",
  };

  const inputStyle: React.CSSProperties = {
    padding: "9px 14px",
    borderRadius: "12px",
    border: "1px solid rgba(134,98,175,0.25)",
    fontSize: "13px",
    outline: "none",
    background: "#fff",
    color: "#1c2857",
  };

  return (
    <div>
      {/* Breadcrumb */}
      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "20px", fontSize: "13px", color: "#94a3b8" }}>
        <Link href="/admin" style={{ color: "#8662af", textDecoration: "none", fontWeight: 600 }}>Administration</Link>
        <span>›</span>
        <span style={{ color: "#1c2857", fontWeight: 600 }}>Forum</span>
      </div>

      <h1 style={{ fontSize: "22px", fontWeight: 700, color: "#1c2857", margin: "0 0 24px" }}>
        Modération du forum
      </h1>

      {/* Tabs */}
      <div style={{ display: "flex", gap: "8px", marginBottom: "24px" }}>
        {(["reports", "users"] as const).map((tab) => {
          const labels: Record<typeof tab, string> = { reports: "Signalements", users: "Utilisateurs" };
          const isActive = activeTab === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              style={
                isActive
                  ? { ...btnPrimary, padding: "8px 18px" }
                  : { background: "rgba(134,98,175,0.08)", color: "#6b4d91", border: "none", borderRadius: "12px", padding: "8px 18px", fontSize: "13px", fontWeight: 600, cursor: "pointer" }
              }
            >
              {labels[tab]}
            </button>
          );
        })}
      </div>

      {/* ======================== REPORTS TAB ======================== */}
      {activeTab === "reports" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {/* Filters */}
          <form
            onSubmit={(e: FormEvent) => { e.preventDefault(); void loadTopics({ q: reportsQuery, order: reportsOrder }); }}
            style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "flex-end" }}
          >
            <input
              value={reportsQuery}
              onChange={(e) => setReportsQuery(e.target.value)}
              placeholder="Rechercher titre / description…"
              style={{ ...inputStyle, flex: "1 1 200px" }}
              disabled={isLoadingReports}
            />
            <select
              value={reportsOrder}
              onChange={(e) => setReportsOrder(e.target.value as ReportOrderBy)}
              style={{ ...inputStyle, cursor: "pointer" }}
              disabled={isLoadingReports}
            >
              <option value="created_desc">Plus récents</option>
              <option value="created_asc">Plus anciens</option>
              <option value="reports_count_desc">Plus signalés</option>
            </select>
            <button type="submit" style={btnPrimary} disabled={isLoadingReports}>Filtrer</button>
            <button
              type="button"
              style={btnGold}
              onClick={() => { void loadTopics(); }}
              disabled={isLoadingReports}
            >
              Actualiser
            </button>
          </form>

          <p style={{ fontSize: "13px", color: "#64748b", margin: 0 }}>
            {totalTopics} sujet{totalTopics !== 1 ? "s" : ""} signalé{totalTopics !== 1 ? "s" : ""}
            {reportsNotice ? ` · ${reportsNotice}` : ""}
          </p>

          {isLoadingReports && <p style={{ color: "#94a3b8", fontSize: "14px" }}>Chargement…</p>}

          {!isLoadingReports && topics.length === 0 && (
            <p style={{ color: "#64748b", fontSize: "14px" }}>Aucun signalement.</p>
          )}

          {topics.map((topic) => (
            <div key={topic.id} style={cardStyle}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
                <div>
                  <p style={{ fontWeight: 700, color: "#1c2857", fontSize: "15px", margin: "0 0 4px" }}>{topic.title}</p>
                  <p style={{ color: "#64748b", fontSize: "12px", margin: 0 }}>
                    {resolveAuthorName(topic.author)} · {parseDate(topic.createdAt)} · {topic.commentsCount} commentaire(s)
                  </p>
                </div>
                <span style={{ ...pillBase, background: "rgba(242,139,130,0.15)", color: "#c0392b" }}>
                  {topic.reportsCount} signalement{topic.reportsCount !== 1 ? "s" : ""}
                </span>
              </div>

              {topic.reportPreview && (
                <p style={{ fontSize: "13px", color: "#64748b", margin: 0, fontStyle: "italic" }}>
                  {topic.reportPreview}
                </p>
              )}

              {topic.reports.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {topic.reports.map((report) => (
                    <div key={report.id} style={{ background: report.commentId ? "rgba(247,201,72,0.08)" : "rgba(134,98,175,0.04)", borderRadius: "10px", padding: "10px 14px", borderLeft: report.commentId ? "3px solid #f7c948" : "3px solid rgba(134,98,175,0.2)" }}>
                      <p style={{ fontSize: "12px", color: "#94a3b8", margin: "0 0 4px", display: "flex", alignItems: "center", gap: "8px" }}>
                        <span style={{ fontWeight: 700, color: report.commentId ? "#92700a" : "#6b4d91", fontSize: "11px", background: report.commentId ? "rgba(247,201,72,0.2)" : "rgba(134,98,175,0.1)", padding: "1px 8px", borderRadius: "99px" }}>
                          {report.commentId ? "Commentaire" : "Sujet"}
                        </span>
                        {resolveAuthorName(report.reporter)} · {parseDate(report.createdAt)}
                      </p>
                      {report.commentExcerpt && (
                        <p style={{ fontSize: "12px", color: "#64748b", margin: "0 0 4px", fontStyle: "italic" }}>
                          «&nbsp;{report.commentExcerpt}&nbsp;»
                        </p>
                      )}
                      <p style={{ fontSize: "13px", color: "#475569", margin: 0 }}>{report.reason || "Sans précision."}</p>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "4px" }}>
                {/* One "Ouvrir" per unique reported comment (or one for the topic itself) */}
                {(() => {
                  const base = topic.categorySlug ? `/forum/${topic.categorySlug}/${topic.slug}` : `/forum`;
                  const commentIds = [...new Set(topic.reports.map((r) => r.commentId).filter(Boolean))];
                  if (commentIds.length === 0) {
                    return (
                      <Link href={base} target="_blank" rel="noopener noreferrer" style={{ ...btnPrimary, textDecoration: "none" }}>
                        Ouvrir le sujet
                      </Link>
                    );
                  }
                  return commentIds.map((cid) => (
                    <Link key={cid} href={`${base}#comment-${cid}`} target="_blank" rel="noopener noreferrer" style={{ ...btnPrimary, textDecoration: "none" }}>
                      Voir commentaire signalé
                    </Link>
                  ));
                })()}
                <button
                  type="button"
                  style={btnGold}
                  onClick={() => { void handleClearReports(topic.slug); }}
                  disabled={isClearingTopic === topic.slug || isDeletingTopic === topic.slug}
                >
                  {isClearingTopic === topic.slug ? "…" : "Marquer lu"}
                </button>
                <button
                  type="button"
                  style={btnDanger}
                  onClick={() => { void handleDeleteTopic(topic.slug, topic.title); }}
                  disabled={isDeletingTopic === topic.slug || isClearingTopic === topic.slug}
                >
                  {isDeletingTopic === topic.slug ? "…" : "Supprimer le sujet"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ======================== USERS TAB ======================== */}
      {activeTab === "users" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {/* Filters */}
          <form
            onSubmit={(e: FormEvent) => { e.preventDefault(); void loadUsers({ q: usersQuery, filter: usersFilter }); }}
            style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "flex-end" }}
          >
            <input
              value={usersQuery}
              onChange={(e) => setUsersQuery(e.target.value)}
              placeholder="Rechercher par nom / email…"
              style={{ ...inputStyle, flex: "1 1 200px" }}
              disabled={isLoadingUsers}
            />
            <select
              value={usersFilter}
              onChange={(e) => setUsersFilter(e.target.value as UserFilter)}
              style={{ ...inputStyle, cursor: "pointer" }}
              disabled={isLoadingUsers}
            >
              <option value="all">Tous les membres actifs</option>
              <option value="banned">Bannis</option>
              <option value="moderated">Modérés au moins 1 fois</option>
            </select>
            <button type="submit" style={btnPrimary} disabled={isLoadingUsers}>Filtrer</button>
            <button
              type="button"
              style={btnGold}
              onClick={() => { void loadUsers(); }}
              disabled={isLoadingUsers}
            >
              Actualiser
            </button>
          </form>

          <p style={{ fontSize: "13px", color: "#64748b", margin: 0 }}>
            {totalUsers} utilisateur{totalUsers !== 1 ? "s" : ""}
            {usersNotice ? ` · ${usersNotice}` : ""}
          </p>

          {isLoadingUsers && <p style={{ color: "#94a3b8", fontSize: "14px" }}>Chargement…</p>}

          {!isLoadingUsers && forumUsers.length === 0 && (
            <p style={{ color: "#64748b", fontSize: "14px" }}>Aucun utilisateur.</p>
          )}

          {forumUsers.map((u) => (
            <div key={u.id} style={cardStyle}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
                <div>
                  <p style={{ fontWeight: 700, color: "#1c2857", fontSize: "15px", margin: "0 0 2px" }}>
                    {u.displayName}
                    {u.forumBanned && (
                      <span style={{ ...pillBase, background: "rgba(242,139,130,0.15)", color: "#c0392b", marginLeft: "8px" }}>
                        Banni
                      </span>
                    )}
                  </p>
                  <p style={{ color: "#64748b", fontSize: "12px", margin: 0 }}>{u.email} · {u.role}</p>
                </div>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "4px" }}>
                  <span style={{ ...pillBase, background: "rgba(134,98,175,0.08)", color: "#6b4d91" }}>
                    {u.topicsCount} sujet{u.topicsCount !== 1 ? "s" : ""} · {u.commentsCount} commentaire{u.commentsCount !== 1 ? "s" : ""}
                  </span>
                  {u.forumModerationCount > 0 && (
                    <span style={{ ...pillBase, background: "rgba(247,201,72,0.18)", color: "#92700a" }}>
                      {u.forumModerationCount} modération{u.forumModerationCount !== 1 ? "s" : ""}
                    </span>
                  )}
                </div>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                <button
                  type="button"
                  style={u.forumBanned ? btnPrimary : btnDanger}
                  onClick={() => { void handleToggleBan(u.id, u.forumBanned); }}
                  disabled={updatingUserId === u.id}
                >
                  {updatingUserId === u.id ? "…" : u.forumBanned ? "Débannir" : "Bannir du forum"}
                </button>
                {u.forumModerationCount > 0 && (
                  <button
                    type="button"
                    style={btnGold}
                    onClick={() => { void handleResetModerationCount(u.id); }}
                    disabled={updatingUserId === u.id}
                  >
                    Remettre compteur à 0
                  </button>
                )}
                <button
                  type="button"
                  style={{ background: "rgba(134,98,175,0.08)", color: "#6b4d91", border: "none", borderRadius: "12px", padding: "9px 18px", fontSize: "13px", fontWeight: 600, cursor: "pointer" }}
                  onClick={() => { void toggleHistory(u.id); }}
                >
                  {expandedUserId === u.id ? "Fermer" : "Historique & Note"}
                </button>
              </div>

              {expandedUserId === u.id && (
                <div style={{ borderTop: "1px solid rgba(134,98,175,0.1)", paddingTop: "14px", display: "flex", flexDirection: "column", gap: "14px" }}>
                  {loadingHistoryId === u.id && <p style={{ fontSize: "13px", color: "#94a3b8" }}>Chargement…</p>}

                  {userHistories[u.id] && (
                    <>
                      {/* Admin note */}
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        <p style={{ fontSize: "13px", fontWeight: 700, color: "#1c2857", margin: 0 }}>Note admin (visible uniquement par toi)</p>
                        <textarea
                          value={editingNotes[u.id] ?? ""}
                          onChange={(e) => setEditingNotes((prev) => ({ ...prev, [u.id]: e.target.value }))}
                          placeholder="Ajouter une note privée sur cet utilisateur…"
                          rows={3}
                          maxLength={2000}
                          style={{ ...inputStyle, resize: "vertical", width: "100%", boxSizing: "border-box" }}
                        />
                        <button
                          type="button"
                          style={{ ...btnPrimary, alignSelf: "flex-start" }}
                          onClick={() => { void handleSaveNote(u.id); }}
                          disabled={savingNoteId === u.id}
                        >
                          {savingNoteId === u.id ? "…" : "Enregistrer la note"}
                        </button>
                      </div>

                      {/* Report history */}
                      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                        <p style={{ fontSize: "13px", fontWeight: 700, color: "#1c2857", margin: 0 }}>
                          Historique des signalements ({userHistories[u.id].reports.length})
                        </p>
                        {userHistories[u.id].reports.length === 0 && (
                          <p style={{ fontSize: "13px", color: "#64748b" }}>Aucun signalement reçu.</p>
                        )}
                        {userHistories[u.id].reports.map((r) => (
                          <div key={r.id} style={{ background: "rgba(134,98,175,0.04)", borderRadius: "10px", padding: "10px 14px", borderLeft: r.isComment ? "3px solid #f7c948" : "3px solid rgba(134,98,175,0.25)" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px", flexWrap: "wrap" }}>
                              <span style={{ fontSize: "11px", fontWeight: 700, background: r.isComment ? "rgba(247,201,72,0.2)" : "rgba(134,98,175,0.1)", color: r.isComment ? "#92700a" : "#6b4d91", padding: "1px 8px", borderRadius: "99px" }}>
                                {r.isComment ? "Commentaire" : "Sujet"}
                              </span>
                              <span style={{ fontSize: "12px", color: "#94a3b8" }}>{parseDate(r.createdAt)} · signalé par {r.reporterName}</span>
                            </div>
                            <p style={{ fontSize: "13px", color: "#475569", margin: "0 0 2px", fontStyle: "italic" }}>«&nbsp;{r.contentExcerpt}&nbsp;»</p>
                            {r.reason && <p style={{ fontSize: "12px", color: "#64748b", margin: 0 }}>Raison : {r.reason}</p>}
                            {r.topicUrl && (
                              <a href={r.topicUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: "12px", color: "#8662af", textDecoration: "none", fontWeight: 600 }}>
                                Voir le sujet →
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
