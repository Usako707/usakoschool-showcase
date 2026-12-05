"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useCallback, useEffect, useMemo, useState } from "react";

type AuthMode = "loading" | "guest" | "auth" | "forbidden";
type ForumAttachmentType = "pdf" | "image";
type AuthRole = "teacher" | "parent" | "admin";

type AuthUser = {
  id: string;
  email: string;
  role: AuthRole;
};

type ForumTopicPayload = {
  id: string;
  slug: string;
  title: string;
  description: string;
  attachmentUrl: string | null;
  attachmentFileName: string | null;
  attachmentFileType: ForumAttachmentType | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  author: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
  };
  commentsCount: number;
  reportCount: number;
};

type UploadResult = {
  fileUrl: string;
  fileType: ForumAttachmentType;
  originalName: string;
  code?: string;
  hint?: string;
};

function isTeacherLike(role: AuthRole) {
  return role === "teacher" || role === "admin";
}

function formatServerError(
  response: {
    error?: string;
    message?: string;
    details?: {
      fieldErrors?: Record<string, string[]>;
      formErrors?: string[];
    };
  } | null,
) {
  if (!response) {
    return "Erreur inconnue.";
  }

  if (response.message) {
    return response.message;
  }

  if (response.error) {
    const fields = response.details?.fieldErrors;

    if (fields) {
      const messages = Object.entries(fields)
        .flatMap(([field, entries]) => entries.map((entry) => `${field}: ${entry}`))
        .slice(0, 3);
      if (messages.length > 0) {
        return `${response.error} ${messages.join(" | ")}`;
      }
    }

    if (response.details?.formErrors?.length) {
      return `${response.error} ${response.details.formErrors.join(" | ")}`;
    }

    return response.error;
  }

  return "Erreur serveur.";
}

type ForumCategoryOption = {
  id: string;
  slug: string;
  name: string;
};

const initialNewTopic = {
  title: "",
  description: "",
  attachmentUrl: "",
  attachmentFileName: "",
  categoryId: "",
};

function ForumCreateTopicContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [authMode, setAuthMode] = useState<AuthMode>("loading");
  const [status, setStatus] = useState("Chargement...");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [newTopic, setNewTopic] = useState(initialNewTopic);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [isSubmittingTopic, setIsSubmittingTopic] = useState(false);
  const [hp, setHp] = useState("");
  const [categories, setCategories] = useState<ForumCategoryOption[]>([]);

  const canCreateTopic = useMemo(
    () => authMode === "auth" && isTeacherLike(user?.role ?? "parent"),
    [authMode, user],
  );

  useEffect(() => {
    async function loadContext() {
      try {
        const response = await fetch("/api/auth/me");
        const payload = (await response.json()) as { user: AuthUser | null };

        if (!payload.user) {
          setAuthMode("guest");
          return;
        }

        setUser(payload.user);
        if (payload.user.role === "parent") {
          setAuthMode("forbidden");
          return;
        }

        setAuthMode("auth");
      } catch {
        setAuthMode("guest");
      }
    }

    void loadContext();

    const preselect = searchParams.get("category");
    if (!preselect) {
      router.replace("/forum");
      return;
    }

    fetch("/api/admin/forum/categories")
      .then((r) => r.json())
      .then((data: { categories?: ForumCategoryOption[] }) => {
        const cats = data.categories ?? [];
        setCategories(cats);
        const match = cats.find((c) => c.slug === preselect);
        if (match) {
          setNewTopic((prev) => ({ ...prev, categoryId: match.id }));
        } else {
          router.replace("/forum");
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (authMode === "loading") {
      setStatus("Chargement...");
      return;
    }

    if (authMode === "guest") {
      setStatus("Connecte-toi pour publier une ressource.");
      return;
    }

    if (authMode === "forbidden") {
      setStatus("Le partage et le forum sont réservés aux enseignants vérifiés.");
    } else {
      setStatus("Prépare ta nouvelle ressource.");
    }
  }, [authMode]);

  const resetTopicForm = useCallback(() => {
    setNewTopic(initialNewTopic);
    setAttachmentFile(null);
    setHp("");
  }, []);

  const uploadAttachment = useCallback(async (file: File): Promise<UploadResult | null> => {
    setIsUploadingAttachment(true);

    try {
      const formData = new FormData();
      formData.set("file", file);

      const response = await fetch("/api/teacher/resources/upload", {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json()) as UploadResult & { error?: string };

      if (!response.ok) {
        const details = [payload.error, payload.hint].filter(Boolean).join(" ");
        setStatus(details || "Impossible de téléverser le fichier.");
        return null;
      }

      return payload;
    } catch {
      setStatus("Erreur réseau pendant l'upload.");
      return null;
    } finally {
      setIsUploadingAttachment(false);
    }
  }, []);

  const handleSubmitTopic = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!canCreateTopic) {
      setStatus("Le partage et le forum sont réservés aux enseignants vérifiés.");
      return;
    }

    if (!newTopic.title.trim() || !newTopic.description.trim()) {
      setStatus("Titre et description sont obligatoires.");
      return;
    }

    setIsSubmittingTopic(true);
    setStatus("Publication en cours...");

    try {
      let attachmentUrl = newTopic.attachmentUrl?.trim() || null;
      let attachmentFileName = newTopic.attachmentFileName?.trim() || null;
      let attachmentFileType: ForumAttachmentType | null = null;

      if (attachmentFile) {
        const upload = await uploadAttachment(attachmentFile);

        if (!upload) {
          setIsSubmittingTopic(false);
          return;
        }

        attachmentUrl = upload.fileUrl;
        attachmentFileName = upload.originalName;
        attachmentFileType = upload.fileType;
      }

      const response = await fetch("/api/forum/topics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTopic.title.trim(),
          description: newTopic.description.trim(),
          attachmentUrl,
          attachmentFileName,
          attachmentFileType,
          categoryId: newTopic.categoryId || null,
          hp,
        }),
      });

      const payload = (await response.json()) as {
        topic?: ForumTopicPayload;
        error?: string;
        details?: {
          fieldErrors?: Record<string, string[]>;
          formErrors?: string[];
        };
      };

      if (!response.ok) {
        setStatus(formatServerError(payload));
        return;
      }

      resetTopicForm();
      setStatus("Sujet publié avec succès.");

      if (payload.topic?.slug) {
        const catSlug = (payload.topic as { category?: { slug: string } }).category?.slug;
        router.push(catSlug ? `/forum/${catSlug}/${payload.topic.slug}` : `/forum`);
      }
    } catch {
      setStatus("Erreur réseau pendant la publication.");
    } finally {
      setIsSubmittingTopic(false);
    }
  };

  return (
    <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
      <section
        className="rounded-[24px]"
        style={{
          background:
            "radial-gradient(ellipse at 50% 0%, rgba(134,98,175,0.12) 0%, rgba(255,255,255,0.9) 70%)",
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
          Publier un sujet
        </h1>
        <p style={{ color: "#64748b", fontSize: "14px", margin: 0 }}>
          Ajoute une ressource utile pour les autres enseignants.
        </p>

        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <Link
            href="/forum"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "10px 22px",
              borderRadius: "12px",
              background: "linear-gradient(135deg, #8662af, #5c3d8f)",
              color: "#fff",
              fontWeight: 600,
              fontSize: "14px",
              textDecoration: "none",
              border: "none",
              cursor: "pointer",
            }}
          >
            Retour au forum
          </Link>
          <Link
            href="/"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "10px 22px",
              borderRadius: "12px",
              background: "linear-gradient(135deg, #d4a017, #b8860b)",
              color: "#fff",
              fontWeight: 600,
              fontSize: "14px",
              textDecoration: "none",
              border: "none",
              cursor: "pointer",
            }}
          >
            Retour à l&apos;accueil
          </Link>
        </div>

        {canCreateTopic ? (
          <section
            className="rounded-[16px]"
            style={{
              background: "rgba(255,255,255,0.7)",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
              marginTop: "14px",
            }}
          >
            <h2
              className="font-title font-bold"
              style={{ color: "#1c2857", fontSize: "18px", margin: 0 }}
            >
              Nouvelle publication
            </h2>
            <form
              onSubmit={handleSubmitTopic}
              style={{ display: "flex", flexDirection: "column", gap: "16px" }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <label
                  htmlFor="topic-title"
                  style={{ fontWeight: 600, fontSize: "14px", color: "#1c2857" }}
                >
                  Titre
                </label>
                <input
                  id="topic-title"
                  value={newTopic.title}
                  onChange={(event) =>
                    setNewTopic((prev) => ({
                      ...prev,
                      title: event.target.value,
                    }))
                  }
                  placeholder="Ex : Fiches d'exercices pour CP"
                  required
                  maxLength={180}
                  style={{
                    border: "1px solid rgba(134,98,175,0.2)",
                    borderRadius: "12px",
                    padding: "10px 14px",
                    fontSize: "14px",
                    outline: "none",
                    width: "100%",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <label
                  htmlFor="topic-description"
                  style={{ fontWeight: 600, fontSize: "14px", color: "#1c2857" }}
                >
                  Description complète
                </label>
                <textarea
                  id="topic-description"
                  value={newTopic.description}
                  onChange={(event) =>
                    setNewTopic((prev) => ({
                      ...prev,
                      description: event.target.value,
                    }))
                  }
                  placeholder="Décris précisément la ressource : objectifs, niveau, activités..."
                  required
                  rows={5}
                  maxLength={5000}
                  style={{
                    border: "1px solid rgba(134,98,175,0.2)",
                    borderRadius: "12px",
                    padding: "10px 14px",
                    fontSize: "14px",
                    outline: "none",
                    minHeight: "120px",
                    width: "100%",
                    boxSizing: "border-box",
                    resize: "vertical",
                  }}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <label
                  htmlFor="topic-attachment"
                  style={{ fontWeight: 600, fontSize: "14px", color: "#1c2857" }}
                >
                  Fichier joint (optionnel)
                </label>
                <input
                  id="topic-attachment"
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.gif"
                  onChange={(event) => {
                    const next = event.target.files?.[0] ?? null;
                    setAttachmentFile(next);
                  }}
                  style={{ fontSize: "14px" }}
                />
                {attachmentFile ? (
                  <p style={{ margin: "2px 0 0", color: "#64748b", fontSize: "14px" }}>
                    Fichier à joindre : {attachmentFile.name}
                  </p>
                ) : null}
              </div>

              <label
                style={{ position: "absolute", left: -9999, top: "auto" }}
                htmlFor="forum-hp"
                aria-hidden="true"
              >
                Champ anti-bot
              </label>
              <input
                id="forum-hp"
                value={hp}
                onChange={(event) => setHp(event.target.value)}
                autoComplete="off"
                style={{ position: "absolute", left: -9999, top: "auto", opacity: 0 }}
                tabIndex={-1}
              />

              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <button
                  type="submit"
                  disabled={isSubmittingTopic || isUploadingAttachment}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "10px 22px",
                    borderRadius: "12px",
                    background: "linear-gradient(135deg, #8662af, #5c3d8f)",
                    color: "#fff",
                    fontWeight: 600,
                    fontSize: "14px",
                    border: "none",
                    cursor: isSubmittingTopic || isUploadingAttachment ? "not-allowed" : "pointer",
                    opacity: isSubmittingTopic || isUploadingAttachment ? 0.6 : 1,
                  }}
                >
                  {isSubmittingTopic || isUploadingAttachment ? "Publication..." : "Publier"}
                </button>
                <button
                  type="button"
                  onClick={resetTopicForm}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "10px 22px",
                    borderRadius: "12px",
                    background: "linear-gradient(135deg, #d4a017, #b8860b)",
                    color: "#fff",
                    fontWeight: 600,
                    fontSize: "14px",
                    border: "none",
                    cursor: "pointer",
                  }}
                >
                  Annuler
                </button>
              </div>
            </form>
          </section>
        ) : null}

        <p style={{ marginTop: "12px", color: "#64748b", fontSize: "14px", margin: 0 }}>{status}</p>
      </section>
    </main>
  );
}

// useSearchParams() force le rendu cote client. Sans cette frontiere Suspense,
// `next build` echoue au prerendu de /forum/new, alors que `next dev` l'accepte
// sans rien dire. Retire par une synchronisation le 05/10/2026, remis le jour meme.
export default function ForumCreateTopicPage() {
  return (
    <Suspense fallback={null}>
      <ForumCreateTopicContent />
    </Suspense>
  );
}
