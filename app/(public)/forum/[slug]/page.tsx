"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";

type AuthMode = "loading" | "guest" | "auth" | "forbidden";
type AuthRole = "teacher" | "parent" | "admin";

type AuthUser = {
  id: string;
  email: string;
  role: AuthRole;
};

type ForumTopic = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  createdAt: string;
  commentsCount: number;
  likesCount: number;
  isLikedByCurrentUser: boolean;
  author: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
  };
};

type ForumCategory = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
};

function parseDate(value: string) {
  return new Date(value).toLocaleDateString("fr-FR", {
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

function isTeacherLike(role: AuthRole) {
  return role === "teacher" || role === "admin";
}

const PAGE_SIZE = 25;

export default function ForumCategoryPage() {
  const params = useParams<{ slug?: string }>();
  const categorySlug = useMemo(() => decodeURIComponent((params.slug ?? "").trim()), [params.slug]);

  const [authMode, setAuthMode] = useState<AuthMode>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [category, setCategory] = useState<ForumCategory | null>(null);
  const [topics, setTopics] = useState<ForumTopic[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const canCreateTopic = useMemo(() => authMode === "auth" && isTeacherLike(user?.role ?? "parent"), [authMode, user]);

  const loadTopics = useCallback(async (q?: string, targetPage = 1) => {
    setIsLoading(true);
    try {
      const p = new URLSearchParams({ categorySlug, limit: String(PAGE_SIZE), skip: String((targetPage - 1) * PAGE_SIZE) });
      if (q?.trim()) p.set("q", q.trim());
      const res = await fetch(`/api/forum/topics?${p.toString()}`);
      const data = (await res.json()) as { topics?: ForumTopic[]; total?: number; error?: string };
      if (!res.ok) { setStatus(data.error ?? "Erreur."); setTopics([]); setTotal(0); return; }
      setTopics(data.topics ?? []);
      setTotal(data.total ?? 0);
      setStatus("");
    } catch {
      setStatus("Erreur réseau.");
      setTopics([]);
      setTotal(0);
    } finally {
      setIsLoading(false);
    }
  }, [categorySlug]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data: { user: AuthUser | null }) => {
        if (!data.user) { setAuthMode("guest"); return; }
        setUser(data.user);
        setAuthMode(data.user.role === "parent" ? "forbidden" : "auth");
      })
      .catch(() => setAuthMode("guest"));

    fetch("/api/admin/forum/categories")
      .then((r) => r.json())
      .then((data: { categories?: ForumCategory[] }) => {
        const found = (data.categories ?? []).find((c) => c.slug === categorySlug);
        setCategory(found ?? null);
      })
      .catch(() => {});

    void loadTopics();
  }, [categorySlug, loadTopics]);

  if (!category && !isLoading) {
    return (
      <main className="w-full max-w-screen-2xl mx-auto" style={{ padding: "32px 16px" }}>
        <section
          className="rounded-[24px]"
          style={{
            background: "radial-gradient(ellipse at 50% 0%, rgba(134,98,175,0.12) 0%, rgba(255,255,255,0.95) 70%)",
            backdropFilter: "blur(8px)",
            padding: "40px 32px",
            display: "flex",
            flexDirection: "column",
            gap: "16px",
          }}
        >
          <p style={{ color: "#64748b", fontSize: "15px" }}>Catégorie introuvable.</p>
          <Link
            href="/forum"
            className="font-bold rounded-xl text-sm text-white cursor-pointer transition-colors"
            style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "10px 20px", border: "none", textDecoration: "none", alignSelf: "flex-start" }}
          >
            Retour au forum
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="w-full max-w-screen-2xl mx-auto" style={{ padding: "32px 16px" }}>
      <section
        className="rounded-[24px]"
        style={{
          background: "radial-gradient(ellipse at 50% 0%, rgba(134,98,175,0.12) 0%, rgba(255,255,255,0.95) 70%)",
          backdropFilter: "blur(8px)",
          padding: "40px 32px",
          display: "flex",
          flexDirection: "column",
          gap: "20px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", color: "#94a3b8" }}>
          <Link href="/forum" style={{ color: "#8662af", textDecoration: "none", fontWeight: 600 }}>Forum</Link>
          <span>›</span>
          <span style={{ color: "#1c2857", fontWeight: 600 }}>{category?.name ?? "…"}</span>
        </div>

        <h1 className="font-title font-bold" style={{ color: "#1c2857", fontSize: "24px", margin: 0 }}>
          {category?.name ?? "Chargement…"}
        </h1>
        {category?.description && (
          <p style={{ color: "#64748b", fontSize: "14px", margin: 0 }}>{category.description}</p>
        )}

        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
          <Link
            href="/forum"
            className="font-bold rounded-xl text-sm text-white cursor-pointer transition-colors"
            style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "10px 20px", border: "none", textDecoration: "none" }}
          >
            Retour au forum
          </Link>
          {canCreateTopic && (
            <Link
              href={`/forum/new?category=${categorySlug}`}
              className="font-bold rounded-xl text-sm cursor-pointer transition-colors"
              style={{ background: "#f7c948", color: "#1c2857", padding: "10px 20px", border: "none", textDecoration: "none" }}
            >
              Publier un sujet
            </Link>
          )}
        </div>

        <form
          onSubmit={(e: FormEvent) => { e.preventDefault(); setPage(1); void loadTopics(search, 1); }}
          style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}
        >
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher dans cette catégorie…"
            style={{
              flex: "1 1 200px",
              border: "1px solid rgba(134,98,175,0.2)",
              borderRadius: "12px",
              padding: "10px 14px",
              fontSize: "14px",
              color: "#1c2857",
              background: "rgba(255,255,255,0.9)",
              outline: "none",
            }}
          />
          <button
            type="submit"
            className="font-bold rounded-xl text-sm text-white cursor-pointer transition-colors"
            style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "10px 20px", border: "none" }}
            disabled={isLoading}
          >
            Rechercher
          </button>
        </form>

        {status && <p style={{ fontSize: "13px", color: "#c0392b" }}>{status}</p>}
        {isLoading && <p style={{ color: "#94a3b8", fontSize: "14px" }}>Chargement…</p>}
      </section>

      <section style={{ marginTop: "14px", display: "flex", flexDirection: "column", gap: "12px" }}>
        {!isLoading && topics.length === 0 && (
          <p className="forum-empty-state">Aucun sujet dans cette catégorie.</p>
        )}

        {topics.map((topic) => {
          const authorName = resolveAuthorName(topic.author);
          return (
            <Link
              key={topic.id}
              href={`/forum/${categorySlug}/${topic.slug}`}
              style={{ textDecoration: "none", color: "inherit" }}
            >
              <article
                className="rounded-[16px]"
                style={{
                  background: "rgba(255,255,255,0.7)",
                  backdropFilter: "blur(4px)",
                  padding: "20px 24px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                  transition: "box-shadow 0.15s",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <h3 className="font-title font-semibold" style={{ color: "#1c2857", fontSize: "16px", margin: 0 }}>
                    {topic.title}
                  </h3>
                  <span aria-hidden="true" style={{ color: "#8662af", fontWeight: "bold" }}>→</span>
                </div>
                <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
                  {authorName} · {parseDate(topic.createdAt)}
                </p>
                <p className="text-sm" style={{ color: "#475569", margin: 0 }}>{topic.excerpt}</p>
                <div style={{ display: "flex", gap: "16px", fontSize: "12px", color: "#94a3b8" }}>
                  <span>{topic.commentsCount} commentaire{topic.commentsCount !== 1 ? "s" : ""}</span>
                  <span>{topic.likesCount} like{topic.likesCount !== 1 ? "s" : ""}</span>
                </div>
              </article>
            </Link>
          );
        })}

        {total > PAGE_SIZE && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "12px", padding: "8px 0" }}>
            <button
              type="button"
              onClick={() => {
                const prev = Math.max(1, page - 1);
                setPage(prev);
                void loadTopics(search, prev);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              disabled={page <= 1 || isLoading}
              style={{
                background: page <= 1 ? "rgba(100,116,139,0.08)" : "linear-gradient(135deg, #8662af, #6b4d91)",
                color: page <= 1 ? "#94a3b8" : "#fff",
                border: "none",
                borderRadius: "12px",
                padding: "8px 18px",
                fontSize: "13px",
                fontWeight: 700,
                cursor: page <= 1 ? "default" : "pointer",
              }}
            >
              ← Précédent
            </button>

            <span style={{ fontSize: "13px", color: "#64748b", minWidth: "100px", textAlign: "center" }}>
              Page {page} / {Math.ceil(total / PAGE_SIZE)}
              <span style={{ display: "block", fontSize: "11px", color: "#94a3b8" }}>{total} sujet{total !== 1 ? "s" : ""}</span>
            </span>

            <button
              type="button"
              onClick={() => {
                const next = Math.min(Math.ceil(total / PAGE_SIZE), page + 1);
                setPage(next);
                void loadTopics(search, next);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              disabled={page >= Math.ceil(total / PAGE_SIZE) || isLoading}
              style={{
                background: page >= Math.ceil(total / PAGE_SIZE) ? "rgba(100,116,139,0.08)" : "linear-gradient(135deg, #8662af, #6b4d91)",
                color: page >= Math.ceil(total / PAGE_SIZE) ? "#94a3b8" : "#fff",
                border: "none",
                borderRadius: "12px",
                padding: "8px 18px",
                fontSize: "13px",
                fontWeight: 700,
                cursor: page >= Math.ceil(total / PAGE_SIZE) ? "default" : "pointer",
              }}
            >
              Suivant →
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
