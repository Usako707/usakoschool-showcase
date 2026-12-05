"use client";

import { useCallback, useEffect, useState } from "react";

import {
  atelierCardStyle,
  atelierFieldStyle,
  atelierPrimaryButtonStyle,
} from "@/components/teacher/atelier-ui";
import {
  duplicateCreationName,
  type CreationConfig,
  type FicheTool,
  type TeacherCreation,
  type TeacherCreationListItem,
} from "@/lib/fiches/creations";

export function MesCreations({
  tool,
  draft,
  activeId,
  onActiveId,
  onOpen,
  intro = "Enregistre cette fiche pour la retrouver plus tard. Elle reste dans ton espace, sans partage.",
}: {
  intro?: string;
  tool: FicheTool;
  draft: CreationConfig;
  activeId: string | null;
  onActiveId: (id: string | null) => void;
  onOpen: (creation: TeacherCreation) => void;
}) {
  const [name, setName] = useState("");
  const [items, setItems] = useState<TeacherCreationListItem[]>([]);
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState(false);
  const [busy, setBusy] = useState(false);

  function show(message: string, isProblem = false) {
    setNotice(message);
    setProblem(isProblem);
  }

  const reload = useCallback(async () => {
    const response = await fetch(`/api/teacher/creations?tool=${tool}`);
    const payload = (await response.json()) as {
      creations?: TeacherCreationListItem[];
      error?: string;
    };
    if (!response.ok || !payload.creations) {
      show(payload.error || "Impossible de charger tes créations.", true);
      return;
    }
    setItems(payload.creations);
  }, [tool]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void reload();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [reload]);

  async function save() {
    setBusy(true);
    show("");
    try {
      const response = await fetch(
        activeId ? `/api/teacher/creations/${activeId}` : "/api/teacher/creations",
        {
          method: activeId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(activeId ? { name, config: draft } : { tool, name, config: draft }),
        },
      );
      const payload = (await response.json()) as { creation?: TeacherCreation; error?: string };
      if (!response.ok || !payload.creation) {
        show(payload.error || "La création n'a pas pu être enregistrée.", true);
        return;
      }
      onActiveId(payload.creation.id);
      setName(payload.creation.name);
      show(activeId ? "Création mise à jour." : "Création enregistrée.");
      await reload();
    } catch {
      show("La création n'a pas pu être enregistrée.", true);
    } finally {
      setBusy(false);
    }
  }

  async function duplicate(item: TeacherCreationListItem) {
    setBusy(true);
    show("");
    try {
      const response = await fetch(`/api/teacher/creations/${item.id}/duplicate`, {
        method: "POST",
      });
      const payload = (await response.json()) as { creation?: TeacherCreation; error?: string };
      if (!response.ok || !payload.creation) {
        show(payload.error || "La création n'a pas pu être dupliquée.", true);
        return;
      }
      onActiveId(payload.creation.id);
      setName(payload.creation.name);
      onOpen(payload.creation);
      show("Copie créée à partir de la version enregistrée.");
      await reload();
    } catch {
      show("La création n'a pas pu être dupliquée.", true);
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: TeacherCreationListItem) {
    if (!window.confirm("Supprimer cette création ?")) {
      return;
    }
    setBusy(true);
    show("");
    try {
      const response = await fetch(`/api/teacher/creations/${item.id}`, { method: "DELETE" });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        show(payload.error || "La création n'a pas pu être supprimée.", true);
        return;
      }
      if (activeId === item.id) {
        onActiveId(null);
      }
      show("Création supprimée.");
      await reload();
    } catch {
      show("La création n'a pas pu être supprimée.", true);
    } finally {
      setBusy(false);
    }
  }

  function openItem(item: TeacherCreationListItem) {
    if (!item.config || item.invalid) {
      show("Cette création ne peut plus être ouverte. Tu peux la supprimer.", true);
      return;
    }
    onActiveId(item.id);
    setName(item.name);
    onOpen({
      id: item.id,
      tool: item.tool,
      name: item.name,
      config: item.config,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    });
    show("Création ouverte.");
  }

  return (
    <section style={atelierCardStyle}>
      <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 6px" }}>
        Mes créations
      </h2>
      <p className="text-xs" style={{ color: "#64748b", margin: "0 0 10px" }}>
        {intro}
      </p>
      <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1c2857" }}>
        Nom de la création
        <input
          aria-label="Nom de la création"
          value={name}
          onChange={(event) => setName(event.target.value)}
          style={{ ...atelierFieldStyle, marginTop: 6 }}
        />
      </label>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
        <button
          type="button"
          disabled={busy}
          onClick={() => void save()}
          style={atelierPrimaryButtonStyle}
        >
          {busy ? "Patiente..." : activeId ? "Mettre à jour" : "Enregistrer"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            onActiveId(null);
            setName((current) => (current ? duplicateCreationName(current) : current));
            show("Le prochain enregistrement crée une nouvelle fiche.");
          }}
          style={textButtonStyle}
        >
          Nouvelle
        </button>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
        {items.length === 0 ? (
          <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
            Aucune création pour l&apos;instant.
          </p>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              style={{
                borderRadius: 12,
                border:
                  item.id === activeId ? "2px solid #8662af" : "1px solid rgba(134,98,175,0.2)",
                background: "#fff",
                padding: "8px 10px",
              }}
            >
              <div style={{ fontWeight: 800, color: "#1c2857", fontSize: 14 }}>{item.name}</div>
              <div style={{ color: "#64748b", fontSize: 12, marginTop: 2 }}>
                {formatDate(item.updatedAt)}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
                <button type="button" onClick={() => openItem(item)} style={textButtonStyle}>
                  Ouvrir
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void duplicate(item)}
                  style={textButtonStyle}
                >
                  Dupliquer
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void remove(item)}
                  style={textButtonStyle}
                >
                  Supprimer
                </button>
              </div>
            </div>
          ))
        )}
      </div>
      <p
        className="text-xs"
        style={{ color: problem ? "#9a3412" : notice ? "#2d9c7a" : "#94a3b8", margin: "10px 0 0" }}
      >
        {notice}
      </p>
    </section>
  );
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

const textButtonStyle = {
  border: "none",
  background: "transparent",
  color: "#6b4d91",
  fontWeight: 800,
  fontSize: 13,
  cursor: "pointer",
  padding: 0,
} as const;
