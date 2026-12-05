"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";

type CategoryItem = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  sortOrder: number;
  topicsCount: number;
};

type AuthMode = "loading" | "guest" | "forbidden" | "auth";

export default function AdminForumCategoriesPage() {
  const [authMode, setAuthMode] = useState<AuthMode>("loading");
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [notice, setNotice] = useState("");

  // Create form
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newSortOrder, setNewSortOrder] = useState(0);
  const [isCreating, setIsCreating] = useState(false);

  // Edit
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editSortOrder, setEditSortOrder] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data) => {
        if (!data?.user) setAuthMode("guest");
        else if (data.user.role !== "admin") setAuthMode("forbidden");
        else setAuthMode("auth");
      })
      .catch(() => setAuthMode("guest"));
  }, []);

  const loadCategories = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/admin/forum/categories?adminOnly=true");
      const data = (await res.json()) as { categories?: CategoryItem[]; error?: string };
      if (!res.ok) { setNotice(data.error ?? "Erreur."); return; }
      setCategories(data.categories ?? []);
      setNotice("");
    } catch {
      setNotice("Erreur réseau.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authMode === "auth") void loadCategories();
  }, [authMode, loadCategories]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setIsCreating(true);
    try {
      const res = await fetch("/api/admin/forum/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim(), description: newDescription.trim() || null, sortOrder: newSortOrder }),
      });
      const data = (await res.json()) as { category?: CategoryItem; error?: string };
      if (!res.ok) { setNotice(data.error ?? "Erreur."); return; }
      setNewName("");
      setNewDescription("");
      setNewSortOrder(0);
      setNotice("Catégorie créée.");
      await loadCategories();
    } catch {
      setNotice("Erreur réseau.");
    } finally {
      setIsCreating(false);
    }
  };

  const startEdit = (cat: CategoryItem) => {
    setEditingId(cat.id);
    setEditName(cat.name);
    setEditDescription(cat.description ?? "");
    setEditSortOrder(cat.sortOrder);
  };

  const cancelEdit = () => {
    setEditingId(null);
  };

  const handleSaveEdit = async () => {
    if (!editingId || !editName.trim()) return;
    setIsSaving(true);
    try {
      const res = await fetch("/api/admin/forum/categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: editingId, name: editName.trim(), description: editDescription.trim() || null, sortOrder: editSortOrder }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) { setNotice(data.error ?? "Erreur."); return; }
      setEditingId(null);
      setNotice("Catégorie modifiée.");
      await loadCategories();
    } catch {
      setNotice("Erreur réseau.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`Supprimer la catégorie "${name}" ? Les sujets ne seront pas supprimés, juste décatégorisés.`)) return;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/admin/forum/categories?id=${id}`, { method: "DELETE" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) { setNotice(data.error ?? "Erreur."); return; }
      setNotice("Catégorie supprimée.");
      await loadCategories();
    } catch {
      setNotice("Erreur réseau.");
    } finally {
      setDeletingId(null);
    }
  };

  if (authMode !== "auth") {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}>
        <p style={{ color: authMode === "loading" ? "#94a3b8" : "#c0392b", fontSize: "15px" }}>
          {authMode === "loading" ? "Chargement…" : authMode === "guest" ? "Non authentifié." : "Accès réservé aux administrateurs."}
        </p>
      </div>
    );
  }

  const cardStyle: React.CSSProperties = {
    background: "#fff",
    borderRadius: "16px",
    padding: "16px 20px",
    boxShadow: "0 2px 12px rgba(134,98,175,0.08)",
    border: "1px solid rgba(134,98,175,0.1)",
    display: "flex",
    flexDirection: "column",
    gap: "10px",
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

  const pillBase: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    padding: "2px 10px",
    borderRadius: "99px",
    fontSize: "12px",
    fontWeight: 600,
  };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "20px", fontSize: "13px", color: "#94a3b8" }}>
        <Link href="/admin" style={{ color: "#8662af", textDecoration: "none", fontWeight: 600 }}>Administration</Link>
        <span>›</span>
        <Link href="/admin/forum" style={{ color: "#8662af", textDecoration: "none", fontWeight: 600 }}>Forum</Link>
        <span>›</span>
        <span style={{ color: "#1c2857", fontWeight: 600 }}>Catégories</span>
      </div>

      <h1 style={{ fontSize: "22px", fontWeight: 700, color: "#1c2857", margin: "0 0 24px" }}>
        Catégories du forum
      </h1>

      {/* Create form */}
      <form onSubmit={handleCreate} style={{ ...cardStyle, marginBottom: "24px" }}>
        <p style={{ fontWeight: 700, color: "#1c2857", fontSize: "14px", margin: 0 }}>Nouvelle catégorie</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "flex-end" }}>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nom de la catégorie…"
            style={{ ...inputStyle, flex: "1 1 180px" }}
            required
            minLength={2}
            maxLength={120}
          />
          <input
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            placeholder="Description (optionnel)…"
            style={{ ...inputStyle, flex: "1 1 200px" }}
            maxLength={255}
          />
          <input
            type="number"
            value={newSortOrder}
            onChange={(e) => setNewSortOrder(Number(e.target.value))}
            placeholder="Ordre"
            style={{ ...inputStyle, width: "70px" }}
            title="Ordre d'affichage"
          />
          <button type="submit" style={btnPrimary} disabled={isCreating}>
            {isCreating ? "…" : "Créer"}
          </button>
        </div>
      </form>

      {notice && (
        <p style={{ fontSize: "13px", color: notice.includes("Erreur") ? "#c0392b" : "#64748b", marginBottom: "16px" }}>
          {notice}
        </p>
      )}

      {isLoading && <p style={{ color: "#94a3b8", fontSize: "14px" }}>Chargement…</p>}

      {!isLoading && categories.length === 0 && (
        <p style={{ color: "#64748b", fontSize: "14px" }}>Aucune catégorie pour le moment.</p>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        {categories.map((cat) => (
          <div key={cat.id} style={cardStyle}>
            {editingId === cat.id ? (
              <>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "flex-end" }}>
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    style={{ ...inputStyle, flex: "1 1 180px" }}
                    required
                    minLength={2}
                    maxLength={120}
                  />
                  <input
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    placeholder="Description…"
                    style={{ ...inputStyle, flex: "1 1 200px" }}
                    maxLength={255}
                  />
                  <input
                    type="number"
                    value={editSortOrder}
                    onChange={(e) => setEditSortOrder(Number(e.target.value))}
                    style={{ ...inputStyle, width: "70px" }}
                    title="Ordre"
                  />
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button type="button" style={btnPrimary} onClick={handleSaveEdit} disabled={isSaving}>
                    {isSaving ? "…" : "Enregistrer"}
                  </button>
                  <button type="button" style={{ ...btnDanger, background: "transparent", border: "none", color: "#64748b" }} onClick={cancelEdit}>
                    Annuler
                  </button>
                </div>
              </>
            ) : (
              <>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
                  <div>
                    <p style={{ fontWeight: 700, color: "#1c2857", fontSize: "15px", margin: "0 0 2px" }}>
                      {cat.name}
                      <span style={{ ...pillBase, background: "rgba(134,98,175,0.08)", color: "#6b4d91", marginLeft: "8px" }}>
                        {cat.topicsCount} sujet{cat.topicsCount !== 1 ? "s" : ""}
                      </span>
                    </p>
                    {cat.description && (
                      <p style={{ color: "#64748b", fontSize: "13px", margin: 0 }}>{cat.description}</p>
                    )}
                    <p style={{ color: "#94a3b8", fontSize: "11px", margin: "4px 0 0" }}>
                      Slug : {cat.slug} · Ordre : {cat.sortOrder}
                    </p>
                  </div>
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button type="button" style={btnGold} onClick={() => startEdit(cat)}>
                    Modifier
                  </button>
                  <button
                    type="button"
                    style={btnDanger}
                    onClick={() => { void handleDelete(cat.id, cat.name); }}
                    disabled={deletingId === cat.id}
                  >
                    {deletingId === cat.id ? "…" : "Supprimer"}
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
