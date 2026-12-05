"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type ForumCategory = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  topicsCount: number;
};

export default function ForumPage() {
  const [categories, setCategories] = useState<ForumCategory[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetch("/api/admin/forum/categories")
      .then((r) => r.json())
      .then((data: { categories?: ForumCategory[] }) => {
        setCategories(data.categories ?? []);
      })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, []);

  return (
    <main className="w-full max-w-screen-2xl mx-auto" style={{ padding: "32px 16px" }}>
      <section
        className="rounded-[24px]"
        style={{
          background:
            "radial-gradient(ellipse at 50% 0%, rgba(134,98,175,0.12) 0%, rgba(255,255,255,0.95) 70%)",
          backdropFilter: "blur(8px)",
          padding: "40px 32px",
          display: "flex",
          flexDirection: "column",
          gap: "24px",
        }}
      >
        <h1
          className="font-title font-bold"
          style={{ color: "#1c2857", fontSize: "24px", margin: 0 }}
        >
          Forum
        </h1>
        <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
          Partage de ressources pédagogiques entre enseignants. Choisis une catégorie pour parcourir
          les sujets.
        </p>
      </section>

      {/* Categories grid */}
      <section style={{ marginTop: "20px", display: "flex", flexDirection: "column", gap: "12px" }}>
        {isLoading && <p className="forum-empty-state">Chargement…</p>}

        {!isLoading && categories.length === 0 && (
          <p className="forum-empty-state">Aucune catégorie pour le moment.</p>
        )}

        {categories.map((cat) => (
          <Link
            key={cat.id}
            href={`/forum/${cat.slug}`}
            style={{ textDecoration: "none", color: "inherit" }}
          >
            <article
              className="rounded-[16px]"
              style={{
                background: "rgba(255,255,255,0.85)",
                backdropFilter: "blur(4px)",
                border: "1px solid rgba(134,98,175,0.1)",
                boxShadow: "0 2px 12px rgba(29,47,106,0.06)",
                padding: "24px 28px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "16px",
                transition: "box-shadow 0.15s, border-color 0.15s",
                cursor: "pointer",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <h2
                  className="font-title font-semibold"
                  style={{ color: "#1c2857", fontSize: "17px", margin: 0 }}
                >
                  {cat.name}
                </h2>
                {cat.description && (
                  <p style={{ color: "#64748b", fontSize: "13px", margin: 0 }}>{cat.description}</p>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "12px", flexShrink: 0 }}>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    padding: "4px 12px",
                    borderRadius: "99px",
                    fontSize: "12px",
                    fontWeight: 600,
                    background: "rgba(134,98,175,0.08)",
                    color: "#6b4d91",
                  }}
                >
                  {cat.topicsCount} sujet{cat.topicsCount !== 1 ? "s" : ""}
                </span>
                <span
                  aria-hidden="true"
                  style={{ color: "#8662af", fontWeight: "bold", fontSize: "18px" }}
                >
                  →
                </span>
              </div>
            </article>
          </Link>
        ))}
      </section>
    </main>
  );
}
