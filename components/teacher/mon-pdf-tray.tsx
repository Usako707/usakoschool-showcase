"use client";

import { useState, type CSSProperties } from "react";

import {
  atelierAddButtonStyle,
  atelierCardStyle,
  atelierGoldButtonStyle,
  savePdf,
} from "@/components/teacher/atelier-ui";
import {
  addGeneratedFicheToMonPdf,
  clearMonPdf,
  moveMonPdfFiche,
  removeMonPdfFiche,
  useMonPdfItems,
} from "@/lib/fiches/mon-pdf-store";
import {
  mergeMonPdf,
  MON_PDF_FILE_NAME,
  monPdfVariantLabel,
  totalMonPdfPages,
  type MonPdfAtelier,
  type MonPdfVariant,
} from "@/lib/fiches/mon-pdf";

const toggleStyle: CSSProperties = {
  borderRadius: 999,
  border: "1.5px solid #8662af",
  background: "#fff",
  color: "#6b4d91",
  fontWeight: 800,
  fontSize: 13,
  padding: "8px 14px",
  cursor: "pointer",
  whiteSpace: "nowrap",
};

const smallButtonStyle: CSSProperties = {
  border: "1px solid rgba(134,98,175,0.35)",
  borderRadius: 10,
  background: "#fff",
  color: "#6b4d91",
  fontWeight: 700,
  fontSize: 12,
  padding: "6px 10px",
  cursor: "pointer",
};

const dangerButtonStyle: CSSProperties = {
  ...smallButtonStyle,
  color: "#9a3412",
  border: "1px solid rgba(154,52,18,0.35)",
};

export function MonPdfTray() {
  const items = useMonPdfItems();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState("");
  const [problem, setProblem] = useState(false);
  const [busy, setBusy] = useState(false);
  const pages = totalMonPdfPages(items);

  async function downloadMerged() {
    if (items.length === 0) {
      setProblem(true);
      setStatus("Ajoute au moins une fiche avant de télécharger.");
      return;
    }
    setBusy(true);
    setStatus("");
    setProblem(false);
    try {
      const bytes = await mergeMonPdf(items);
      const copy = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(copy).set(bytes);
      savePdf(copy, MON_PDF_FILE_NAME);
      setStatus("Ton PDF est prêt.");
    } catch {
      setProblem(true);
      setStatus("Le PDF n'a pas pu être préparé. Réessaie dans un instant.");
    } finally {
      setBusy(false);
    }
  }

  function handleClear() {
    if (items.length === 0) return;
    if (!window.confirm("Vider Mon PDF ?")) return;
    clearMonPdf();
    setProblem(false);
    setStatus("Mon PDF est vide.");
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 10 }}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="mon-pdf-panel"
        onClick={() => setOpen((current) => !current)}
        style={toggleStyle}
      >
        {`Mon PDF (${items.length})`}
      </button>
      {open ? (
        <section
          id="mon-pdf-panel"
          aria-label="Mon PDF"
          style={{
            ...atelierCardStyle,
            width: "min(100%, 420px)",
            maxHeight: 420,
            overflow: "auto",
            padding: 16,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 8,
              alignItems: "center",
              marginBottom: 8,
            }}
          >
            <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: 0 }}>
              Mon PDF
            </h2>
            <button type="button" onClick={() => setOpen(false)} style={smallButtonStyle}>
              Fermer
            </button>
          </div>
          <p className="text-xs" style={{ color: "#64748b", margin: "0 0 10px" }}>
            {items.length === 0
              ? "Ajoute des fiches depuis un atelier, puis télécharge-les en un seul fichier."
              : `${items.length} fiche${items.length > 1 ? "s" : ""}, ${pages} page${pages > 1 ? "s" : ""}. L'ordre de la liste est celui des pages.`}
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {items.map((item, index) => (
              <article
                key={item.id}
                style={{
                  border: "1px solid rgba(134,98,175,0.2)",
                  borderRadius: 12,
                  background: "#fff",
                  padding: "10px 12px",
                }}
              >
                <p className="text-sm font-bold" style={{ color: "#1c2857", margin: 0 }}>
                  {item.title}
                </p>
                <p className="text-xs" style={{ color: "#64748b", margin: "2px 0 8px" }}>
                  {`${monPdfVariantLabel(item.variant)} · ${item.atelierLabel} · ${item.pageCount} page${item.pageCount > 1 ? "s" : ""}`}
                </p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => moveMonPdfFiche(item.id, "up")}
                    style={smallButtonStyle}
                  >
                    Remonter
                  </button>
                  <button
                    type="button"
                    disabled={index === items.length - 1}
                    onClick={() => moveMonPdfFiche(item.id, "down")}
                    style={smallButtonStyle}
                  >
                    Descendre
                  </button>
                  <button
                    type="button"
                    onClick={() => removeMonPdfFiche(item.id)}
                    style={dangerButtonStyle}
                  >
                    Retirer
                  </button>
                </div>
              </article>
            ))}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
            <button
              type="button"
              disabled={busy || items.length === 0}
              onClick={() => void downloadMerged()}
              style={atelierGoldButtonStyle}
            >
              {busy ? "Préparation..." : "Télécharger mon PDF"}
            </button>
            <button
              type="button"
              disabled={busy || items.length === 0}
              onClick={handleClear}
              style={smallButtonStyle}
            >
              Vider
            </button>
          </div>
          <p
            className="text-xs"
            style={{
              color: status ? (problem ? "#9a3412" : "#2d9c7a") : "transparent",
              margin: "8px 0 0",
              minHeight: 16,
            }}
          >
            {status || "\u00a0"}
          </p>
        </section>
      ) : null}
    </div>
  );
}

export function MonPdfAddButtons({
  disabled,
  busy,
  onAdd,
}: {
  disabled: boolean;
  busy: string | null;
  onAdd: (variant: MonPdfVariant) => void;
}) {
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onAdd("eleve")}
        style={atelierAddButtonStyle}
      >
        {busy === "add-eleve" ? "Ajout..." : "Ajouter à mon PDF"}
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onAdd("corrige")}
        style={atelierAddButtonStyle}
      >
        {busy === "add-corrige" ? "Ajout..." : "Ajouter le corrigé à mon PDF"}
      </button>
    </>
  );
}

export async function addAtelierFicheToMonPdf(input: {
  atelier: MonPdfAtelier;
  title: string;
  variant: MonPdfVariant;
  bytes: ArrayBuffer | Uint8Array;
}): Promise<{ ok: boolean; message: string }> {
  const result = await addGeneratedFicheToMonPdf(input);
  return { ok: result.ok, message: result.message };
}
