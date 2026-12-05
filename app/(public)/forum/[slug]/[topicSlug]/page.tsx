"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import AttachmentPreview from "@/components/forum/attachment-preview";
import PostActionsMenu from "@/components/forum/post-actions-menu";

type ForumAttachmentType = "pdf" | "zip" | "image";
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
  description: string;
  hasAttachment: boolean;
  attachmentFileName: string | null;
  attachmentFileType: ForumAttachmentType | null;
  createdAt: string;
  updatedAt: string;
  author: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
    displayName?: string;
  };
  commentsCount: number;
  reportsCount: number;
  likesCount: number;
  isLikedByCurrentUser: boolean;
};

type ForumComment = {
  id: string;
  content: string;
  createdAt: string;
  likesCount: number;
  isLikedByCurrentUser: boolean;
  author: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
    displayName: string;
  };
};

type RouteParams = {
  slug?: string;
  topicSlug?: string;
};

type ReportFeedback = {
  message: string;
  isError: boolean;
};

type ForumApiError = {
  error?: string;
  message?: string;
};

type LikeResponse = {
  liked?: boolean;
  likesCount?: number;
  message?: string;
  error?: string;
};

function parseDate(value: string) {
  return new Date(value).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function resolveDisplayName(author: {
  firstName: string | null;
  lastName: string | null;
  email: string;
  displayName?: string;
}) {
  if (author.displayName) {
    return author.displayName;
  }

  const full = [author.firstName, author.lastName].filter(Boolean).join(" ").trim();
  return full || author.email.split("@")[0] || "Anonyme";
}

function canWriteForum(role: AuthRole | undefined) {
  return role === "teacher" || role === "admin";
}

function canDownloadAttachment(role: AuthRole | undefined) {
  return role === "teacher" || role === "parent" || role === "admin";
}

function formatAttachmentTypeLabel(type: ForumAttachmentType | null) {
  if (type === "zip") {
    return "ZIP";
  }

  if (type === "image") {
    return "Image";
  }

  return "PDF";
}

export default function ForumTopicPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState("Chargement du sujet...");
  const [topic, setTopic] = useState<ForumTopic | null>(null);
  const [comments, setComments] = useState<ForumComment[]>([]);
  const [isLoadingTopic, setIsLoadingTopic] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [isReporting, setIsReporting] = useState(false);
  const [hp, setHp] = useState("");
  const [isReportConfirmOpen, setIsReportConfirmOpen] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<ReportFeedback | null>(null);
  const [isLikingTopic, setIsLikingTopic] = useState(false);
  const [likingCommentId, setLikingCommentId] = useState<string | null>(null);
  const [isDeletingTopic, setIsDeletingTopic] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [highlightedCommentId, setHighlightedCommentId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("");

  const canPost = useMemo(() => canWriteForum(user?.role), [user]);
  const canDownload = useMemo(() => canDownloadAttachment(user?.role), [user]);
  const canCreateTopic = useMemo(() => user?.role === "teacher" || user?.role === "admin", [user]);
  const params = useParams<RouteParams>();
  const categorySlug = useMemo(() => decodeURIComponent((params.slug ?? "").trim()), [params.slug]);
  const slug = useMemo(
    () => decodeURIComponent((params.topicSlug ?? "").trim()),
    [params.topicSlug],
  );

  const loadTopic = useCallback(async () => {
    setIsLoadingTopic(true);

    try {
      const response = await fetch(`/api/forum/topics/${encodeURIComponent(slug)}`);
      const payload = (await response.json()) as {
        topic?: ForumTopic;
        comments?: ForumComment[];
        error?: string;
      };

      if (!response.ok) {
        setStatus(payload.error ?? "Sujet introuvable.");
        setTopic(null);
        setComments([]);
        return;
      }

      const nextTopic = payload.topic
        ? {
            ...payload.topic,
            likesCount: payload.topic.likesCount ?? 0,
            isLikedByCurrentUser: payload.topic.isLikedByCurrentUser ?? false,
          }
        : null;

      setTopic(nextTopic);
      setComments(
        (payload.comments ?? []).map((comment) => ({
          ...comment,
          likesCount: comment.likesCount ?? 0,
          isLikedByCurrentUser: comment.isLikedByCurrentUser ?? false,
        })),
      );
      setStatus("");
    } catch {
      setStatus("Erreur réseau lors du chargement.");
      setTopic(null);
      setComments([]);
    } finally {
      setIsLoadingTopic(false);
    }
  }, [slug]);

  useEffect(() => {
    let isCancelled = false;

    async function loadContext() {
      try {
        const response = await fetch("/api/auth/me");
        const payload = (await response.json()) as { user: AuthUser | null };
        if (isCancelled) {
          return;
        }
        setUser(payload.user);
      } catch {
        // ignore auth errors
      }
    }

    void loadContext();
    void loadTopic();

    return () => {
      isCancelled = true;
    };
  }, [loadTopic]);

  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.startsWith("#comment-")) return;
    const id = hash.slice("#comment-".length);
    if (!id) return;
    setHighlightedCommentId(id);
    const el = document.getElementById(`comment-${id}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [comments]);

  const updateTopicLikeState = useCallback(
    (slugToUpdate: string, nextLike: Pick<LikeResponse, "liked" | "likesCount">) => {
      if (topic?.slug !== slugToUpdate) {
        return;
      }

      setTopic((previous) =>
        previous
          ? {
              ...previous,
              likesCount: nextLike.likesCount ?? previous.likesCount,
              isLikedByCurrentUser: nextLike.liked ?? previous.isLikedByCurrentUser,
            }
          : previous,
      );
    },
    [topic?.slug],
  );

  const handleSubmitComment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!topic) {
      return;
    }

    if (!canPost) {
      setStatus("Connecte-toi pour commenter.");
      return;
    }

    if (!commentText.trim()) {
      setStatus("Le commentaire ne peut pas être vide.");
      return;
    }

    setIsSubmittingComment(true);
    setStatus("Envoi du commentaire...");

    try {
      const response = await fetch(`/api/forum/topics/${encodeURIComponent(topic.slug)}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: commentText.trim(),
          hp,
        }),
      });

      const payload = (await response.json()) as {
        comment?: ForumComment;
        topicSlug?: string;
        error?: string;
      };

      if (!response.ok) {
        setStatus(payload.error ?? "Impossible de poster le commentaire.");
        return;
      }

      const nextComment = payload.comment;
      if (nextComment) {
        const normalizedComment = {
          ...nextComment,
          likesCount: nextComment.likesCount ?? 0,
          isLikedByCurrentUser: nextComment.isLikedByCurrentUser ?? false,
        };

        setComments((previous) => [...previous, normalizedComment]);
        setTopic((previous) =>
          previous
            ? {
                ...previous,
                commentsCount: previous.commentsCount + 1,
              }
            : previous,
        );
        setCommentText("");
        setStatus("Commentaire ajouté.");
      }
    } catch {
      setStatus("Erreur réseau pendant l'envoi.");
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const handleReportTopic = useCallback(async () => {
    if (!topic) {
      return;
    }

    if (!canPost) {
      const message = "Connecte-toi pour signaler un sujet.";
      setStatus(message);
      setReportFeedback({ message, isError: true });
      return;
    }

    setIsReporting(true);
    setStatus("Signalement en cours...");
    setReportFeedback(null);

    try {
      const response = await fetch(`/api/forum/topics/${encodeURIComponent(topic.slug)}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hp,
          reason: reportReason.trim() || undefined,
        }),
      });

      const payload = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) {
        const message = payload.error ?? "Impossible de signaler ce sujet.";
        setStatus(message);
        setReportFeedback({ message, isError: true });
        return;
      }

      setReportReason("");
      await loadTopic();
      const message = payload.message ?? "Le signalement a bien été pris en compte.";
      setStatus(message);
      setReportFeedback({ message, isError: false });
    } catch {
      const message = "Erreur réseau pendant le signalement.";
      setStatus(message);
      setReportFeedback({ message, isError: true });
    } finally {
      setIsReporting(false);
    }
  }, [canPost, hp, loadTopic, topic]);

  const openReportDialog = useCallback(() => {
    if (!topic) {
      return;
    }

    if (!canPost) {
      const message = "Connecte-toi pour signaler ce sujet.";
      setStatus(message);
      setReportFeedback({ message, isError: true });
      return;
    }

    setReportFeedback(null);
    setIsReportConfirmOpen(true);
  }, [canPost, topic]);

  const closeReportDialog = useCallback(() => {
    setIsReportConfirmOpen(false);
    setReportReason("");
  }, []);

  const confirmReportTopic = useCallback(() => {
    void handleReportTopic();
    setIsReportConfirmOpen(false);
  }, [handleReportTopic]);

  const toggleTopicLike = useCallback(async () => {
    if (!topic) {
      return;
    }

    if (!canPost) {
      setStatus("Connecte-toi pour aimer un sujet.");
      return;
    }

    setIsLikingTopic(true);
    try {
      const response = await fetch(`/api/forum/topics/${encodeURIComponent(topic.slug)}/likes`, {
        method: topic.isLikedByCurrentUser ? "DELETE" : "POST",
      });

      const payload = (await response.json()) as LikeResponse & ForumApiError;

      if (!response.ok) {
        setStatus(payload.error ?? "Impossible de mettre à jour ton like.");
        return;
      }

      updateTopicLikeState(topic.slug, {
        liked: payload.liked,
        likesCount: payload.likesCount,
      });
      setStatus(payload.message ?? "Le like a bien été enregistré.");
    } catch {
      setStatus("Erreur réseau pendant l'action.");
    } finally {
      setIsLikingTopic(false);
    }
  }, [canPost, topic, updateTopicLikeState]);

  const toggleCommentLike = useCallback(
    async (commentId: string, currentlyLiked: boolean) => {
      if (!topic) {
        return;
      }

      if (!canPost) {
        setStatus("Connecte-toi pour aimer un commentaire.");
        return;
      }

      if (likingCommentId === commentId) {
        return;
      }

      setLikingCommentId(commentId);

      try {
        const response = await fetch(
          `/api/forum/topics/${encodeURIComponent(topic.slug)}/comments/${encodeURIComponent(commentId)}/likes`,
          {
            method: currentlyLiked ? "DELETE" : "POST",
          },
        );

        const payload = (await response.json()) as LikeResponse & ForumApiError;

        if (!response.ok) {
          setStatus(payload.error ?? "Impossible de mettre à jour le like.");
          return;
        }

        setComments((previous) =>
          previous.map((comment) => {
            if (comment.id !== commentId) {
              return comment;
            }

            return {
              ...comment,
              isLikedByCurrentUser: payload.liked ?? comment.isLikedByCurrentUser,
              likesCount: payload.likesCount ?? comment.likesCount,
            };
          }),
        );

        setStatus(payload.message ?? "Le like a bien été enregistré.");
      } catch {
        setStatus("Erreur réseau pendant l'action.");
      } finally {
        setLikingCommentId(null);
      }
    },
    [canPost, topic, likingCommentId],
  );

  const handleDeleteTopic = useCallback(async () => {
    if (!topic) return;
    if (!window.confirm("Supprimer ce sujet ? Cette action est irréversible.")) return;
    setIsDeletingTopic(true);
    try {
      const response = await fetch(`/api/forum/topics/${encodeURIComponent(topic.slug)}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        setStatus(payload.error ?? "Impossible de supprimer ce sujet.");
        return;
      }
      window.location.href = categorySlug ? `/forum/${categorySlug}` : "/forum";
    } catch {
      setStatus("Erreur réseau pendant la suppression.");
    } finally {
      setIsDeletingTopic(false);
    }
  }, [topic, categorySlug]);

  const handleDeleteComment = useCallback(
    async (commentId: string) => {
      if (!topic) return;
      if (!window.confirm("Supprimer ce commentaire ?")) return;
      setDeletingCommentId(commentId);
      try {
        const response = await fetch(
          `/api/forum/topics/${encodeURIComponent(topic.slug)}/comments/${encodeURIComponent(commentId)}`,
          { method: "DELETE" },
        );
        if (!response.ok) {
          const payload = (await response.json()) as { error?: string };
          setStatus(payload.error ?? "Impossible de supprimer ce commentaire.");
          return;
        }
        setComments((prev) => prev.filter((c) => c.id !== commentId));
        setTopic((prev) =>
          prev ? { ...prev, commentsCount: Math.max(0, prev.commentsCount - 1) } : prev,
        );
      } catch {
        setStatus("Erreur réseau pendant la suppression.");
      } finally {
        setDeletingCommentId(null);
      }
    },
    [topic],
  );

  const handleReportComment = useCallback(
    async (commentId: string) => {
      if (!topic || !canPost) return;
      setStatus("Signalement en cours…");
      try {
        const response = await fetch(
          `/api/forum/topics/${encodeURIComponent(topic.slug)}/comments/${encodeURIComponent(commentId)}/report`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ hp, reason: reportReason.trim() || undefined }),
          },
        );
        const payload = (await response.json()) as { message?: string; error?: string };
        setStatus(payload.message ?? payload.error ?? "");
      } catch {
        setStatus("Erreur réseau pendant le signalement.");
      }
    },
    [topic, canPost, hp],
  );

  const authorName = topic ? resolveDisplayName(topic.author) : "";

  if (isLoadingTopic) {
    return (
      <main className="w-full max-w-screen-2xl mx-auto" style={{ padding: "32px 16px" }}>
        <section
          className="rounded-[24px]"
          style={{
            background:
              "radial-gradient(circle at 14% 10%, rgba(255,255,255,0.55), transparent 32%), linear-gradient(150deg, rgba(249,253,255,0.97), rgba(235,245,255,0.97))",
            backdropFilter: "blur(8px)",
            border: "1px solid rgba(255,255,255,0.6)",
            boxShadow: "0 4px 32px rgba(29,47,106,0.10)",
            padding: "40px 32px",
            display: "flex",
            flexDirection: "column",
            gap: "24px",
          }}
        >
          <p style={{ fontSize: "0.875rem", color: "#64748b" }}>Chargement du sujet...</p>
        </section>
      </main>
    );
  }

  if (!topic) {
    return (
      <main className="w-full max-w-screen-2xl mx-auto" style={{ padding: "32px 16px" }}>
        <section
          className="rounded-[24px]"
          style={{
            background:
              "radial-gradient(circle at 14% 10%, rgba(255,255,255,0.55), transparent 32%), linear-gradient(150deg, rgba(249,253,255,0.97), rgba(235,245,255,0.97))",
            backdropFilter: "blur(8px)",
            border: "1px solid rgba(255,255,255,0.6)",
            boxShadow: "0 4px 32px rgba(29,47,106,0.10)",
            padding: "40px 32px",
            display: "flex",
            flexDirection: "column",
            gap: "24px",
          }}
        >
          <h1 style={{ fontFamily: "var(--font-title)", fontWeight: 700, color: "#1c2857" }}>
            Sujet introuvable
          </h1>
          <p style={{ fontSize: "0.875rem", color: "#64748b" }}>
            Ce lien ne correspond à aucun sujet.
          </p>
          <Link
            href={categorySlug ? `/forum/${categorySlug}` : "/forum"}
            className="font-bold rounded-xl text-sm text-white cursor-pointer transition-colors"
            style={{
              display: "inline-block",
              background: "linear-gradient(135deg, #6366f1, #8b5cf6)",
              padding: "10px 20px",
              textDecoration: "none",
            }}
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
          background:
            "radial-gradient(circle at 14% 10%, rgba(255,255,255,0.55), transparent 32%), linear-gradient(150deg, rgba(249,253,255,0.97), rgba(235,245,255,0.97))",
          backdropFilter: "blur(8px)",
          border: "1px solid rgba(255,255,255,0.6)",
          boxShadow: "0 4px 32px rgba(29,47,106,0.10)",
          padding: "40px 32px",
          display: "flex",
          flexDirection: "column",
          gap: "24px",
        }}
      >
        <h1
          style={{ fontFamily: "var(--font-title)", fontWeight: 700, color: "#1c2857", margin: 0 }}
        >
          {topic.title}
        </h1>
        <p style={{ fontSize: "0.875rem", color: "#64748b", margin: 0 }}>
          Par {authorName} · Publié le {parseDate(topic.createdAt)}
        </p>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
          <Link
            href={categorySlug ? `/forum/${categorySlug}` : "/forum"}
            className="font-bold rounded-xl text-sm text-white cursor-pointer transition-colors"
            style={{
              background: "linear-gradient(135deg, #6366f1, #8b5cf6)",
              padding: "10px 20px",
              textDecoration: "none",
            }}
          >
            Retour au forum
          </Link>
          <button
            type="button"
            className="font-bold rounded-xl text-sm cursor-pointer transition-colors"
            style={{
              background: "#f7c948",
              color: "#1c2857",
              padding: "10px 20px",
              border: "none",
            }}
            onClick={toggleTopicLike}
            disabled={isLikingTopic || !canPost}
          >
            {isLikingTopic
              ? "Chargement..."
              : topic.isLikedByCurrentUser
                ? `Retirer mon like (${topic.likesCount})`
                : `Aimer (${topic.likesCount})`}
          </button>
          {topic.hasAttachment && canDownload ? (
            <a
              href={`/api/forum/topics/${encodeURIComponent(topic.slug)}/download`}
              className="font-bold rounded-xl text-sm cursor-pointer transition-colors"
              style={{
                background: "#f7c948",
                color: "#1c2857",
                padding: "10px 20px",
                textDecoration: "none",
              }}
              download={topic.attachmentFileName ?? undefined}
              aria-label="Télécharger la ressource attachée au sujet"
            >
              Télécharger{" "}
              {topic.attachmentFileName
                ? `(${topic.attachmentFileName})`
                : formatAttachmentTypeLabel(topic.attachmentFileType)}
            </a>
          ) : null}
          {topic.hasAttachment && !canDownload ? (
            <span style={{ fontSize: "0.875rem", color: "#64748b" }}>
              Connecte-toi pour télécharger le fichier joint.
            </span>
          ) : null}
          <PostActionsMenu
            onReport={canPost && user?.id !== topic.author.id ? openReportDialog : undefined}
            onDelete={
              user?.role === "admin" || user?.id === topic.author.id ? handleDeleteTopic : undefined
            }
            isDeleting={isDeletingTopic}
          />
        </div>

        {reportFeedback ? (
          <p
            style={{
              fontSize: "0.875rem",
              color: reportFeedback.isError ? "#dc2626" : "#16a34a",
              marginTop: 8,
              marginBottom: 4,
            }}
          >
            {reportFeedback.message}
          </p>
        ) : null}

        {topic.hasAttachment && canDownload ? (
          <article
            className="rounded-[16px]"
            style={{ background: "rgba(255,255,255,0.7)", padding: "20px 18px" }}
          >
            <h2
              style={{
                fontFamily: "var(--font-title)",
                fontWeight: 700,
                color: "#1c2857",
                fontSize: "1.05rem",
                margin: "0 0 12px 0",
              }}
            >
              Fichier joint
            </h2>
            <AttachmentPreview
              topicSlug={topic.slug}
              fileType={topic.attachmentFileType}
              fileName={topic.attachmentFileName}
            />
          </article>
        ) : null}

        <article
          className="rounded-[16px]"
          style={{ background: "rgba(255,255,255,0.7)", padding: "20px 18px", marginTop: 12 }}
        >
          <h2
            style={{
              fontFamily: "var(--font-title)",
              fontWeight: 700,
              color: "#1c2857",
              fontSize: "1.05rem",
              margin: "0 0 8px 0",
            }}
          >
            Description de la ressource ({topic.likesCount} like{topic.likesCount > 1 ? "s" : ""})
          </h2>
          <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{topic.description}</p>
        </article>

        <section style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: "12px" }}>
          <h2
            style={{
              fontFamily: "var(--font-title)",
              fontWeight: 700,
              color: "#1c2857",
              fontSize: "1.05rem",
              margin: 0,
            }}
          >
            Commentaires ({comments.length})
          </h2>
          {comments.length === 0 ? (
            <p style={{ fontSize: "0.875rem", color: "#64748b", margin: 0 }}>
              Aucun commentaire pour l&apos;instant.
            </p>
          ) : null}
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {comments.map((comment) => {
              const isHighlighted = highlightedCommentId === comment.id;
              return (
                <article
                  key={comment.id}
                  id={`comment-${comment.id}`}
                  className="rounded-[16px]"
                  style={{
                    background: isHighlighted ? "rgba(247,201,72,0.15)" : "rgba(255,255,255,0.7)",
                    padding: "20px 18px",
                    border: isHighlighted ? "2px solid #f7c948" : "2px solid transparent",
                    scrollMarginTop: "80px",
                    transition: "background 0.3s, border-color 0.3s",
                  }}
                >
                  <p style={{ fontSize: "0.875rem", color: "#64748b", margin: "0 0 6px 0" }}>
                    {isHighlighted && (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          background: "rgba(242,139,130,0.15)",
                          color: "#c0392b",
                          borderRadius: "99px",
                          padding: "1px 8px",
                          fontSize: "11px",
                          fontWeight: 700,
                          marginRight: "8px",
                        }}
                      >
                        ⚑ Signalé
                      </span>
                    )}
                    {comment.author.displayName} · {parseDate(comment.createdAt)}
                  </p>
                  <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{comment.content}</p>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "10px",
                      marginTop: 8,
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <button
                      type="button"
                      className="font-bold rounded-xl text-sm cursor-pointer transition-colors"
                      style={{
                        background: "#f7c948",
                        color: "#1c2857",
                        padding: "8px 16px",
                        border: "none",
                      }}
                      onClick={() => {
                        void toggleCommentLike(comment.id, comment.isLikedByCurrentUser);
                      }}
                      disabled={!canPost || likingCommentId === comment.id}
                    >
                      {likingCommentId === comment.id
                        ? "..."
                        : comment.isLikedByCurrentUser
                          ? `Retirer mon like (${comment.likesCount})`
                          : `Aimer (${comment.likesCount})`}
                    </button>
                    <PostActionsMenu
                      onReport={
                        canPost && user?.id !== comment.author.id
                          ? () => {
                              void handleReportComment(comment.id);
                            }
                          : undefined
                      }
                      onDelete={
                        user?.role === "admin" || user?.id === comment.author.id
                          ? () => {
                              void handleDeleteComment(comment.id);
                            }
                          : undefined
                      }
                      isDeleting={deletingCommentId === comment.id}
                    />
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: "12px" }}>
          <h2
            style={{
              fontFamily: "var(--font-title)",
              fontWeight: 700,
              color: "#1c2857",
              fontSize: "1.05rem",
              margin: 0,
            }}
          >
            Ajouter un commentaire
          </h2>
          {user?.role === "parent" ? (
            <p style={{ color: "#64748b", fontSize: "0.95rem", margin: 0 }}>
              Le partage et le forum sont réservés aux enseignants vérifiés.
            </p>
          ) : (
            <form
              onSubmit={handleSubmitComment}
              style={{ display: "flex", flexDirection: "column", gap: "12px" }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <label htmlFor="comment-content" style={{ fontWeight: 600, color: "#1c2857" }}>
                  Ton commentaire
                </label>
                <textarea
                  id="comment-content"
                  style={{
                    width: "100%",
                    padding: "12px",
                    borderRadius: "12px",
                    border: "1px solid rgba(29,47,106,0.18)",
                    fontSize: "0.95rem",
                    resize: "vertical",
                    boxSizing: "border-box",
                  }}
                  value={commentText}
                  onChange={(event) => setCommentText(event.target.value)}
                  rows={4}
                  maxLength={3000}
                  placeholder="Partage un retour, une suggestion ou un message."
                  required
                />
              </div>

              <label
                style={{ position: "absolute", left: -9999, top: "auto" }}
                htmlFor="comment-hp"
                aria-hidden="true"
              >
                Champ anti-bot
              </label>
              <input
                id="comment-hp"
                value={hp}
                onChange={(event) => setHp(event.target.value)}
                autoComplete="off"
                className="honeypot-input"
                tabIndex={-1}
              />

              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                <button
                  type="submit"
                  className="font-bold rounded-xl text-sm text-white cursor-pointer transition-colors"
                  style={{
                    background: "linear-gradient(135deg, #6366f1, #8b5cf6)",
                    padding: "10px 20px",
                    border: "none",
                  }}
                  disabled={isSubmittingComment || !canPost}
                >
                  {isSubmittingComment
                    ? "Envoi..."
                    : canPost
                      ? "Publier le commentaire"
                      : "Connecte-toi pour commenter"}
                </button>
              </div>
            </form>
          )}
        </section>

        {isReportConfirmOpen ? (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="forum-report-title"
            onClick={closeReportDialog}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.45)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 50,
            }}
          >
            <article
              id="forum-report-modal"
              className="rounded-[16px]"
              onClick={(event) => event.stopPropagation()}
              style={{
                background: "#fff",
                padding: "32px 28px",
                maxWidth: 440,
                width: "90%",
                display: "flex",
                flexDirection: "column",
                gap: "16px",
                boxShadow: "0 8px 40px rgba(29,47,106,0.18)",
              }}
            >
              <h2
                id="forum-report-title"
                style={{
                  fontFamily: "var(--font-title)",
                  fontWeight: 700,
                  color: "#1c2857",
                  fontSize: "1.15rem",
                  margin: 0,
                }}
              >
                Confirmer le signalement
              </h2>
              <p style={{ color: "#334155", margin: 0, lineHeight: 1.55 }}>
                Veux-tu signaler le sujet &quot;{topic.title}&quot; ?
              </p>
              <textarea
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Raison du signalement (optionnel)…"
                maxLength={280}
                rows={3}
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  borderRadius: "12px",
                  border: "1px solid rgba(134,98,175,0.25)",
                  fontSize: "13px",
                  resize: "vertical",
                  boxSizing: "border-box",
                  color: "#1c2857",
                  outline: "none",
                }}
              />
              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                <button
                  type="button"
                  className="font-bold rounded-xl text-sm cursor-pointer transition-colors"
                  style={{
                    background: "#f7c948",
                    color: "#1c2857",
                    padding: "10px 20px",
                    border: "none",
                  }}
                  onClick={closeReportDialog}
                >
                  Annuler
                </button>
                <button
                  type="button"
                  className="font-bold rounded-xl text-sm text-white cursor-pointer transition-colors"
                  style={{
                    background: "linear-gradient(135deg, #ef4444, #dc2626)",
                    padding: "10px 20px",
                    border: "none",
                  }}
                  onClick={confirmReportTopic}
                  disabled={isReporting}
                >
                  {isReporting ? "Signalement..." : "Confirmer"}
                </button>
              </div>
            </article>
          </div>
        ) : null}

        {reportFeedback ? null : (
          <p
            style={{
              fontSize: "0.875rem",
              color:
                status.includes("Erreur") || status.includes("Impossible")
                  ? "#dc2626"
                  : status
                    ? "#16a34a"
                    : "#64748b",
              marginTop: 8,
            }}
          >
            {status}
          </p>
        )}
      </section>
    </main>
  );
}
