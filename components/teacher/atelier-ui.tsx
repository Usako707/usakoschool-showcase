import type { CSSProperties, ReactNode } from "react";

import type { SheetAccess } from "@/lib/fiches/access";

export const CURSIVE_FONT = '"Marelle", cursive';

export const atelierCardStyle: CSSProperties = {
  background: "rgba(255,255,255,0.72)",
  border: "1px solid rgba(255,255,255,0.85)",
  boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
  borderRadius: 16,
  padding: 18,
};

export function atelierToggleStyle(selected: boolean): CSSProperties {
  return {
    borderRadius: 999,
    border: selected ? "2px solid #8662af" : "1px solid rgba(134,98,175,0.25)",
    background: selected ? "#8662af" : "#fff",
    color: selected ? "#fff" : "#1c2857",
    fontWeight: 800,
    fontSize: 13,
    padding: "8px 12px",
    cursor: "pointer",
  };
}

export const atelierPrimaryButtonStyle: CSSProperties = {
  border: "none",
  borderRadius: 12,
  background: "linear-gradient(135deg,#8662af,#6b4d91)",
  color: "#fff",
  fontWeight: 800,
  fontSize: 14,
  padding: "10px 16px",
  cursor: "pointer",
};

export const atelierGoldButtonStyle: CSSProperties = {
  border: "none",
  borderRadius: 12,
  background: "#f7c948",
  color: "#1c2857",
  fontWeight: 800,
  fontSize: 14,
  padding: "10px 16px",
  cursor: "pointer",
};

export const atelierFieldStyle: CSSProperties = {
  width: "100%",
  borderRadius: 12,
  border: "1px solid rgba(134,98,175,0.35)",
  background: "#fff",
  color: "#1c2857",
  fontWeight: 700,
  fontSize: 14,
  padding: "8px 12px",
};

export function AccessBadge({ access }: { access: SheetAccess }) {
  const premium = access === "premium";
  return (
    <span
      style={{
        fontSize: 10,
        fontWeight: 800,
        letterSpacing: "0.04em",
        textTransform: "uppercase",
        color: premium ? "#8a5a12" : "#0e603f",
        background: premium ? "rgba(247,201,72,0.45)" : "rgba(99,198,168,0.28)",
        borderRadius: 999,
        padding: "2px 6px",
      }}
    >
      {premium ? "Premium" : "Gratuit"}
    </span>
  );
}

export function PreviewFrame({
  title,
  subtitle,
  instruction,
  nameLabel,
  children,
}: {
  title: string;
  subtitle: string;
  instruction: string;
  nameLabel: string | null;
  children: ReactNode;
}) {
  return (
    <div
      aria-label="Aperçu de la fiche"
      style={{
        background: "#fff",
        color: "#1c2857",
        borderRadius: 16,
        border: "1px solid rgba(28,40,87,0.16)",
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <strong style={{ fontSize: 18 }}>{title}</strong>
        {nameLabel ? <span style={{ fontSize: 13, color: "#475569" }}>{nameLabel}</span> : null}
      </div>
      <p style={{ margin: 0, fontSize: 13, color: "#475569" }}>{subtitle}</p>
      <p style={{ margin: 0, fontSize: 14 }}>{instruction}</p>
      {children}
    </div>
  );
}

export const atelierAddButtonStyle: CSSProperties = {
  border: "1.5px solid #8662af",
  borderRadius: 12,
  background: "#fff",
  color: "#6b4d91",
  fontWeight: 800,
  fontSize: 14,
  padding: "10px 16px",
  cursor: "pointer",
};

export async function loadDataImages(urls: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(urls.filter((url) => url.length > 0))];
  const entries = await Promise.all(
    unique.map(async (url) => {
      try {
        const response = await fetch(url);
        if (!response.ok) return [url, ""] as const;
        const blob = await response.blob();
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("image"));
          reader.readAsDataURL(blob);
        });
        return [url, dataUrl] as const;
      } catch {
        return [url, ""] as const;
      }
    }),
  );
  return Object.fromEntries(entries.filter((entry) => entry[1]));
}

export type ServerFicheTool = "lecture" | "maths_cp" | "vocabulaire" | "gommettes" | "progres";

/** Erreur renvoyée par le serveur avec un message en français prêt à afficher. */
export class ServerPdfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ServerPdfError";
  }
}

const PDF_FALLBACK_MESSAGE = "Le PDF n'a pas pu être préparé. Réessaie dans un instant.";

/**
 * Message à afficher quand le PDF a échoué : le vrai message du serveur (par exemple
 * « Ce modèle est réservé à Premium ») quand il existe, sinon le texte par défaut.
 */
export function pdfErrorMessage(error: unknown): string {
  if (error instanceof ServerPdfError && error.message.trim()) {
    return error.message;
  }
  return PDF_FALLBACK_MESSAGE;
}

/**
 * Demande le PDF au serveur. Le serveur refait la fiche avec le droit Premium réel
 * de la personne connectée et refuse un modèle ou un mode Premium sans abonnement.
 */
export async function fetchServerPdf(
  tool: ServerFicheTool,
  variant: "eleve" | "corrige",
  input: Record<string, unknown>,
): Promise<{ bytes: ArrayBuffer; fileName: string }> {
  const response = await fetch("/api/teacher/fiches/pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool, variant, input }),
  });
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new ServerPdfError(data?.error ?? "Le PDF n'a pas pu être préparé.");
  }
  return {
    bytes: await response.arrayBuffer(),
    fileName: response.headers.get("X-Fiche-Filename") ?? "fiche.pdf",
  };
}

export function savePdf(bytes: ArrayBuffer, fileName: string) {
  const blob = new Blob([bytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
