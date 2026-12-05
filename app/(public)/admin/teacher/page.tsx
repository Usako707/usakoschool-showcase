"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

type AuthMode = "loading" | "guest" | "forbidden" | "auth";

type PackSubject = {
  id: number;
  name: string;
  createdAt: string;
};

export default function AdminTeacherPage() {
  const router = useRouter();
  const [authMode, setAuthMode] = useState<AuthMode>("loading");
  const [subjects, setSubjects] = useState<PackSubject[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [newName, setNewName] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data) => {
        if (!data?.user) {
          setAuthMode("guest");
          router.replace("/teacher/login");
        } else if (data.user.role !== "admin") {
          setAuthMode("forbidden");
        } else {
          setAuthMode("auth");
          void fetchSubjects();
        }
      })
      .catch(() => setAuthMode("guest"));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function fetchSubjects() {
    setIsLoading(true);
    try {
      const res = await fetch("/api/admin/teacher/subjects");
      const data = (await res.json()) as { subjects?: PackSubject[] };
      setSubjects(data.subjects ?? []);
    } finally {
      setIsLoading(false);
    }
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    const name = newName.trim();
    if (!name) return;

    setIsCreating(true);
    setError("");
    setSuccess("");
    try {
      const res = await fetch("/api/admin/teacher/subjects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = (await res.json()) as { subject?: PackSubject; error?: string };

      if (!res.ok) {
        setError(data.error ?? "Erreur lors de la création.");
        return;
      }

      setSubjects((previous) => [...previous, data.subject!].sort((a, b) => a.name.localeCompare(b.name)));
      setNewName("");
      setSuccess(`Matière « ${data.subject!.name} » créée.`);
      setTimeout(() => setSuccess(""), 3000);
    } finally {
      setIsCreating(false);
    }
  }

  async function handleDelete(subject: PackSubject) {
    if (!confirm(`Supprimer la matière « ${subject.name} » ?`)) return;

    setDeletingId(subject.id);
    setError("");
    try {
      const res = await fetch(`/api/admin/teacher/subjects/${subject.id}`, { method: "DELETE" });
      const data = (await res.json()) as { deleted?: boolean; error?: string };

      if (!res.ok) {
        setError(data.error ?? "Erreur lors de la suppression.");
        return;
      }

      setSubjects((previous) => previous.filter((s) => s.id !== subject.id));
    } finally {
      setDeletingId(null);
    }
  }

  if (authMode === "loading") {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}>
        <p style={{ color: "#94a3b8", fontSize: "15px" }}>Chargement…</p>
      </div>
    );
  }

  if (authMode === "guest" || authMode === "forbidden") {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}>
        <p style={{ color: "#c0392b", fontSize: "15px" }}>Accès réservé aux administrateurs.</p>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "4px" }}>
        <Link href="/admin" style={{ color: "#94a3b8", fontSize: "13px", textDecoration: "none" }}>
          ← Admin
        </Link>
      </div>

      <h1 style={{ fontSize: "22px", fontWeight: 700, color: "#1c2857", margin: "8px 0 4px" }}>
        Mon atelier
      </h1>
      <p style={{ color: "#64748b", fontSize: "14px", margin: "0 0 32px" }}>
        Gestion des ressources pédagogiques.
      </p>

      {/* Matières */}
      <div
        style={{
          background: "#fff",
          borderRadius: "16px",
          padding: "24px",
          boxShadow: "0 2px 12px rgba(134,98,175,0.08)",
          border: "1px solid rgba(134,98,175,0.12)",
        }}
      >
        <h2 style={{ fontSize: "16px", fontWeight: 700, color: "#1c2857", margin: "0 0 4px" }}>
          Matières
        </h2>
        <p style={{ color: "#64748b", fontSize: "13px", margin: "0 0 20px" }}>
          Les matières disponibles lors de la création d&apos;un pack.
        </p>

        {/* Formulaire création */}
        <form onSubmit={(e) => void handleCreate(e)} style={{ display: "flex", gap: "8px", marginBottom: "20px" }}>
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nom de la matière"
            maxLength={120}
            className="w-full rounded-xl border border-slate-200 px-4 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30"
            style={{ color: "#1c2857", flex: 1 }}
          />
          <button
            type="submit"
            disabled={isCreating || !newName.trim()}
            className="rounded-xl text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60"
            style={{ background: "rgba(134,98,175,0.12)", color: "#6b4d91", padding: "8px 18px", whiteSpace: "nowrap" }}
          >
            {isCreating ? "Ajout…" : "Ajouter"}
          </button>
        </form>

        {error && (
          <p style={{ color: "#c0392b", fontSize: "13px", marginBottom: "12px" }}>{error}</p>
        )}
        {success && (
          <p style={{ color: "#2d9c7a", fontSize: "13px", marginBottom: "12px" }}>{success}</p>
        )}

        {/* Liste */}
        {isLoading ? (
          <p style={{ color: "#94a3b8", fontSize: "13px" }}>Chargement…</p>
        ) : subjects.length === 0 ? (
          <p style={{ color: "#94a3b8", fontSize: "13px" }}>Aucune matière pour l&apos;instant.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {subjects.map((subject) => (
              <div
                key={subject.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "10px 14px",
                  background: "rgba(134,98,175,0.05)",
                  borderRadius: "10px",
                  border: "1px solid rgba(134,98,175,0.1)",
                }}
              >
                <span style={{ fontSize: "14px", color: "#1c2857", fontWeight: 500 }}>
                  {subject.name}
                </span>
                <button
                  type="button"
                  disabled={deletingId === subject.id}
                  onClick={() => void handleDelete(subject)}
                  style={{
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    color: "#94a3b8",
                    fontSize: "13px",
                    padding: "2px 6px",
                    borderRadius: "6px",
                    transition: "color 0.15s",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.color = "#c0392b")}
                  onMouseLeave={(e) => (e.currentTarget.style.color = "#94a3b8")}
                >
                  {deletingId === subject.id ? "…" : "Supprimer"}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
