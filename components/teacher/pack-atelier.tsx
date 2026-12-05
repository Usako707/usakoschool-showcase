"use client";

import Image from "next/image";

import { isCatalogueAssetUrl } from "@/lib/catalogue-assets";
import { resourceThemeLabel } from "@/lib/packs/theme-label";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type Dispatch, type SetStateAction } from "react";

export type AtelierPackStatus = "draft" | "review" | "published" | "archived";
export type AtelierResourceLevel = "Maternelle" | "CP" | "CE1" | "CE2" | "Mixte";
export type AtelierResourceTheme = "Fantasy" | "General";

export type AtelierPackItem = {
  id: string;
  label: string;
  phonetic: string | null;
  hint: string | null;
  sortOrder: number;
  assetCount: number;
  selectedAssetId: string | null;
  selectedImageUrl: string | null;
  selectedImageSource: "upload" | "ai" | null;
  catalogOriginalUrl: string | null;
};

export type AtelierPackDetail = {
  id: string;
  title: string;
  description: string | null;
  level: AtelierResourceLevel;
  subject: string;
  theme: AtelierResourceTheme;
  status: AtelierPackStatus;
  isReadyMade: boolean;
  forkedFrom?: { id: string; title: string } | null;
  createdAt: string;
  updatedAt: string;
  items: AtelierPackItem[];
};

export type AtelierItemDraft = {
  label: string;
  phonetic: string;
  hint: string;
  sortOrder: number;
};

export type AtelierItemImageToast = {
  key: number;
  itemId: string;
  tone: "success" | "warning";
  message: string;
};

export type ItemImageUploadState = {
  itemId: string;
  phase: "upload" | "processing";
  percent: number;
};

export type AtelierPdfParts = {
  cards: boolean;
  memory: boolean;
  loto: boolean;
  familles: boolean;
  relier: boolean;
};

type PackAtelierProps = {
  selectedPack: AtelierPackDetail;
  isLoadingPackDetail: boolean;
  statusLabel: (status: AtelierPackStatus) => string;
  formatShortDate: (value: string) => string;
  onClose: () => void;
  isPackSettingsOpen: boolean;
  setIsPackSettingsOpen: Dispatch<SetStateAction<boolean>>;
  editForm: {
    title: string;
    description: string;
    level: AtelierResourceLevel;
    subject: string;
    theme: AtelierResourceTheme;
    status: AtelierPackStatus;
  };
  setEditForm: Dispatch<
    SetStateAction<{
      title: string;
      description: string;
      level: AtelierResourceLevel;
      subject: string;
      theme: AtelierResourceTheme;
      status: AtelierPackStatus;
    }>
  >;
  subjects: string[];
  levelOptions: AtelierResourceLevel[];
  themeOptions: AtelierResourceTheme[];
  statusOptions: AtelierPackStatus[];
  isSavingPack: boolean;
  isDeletingPack: boolean;
  canDeletePack: boolean;
  onSavePack: () => void;
  onDeletePack: () => void;
  pdfParts: AtelierPdfParts;
  setPdfParts: Dispatch<SetStateAction<AtelierPdfParts>>;
  isDownloadingPdf: boolean;
  isRefreshingPdfPreview: boolean;
  pdfPreviewUrl: string | null;
  selectedPdfPartsCount: number;
  onDownloadPdf: () => void;
  onRefreshPdfPreview: () => void;
  expandedItemId: string | null;
  setExpandedItemId: Dispatch<SetStateAction<string | null>>;
  itemDrafts: Record<string, AtelierItemDraft>;
  setItemDrafts: Dispatch<SetStateAction<Record<string, AtelierItemDraft>>>;
  savingItemId: string | null;
  deletingItemId: string | null;
  uploadingItemImageId: string | null;
  itemImageUpload: ItemImageUploadState | null;
  deletingItemImageId: string | null;
  itemImageToast: AtelierItemImageToast | null;
  dragOverItemId: string | null;
  setDragOverItemId: Dispatch<SetStateAction<string | null>>;
  onSaveItem: (itemId: string) => void;
  onDeleteItem: (itemId: string) => void;
  onPickItemImage: (itemId: string, file: File | null) => void;
  onDeleteItemImage: (itemId: string, assetId: string) => void;
  onAttachGalleryImage: (itemId: string, imageUrl: string) => void;
  onRestoreOriginalImage: (itemId: string) => void;
  attachingGalleryItemId: string | null;
  restoringItemImageId: string | null;
  isAddMotOpen: boolean;
  setIsAddMotOpen: Dispatch<SetStateAction<boolean>>;
  newItemForm: { label: string; phonetic: string; hint: string };
  setNewItemForm: Dispatch<SetStateAction<{ label: string; phonetic: string; hint: string }>>;
  isAddingItem: boolean;
  onAddItem: () => void;
};

const creamCard: CSSProperties = {
  background: "rgba(255, 252, 245, 0.92)",
  border: "1px solid rgba(232, 214, 180, 0.85)",
  boxShadow: "0 2px 12px rgba(29, 47, 106, 0.06)",
};

type GalleryImage = {
  id: string;
  displayLabel: string;
  packKey?: string;
  packTitle: string;
  imageUrl: string;
};

type GalleryPackChip = {
  packKey: string;
  packTitle: string;
  count: number;
};

function galleryChipStyle(active: boolean): CSSProperties {
  return {
    border: "none",
    borderRadius: "999px",
    padding: "6px 12px",
    minHeight: "36px",
    cursor: "pointer",
    fontSize: "12px",
    fontWeight: 700,
    background: active ? "#6b4d91" : "rgba(134,98,175,0.12)",
    color: active ? "#ffffff" : "#6b4d91",
  };
}

const PDF_PARTS = [
  { key: "cards" as const, label: "Cartes" },
  { key: "memory" as const, label: "Memory" },
  { key: "loto" as const, label: "Loto" },
  { key: "familles" as const, label: "Familles" },
];

function statusPillStyle(status: AtelierPackStatus): CSSProperties {
  if (status === "published") return { background: "rgba(99,198,168,0.15)", color: "#2d9c7a" };
  if (status === "review") return { background: "rgba(247,201,72,0.15)", color: "#b8860b" };
  if (status === "draft") return { background: "rgba(134,98,175,0.12)", color: "#6b4d91" };
  return { background: "rgba(242,139,130,0.15)", color: "#c0392b" };
}

export function PackAtelier(props: PackAtelierProps) {
  const {
    selectedPack,
    isLoadingPackDetail,
    statusLabel,
    formatShortDate,
    onClose,
    isPackSettingsOpen,
    setIsPackSettingsOpen,
    editForm,
    setEditForm,
    subjects,
    levelOptions,
    themeOptions,
    statusOptions,
    isSavingPack,
    isDeletingPack,
    canDeletePack,
    onSavePack,
    onDeletePack,
    pdfParts,
    setPdfParts,
    isDownloadingPdf,
    isRefreshingPdfPreview,
    pdfPreviewUrl,
    selectedPdfPartsCount,
    onDownloadPdf,
    onRefreshPdfPreview,
    expandedItemId,
    setExpandedItemId,
    itemDrafts,
    setItemDrafts,
    savingItemId,
    deletingItemId,
    uploadingItemImageId,
    itemImageUpload,
    deletingItemImageId,
    itemImageToast,
    dragOverItemId,
    setDragOverItemId,
    onSaveItem,
    onDeleteItem,
    onPickItemImage,
    onDeleteItemImage,
    onAttachGalleryImage,
    onRestoreOriginalImage,
    attachingGalleryItemId,
    restoringItemImageId,
    isAddMotOpen,
    setIsAddMotOpen,
    newItemForm,
    setNewItemForm,
    isAddingItem,
    onAddItem,
  } = props;

  const pdfPreviewRef = useRef<HTMLDivElement>(null);
  const shouldScrollToPreviewRef = useRef(false);
  const [galleryItemId, setGalleryItemId] = useState<string | null>(null);
  const [galleryImages, setGalleryImages] = useState<GalleryImage[]>([]);
  const [galleryPackKey, setGalleryPackKey] = useState<string>("all");
  const [isLoadingGallery, setIsLoadingGallery] = useState(false);
  const [galleryError, setGalleryError] = useState<string | null>(null);

  const galleryPacks = useMemo<GalleryPackChip[]>(() => {
    const byKey = new Map<string, GalleryPackChip>();
    for (const image of galleryImages) {
      const packKey = image.packKey || image.packTitle;
      const current = byKey.get(packKey);
      if (current) {
        current.count += 1;
        continue;
      }
      byKey.set(packKey, { packKey, packTitle: image.packTitle, count: 1 });
    }
    return [...byKey.values()].sort((a, b) => a.packTitle.localeCompare(b.packTitle, "fr"));
  }, [galleryImages]);

  const visibleGalleryImages = useMemo(() => {
    if (galleryPackKey === "all") return galleryImages;
    return galleryImages.filter((image) => (image.packKey || image.packTitle) === galleryPackKey);
  }, [galleryImages, galleryPackKey]);

  useEffect(() => {
    if (galleryPackKey === "all") return;
    if (galleryPacks.some((pack) => pack.packKey === galleryPackKey)) return;
    setGalleryPackKey("all");
  }, [galleryPackKey, galleryPacks]);

  async function openGallery(itemId: string) {
    setGalleryItemId(itemId);
    setGalleryError(null);
    if (galleryImages.length > 0) return;
    setIsLoadingGallery(true);
    try {
      const response = await fetch("/api/teacher/gallery");
      const payload = (await response.json()) as {
        images?: GalleryImage[];
        error?: string;
      };
      if (!response.ok || !payload.images) {
        setGalleryError(payload.error ?? "Impossible de charger la galerie.");
        return;
      }
      setGalleryImages(payload.images);
    } catch {
      setGalleryError("Erreur réseau pendant le chargement de la galerie.");
    } finally {
      setIsLoadingGallery(false);
    }
  }

  const handleRefreshPdfPreview = () => {
    shouldScrollToPreviewRef.current = true;
    onRefreshPdfPreview();
    // If the panel is already mounted, bring it into view immediately.
    pdfPreviewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  useEffect(() => {
    if (!pdfPreviewUrl || !shouldScrollToPreviewRef.current) return;
    shouldScrollToPreviewRef.current = false;
    // Defer so the panel is in the DOM after first paint when URL appears.
    requestAnimationFrame(() => {
      pdfPreviewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, [pdfPreviewUrl]);

  return (
    <>
    <div className="pack-atelier" style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <div className="pack-atelier-header" style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
        <button
          type="button"
          className="rounded-xl text-sm font-semibold cursor-pointer transition-colors"
          style={{ background: "rgba(134,98,175,0.1)", color: "#6b4d91", padding: "10px 16px", whiteSpace: "nowrap" }}
          onClick={onClose}
        >
          ← Retour
        </button>

        <div style={{ minWidth: 0, flex: "1 1 180px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <h1 className="font-title font-bold text-xl" style={{ color: "#1c2857", margin: 0 }}>
              {selectedPack.title}
            </h1>
            <span className="text-xs font-semibold rounded-full whitespace-nowrap" style={{ padding: "3px 10px", ...statusPillStyle(selectedPack.status) }}>
              {statusLabel(selectedPack.status)}
            </span>
            {selectedPack.isReadyMade ? (
              <span className="text-xs font-semibold rounded-full whitespace-nowrap" style={{ padding: "3px 10px", background: "rgba(99,198,168,0.2)", color: "#2d9c7a" }}>
                Pack pr{"êt"}
              </span>
            ) : null}
          </div>
          <p className="text-xs" style={{ color: "#94a3b8", margin: "2px 0 0" }}>
            {selectedPack.level} · {selectedPack.subject} · Créé le {formatShortDate(selectedPack.createdAt)} · Maj {formatShortDate(selectedPack.updatedAt)}
          </p>
          {selectedPack.isReadyMade ? (
            <p className="text-xs" style={{ color: "#1f7a5c", margin: "6px 0 0", maxWidth: "46rem" }}>
              Ce préfait est le même pour tout le monde. Dès que tu modifies un mot, une image ou les paramètres, ta version est créée dans Mes packs. Le préfait reste inchangé.
            </p>
          ) : selectedPack.forkedFrom ? (
            <p className="text-xs" style={{ color: "#6b4d91", margin: "6px 0 0" }}>
              C&apos;est ta version du préfait « {selectedPack.forkedFrom.title} ». Le catalogue d&apos;origine reste inchangé.
            </p>
          ) : null}
        </div>

        <button
          type="button"
          className="rounded-xl text-sm font-semibold cursor-pointer transition-colors"
          style={{
            background: isPackSettingsOpen ? "rgba(134,98,175,0.18)" : "rgba(255,255,255,0.75)",
            color: "#6b4d91",
            border: "1px solid rgba(134,98,175,0.25)",
            padding: "10px 14px",
            whiteSpace: "nowrap",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
          }}
          aria-expanded={isPackSettingsOpen}
          aria-controls="pack-atelier-settings"
          onClick={() => setIsPackSettingsOpen((previous) => !previous)}
        >
          <span aria-hidden="true">⚙</span>
          Paramètres
        </button>
      </div>

      {isLoadingPackDetail ? (
        <p className="text-sm" style={{ color: "#64748b" }}>
          Chargement du détail du pack...
        </p>
      ) : null}

      {isPackSettingsOpen ? (
        <div id="pack-atelier-settings" className="rounded-[16px]" style={{ ...creamCard, padding: "20px", display: "flex", flexDirection: "column", gap: "14px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
            <h2 className="font-title font-bold text-base" style={{ color: "#1c2857", margin: 0 }}>
              Paramètres du pack
            </h2>
            <button type="button" className="text-sm font-semibold cursor-pointer" style={{ background: "transparent", border: "none", color: "#6b4d91", padding: "4px 8px" }} onClick={() => setIsPackSettingsOpen(false)}>
              Fermer
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label htmlFor="edit-pack-title" className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>Titre</label>
            <input id="edit-pack-title" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors" style={{ color: "#1c2857" }} value={editForm.title} onChange={(event) => setEditForm((previous) => ({ ...previous, title: event.target.value }))} />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label htmlFor="edit-pack-description" className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>Description</label>
            <textarea id="edit-pack-description" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors" style={{ color: "#1c2857" }} rows={3} value={editForm.description} onChange={(event) => setEditForm((previous) => ({ ...previous, description: event.target.value }))} />
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "1 1 120px" }}>
              <label htmlFor="edit-pack-level" className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>Niveau</label>
              <select id="edit-pack-level" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors" style={{ color: "#1c2857" }} value={editForm.level} onChange={(event) => setEditForm((previous) => ({ ...previous, level: event.target.value as AtelierResourceLevel }))}>
                {levelOptions.map((option) => (<option key={option} value={option}>{option}</option>))}
              </select>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "1 1 120px" }}>
              <label htmlFor="edit-pack-subject" className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>Matière</label>
              <select id="edit-pack-subject" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors" style={{ color: "#1c2857" }} value={editForm.subject} onChange={(event) => setEditForm((previous) => ({ ...previous, subject: event.target.value }))}>
                {subjects.length === 0 ? (<option value="" disabled>Aucune matière disponible</option>) : null}
                {subjects.map((subject) => (<option key={subject} value={subject}>{subject}</option>))}
              </select>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "1 1 120px" }}>
              <label htmlFor="edit-pack-theme" className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>Thème</label>
              <select id="edit-pack-theme" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors" style={{ color: "#1c2857" }} value={editForm.theme} onChange={(event) => setEditForm((previous) => ({ ...previous, theme: event.target.value as AtelierResourceTheme }))}>
                {editForm.theme === "Fantasy" ? (
                  <option value="Fantasy" hidden>
                    {resourceThemeLabel("Fantasy")}
                  </option>
                ) : null}
                {themeOptions
                  .filter((option) => option !== "Fantasy")
                  .map((option) => (
                    <option key={option} value={option}>
                      {resourceThemeLabel(option)}
                    </option>
                  ))}
              </select>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "1 1 120px" }}>
              <label htmlFor="edit-pack-status" className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>Statut</label>
              <select id="edit-pack-status" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors" style={{ color: "#1c2857" }} value={editForm.status} onChange={(event) => setEditForm((previous) => ({ ...previous, status: event.target.value as AtelierPackStatus }))}>
                {statusOptions.map((option) => (<option key={option} value={option}>{statusLabel(option)}</option>))}
              </select>
            </div>
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
            <button type="button" className="rounded-xl text-sm font-bold text-white cursor-pointer transition-colors disabled:opacity-60" style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "10px 20px" }} disabled={isSavingPack} onClick={onSavePack}>
              {isSavingPack ? "Enregistrement..." : "Enregistrer le pack"}
            </button>
            {canDeletePack ? (
              <button type="button" className="rounded-xl text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60" style={{ background: "rgba(242,139,130,0.12)", color: "#c0392b", padding: "8px 16px" }} disabled={isDeletingPack} onClick={onDeletePack}>
                {isDeletingPack ? "Suppression..." : "Supprimer le pack"}
              </button>
            ) : (
              <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
                Le préfait ne se supprime pas. Enregistrer crée ta version dans Mes packs.
              </p>
            )}
          </div>
        </div>
      ) : null}

      <div
        className="pack-atelier-print-band rounded-[16px]"
        style={{
          ...creamCard,
          position: "sticky",
          top: "8px",
          zIndex: 20,
          padding: "14px 16px",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          background: "rgba(255, 250, 235, 0.97)",
          border: "1px solid rgba(247, 201, 72, 0.45)",
        }}
      >
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className="rounded-xl text-sm font-bold cursor-pointer transition-colors disabled:opacity-60"
            style={{ background: "#f7c948", color: "#1c2857", padding: "12px 22px", boxShadow: "0 2px 0 rgba(184, 134, 11, 0.35)", whiteSpace: "nowrap" }}
            onClick={onDownloadPdf}
            disabled={isDownloadingPdf || selectedPdfPartsCount === 0}
          >
            {isDownloadingPdf ? `Génération...` : `Générer le PDF`}
          </button>
          <button type="button" className="rounded-xl text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60" style={{ background: "rgba(134,98,175,0.1)", color: "#6b4d91", padding: "10px 16px" }} onClick={handleRefreshPdfPreview} disabled={isRefreshingPdfPreview || selectedPdfPartsCount === 0}>
            {isRefreshingPdfPreview ? "Aperçu..." : pdfPreviewUrl ? "Actualiser l'aperçu" : "Aperçu"}
          </button>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }} role="group" aria-label="Parties du PDF">
          {PDF_PARTS.map((part) => {
            const active = pdfParts[part.key];
            return (
              <button
                key={part.key}
                type="button"
                role="switch"
                aria-checked={active}
                onClick={() => setPdfParts((previous) => ({ ...previous, [part.key]: !previous[part.key] }))}
                className="rounded-xl text-sm font-semibold cursor-pointer transition-colors"
                style={{
                  padding: "8px 14px",
                  minHeight: "40px",
                  border: active ? "1.5px solid #8662af" : "1.5px solid rgba(134,98,175,0.25)",
                  background: active ? "rgba(134,98,175,0.12)" : "rgba(255,255,255,0.7)",
                  color: active ? "#6b4d91" : "#94a3b8",
                }}
              >
                {active ? "✓ " : "○ "}
                {part.label}
              </button>
            );
          })}
        </div>
        <label
          htmlFor="pack-pdf-relier"
          className="text-sm font-semibold cursor-pointer"
          style={{ display: "flex", alignItems: "flex-start", gap: "8px", color: "#1c2857" }}
        >
          <input
            id="pack-pdf-relier"
            type="checkbox"
            checked={pdfParts.relier}
            onChange={(event) =>
              setPdfParts((previous) => ({ ...previous, relier: event.target.checked }))
            }
            style={{ marginTop: "3px" }}
          />
          <span>
            Relier l&apos;image au mot
            <span style={{ display: "block", fontWeight: 500, color: "#64748b", fontSize: "12px" }}>
              Ajoute une fiche à relier et son corrigé, à partir des images du pack.
            </span>
          </span>
        </label>
      </div>

      {pdfPreviewUrl ? (
        <div
          id="pack-atelier-pdf-preview"
          ref={pdfPreviewRef}
          className="rounded-[16px]"
          style={{
            ...creamCard,
            padding: "16px",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            // Keep the sticky Générer / Aperçu band from covering the panel on scroll-into-view.
            scrollMarginTop: "96px",
          }}
        >
          <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8", margin: 0 }}>
            Aperçu PDF
          </p>
          <iframe title="Aperçu PDF du pack" src={pdfPreviewUrl} style={{ width: "100%", height: "480px", borderRadius: "12px", border: "1px solid rgba(134,98,175,0.2)" }} />
        </div>
      ) : null}

      <div className="rounded-[16px]" style={{ ...creamCard, padding: "16px", display: "flex", flexDirection: "column", gap: "12px" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
          <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857", margin: 0 }}>
            Mots ({selectedPack.items.length})
          </h2>
          <p className="text-xs" style={{ color: "#94a3b8", margin: 0 }}>
            {selectedPack.isReadyMade
              ? "Une modification crée ta version. Le préfait reste intact."
              : "Clique un mot pour le modifier"}
          </p>
        </div>

        {selectedPack.items.length === 0 ? (
          <p className="text-sm" style={{ color: "#64748b" }}>
            Aucun mot pour l&apos;instant. Ajoute-en un avec le bouton + Mot.
          </p>
        ) : (
          <div className="pack-atelier-item-list" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {selectedPack.items.map((item) => {
              const draft = itemDrafts[item.id] ?? {
                label: item.label,
                phonetic: item.phonetic ?? "",
                hint: item.hint ?? "",
                sortOrder: item.sortOrder,
              };
              const selectedAssetId = item.selectedAssetId;
              const hasImage = Boolean(selectedAssetId);
              const isExpanded = expandedItemId === item.id;

              return (
                <div
                  key={item.id}
                  className="pack-atelier-item-row rounded-[14px]"
                  style={{
                    background: isExpanded ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.72)",
                    border: isExpanded ? "1.5px solid rgba(134,98,175,0.35)" : "1px solid rgba(232, 214, 180, 0.7)",
                    overflow: "hidden",
                  }}
                >
                  <button
                    type="button"
                    className="pack-atelier-item-summary"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedItemId((previous) => (previous === item.id ? null : item.id))}
                    style={{
                      width: "100%",
                      display: "grid",
                      gridTemplateColumns: "48px minmax(0, 1fr) auto auto",
                      alignItems: "center",
                      gap: "12px",
                      minHeight: "64px",
                      padding: "10px 14px",
                      background: "transparent",
                      border: "none",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <div
                      style={{
                        width: "48px",
                        height: "48px",
                        borderRadius: "10px",
                        overflow: "hidden",
                        background: "rgba(134,98,175,0.08)",
                        border: "1px solid rgba(134,98,175,0.15)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {selectedAssetId ? (
                        <ItemRaster
                          src={itemPreviewSrc(selectedPack.id, item, selectedAssetId)}
                          alt=""
                          width={48}
                          height={48}
                          sizes="48px"
                          style={{ width: "48px", height: "48px", objectFit: "cover", display: "block" }}
                        />
                      ) : (
                        <span style={{ fontSize: "18px", color: "#c4b5d9" }} aria-hidden="true">▢</span>
                      )}
                    </div>

                    <span className="font-semibold text-sm" style={{ color: "#1c2857", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {item.label}
                    </span>

                    <span
                      className="text-xs font-semibold rounded-full whitespace-nowrap"
                      style={{
                        padding: "4px 10px",
                        ...(hasImage
                          ? { background: "rgba(99,198,168,0.18)", color: "#2d9c7a" }
                          : { background: "rgba(242,139,130,0.15)", color: "#c0392b" }),
                      }}
                    >
                      {hasImage ? "Image OK" : "Image manquante"}
                    </span>

                    <span className="text-sm font-semibold" style={{ color: "#6b4d91" }} aria-hidden="true">
                      {isExpanded ? "▴" : "▾"}
                    </span>
                  </button>

                  {isExpanded ? (
                    <div style={{ padding: "0 14px 16px", display: "flex", flexDirection: "column", gap: "14px", borderTop: "1px solid rgba(232, 214, 180, 0.7)" }}>
                      <div style={{ display: "flex", flexDirection: "column", gap: "10px", paddingTop: "14px" }}>
                        {selectedAssetId ? (
                          <div style={{ display: "flex", alignItems: "flex-start", gap: "10px" }}>
                            <div style={{ position: "relative", display: "inline-block" }}>
                              <ItemRaster
                                src={itemPreviewSrc(selectedPack.id, item, selectedAssetId)}
                                alt={`Aperçu ${item.label}`}
                                width={96}
                                height={72}
                                sizes="96px"
                                style={{
                                  width: "96px",
                                  height: "72px",
                                  borderRadius: "8px",
                                  border: "1px solid rgba(134,98,175,0.2)",
                                  display: "block",
                                  objectFit: "cover",
                                }}
                              />
                              <button
                                type="button"
                                className="rounded-full cursor-pointer transition-colors disabled:opacity-60"
                                aria-label="Supprimer l'image sélectionnée"
                                title="Supprimer l'image sélectionnée"
                                disabled={deletingItemImageId === item.id}
                                onClick={() => onDeleteItemImage(item.id, selectedAssetId)}
                                style={{
                                  position: "absolute",
                                  top: "-8px",
                                  right: "-8px",
                                  width: "20px",
                                  height: "20px",
                                  background: "rgba(242,139,130,0.9)",
                                  color: "#fff",
                                  border: "none",
                                  fontSize: "14px",
                                  lineHeight: "1",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                }}
                              >
                                ×
                              </button>
                            </div>
                            <span className="text-xs" style={{ color: "#64748b" }}>Image du mot</span>
                          </div>
                        ) : null}

                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                            <ImageFileDropZone
                              itemId={item.id}
                              busy={uploadingItemImageId === item.id}
                              upload={itemImageUpload?.itemId === item.id ? itemImageUpload : null}
                              dragOver={dragOverItemId === item.id}
                              setDragOverItemId={setDragOverItemId}
                              onPickItemImage={onPickItemImage}
                            />

                            <button
                              type="button"
                              className="rounded-[12px] cursor-pointer transition-colors disabled:opacity-60"
                              style={{
                                flex: "1 1 160px",
                                border: "2px solid rgba(134,98,175,0.28)",
                                background: "rgba(255,252,245,0.95)",
                                padding: "12px",
                                textAlign: "center",
                              }}
                              disabled={attachingGalleryItemId === item.id}
                              onClick={() => void openGallery(item.id)}
                            >
                              <p className="text-sm font-semibold" style={{ color: "#6b4d91" }}>
                                {attachingGalleryItemId === item.id ? "Association..." : "Depuis la galerie"}
                              </p>
                              <p className="text-xs" style={{ color: "#94a3b8", marginTop: "2px" }}>
                                Images catalogue partagées
                              </p>
                            </button>
                          </div>

                          {item.catalogOriginalUrl && item.selectedImageUrl !== item.catalogOriginalUrl ? (
                            <button
                              type="button"
                              className="rounded-xl text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60"
                              style={{
                                alignSelf: "flex-start",
                                background: "rgba(99,198,168,0.14)",
                                color: "#2d9c7a",
                                padding: "8px 14px",
                                border: "1px solid rgba(99,198,168,0.35)",
                              }}
                              disabled={restoringItemImageId === item.id || attachingGalleryItemId === item.id}
                              onClick={() => onRestoreOriginalImage(item.id)}
                            >
                              {restoringItemImageId === item.id
                                ? "Restauration..."
                                : "Remettre l’image d’origine"}
                            </button>
                          ) : null}
                        </div>

                        {itemImageToast?.itemId === item.id ? (
                          <p
                            className="text-xs font-semibold rounded-xl"
                            role="status"
                            aria-live="polite"
                            style={{
                              padding: "8px 14px",
                              ...(itemImageToast.tone === "warning"
                                ? { background: "rgba(247,201,72,0.15)", color: "#b8860b" }
                                : { background: "rgba(99,198,168,0.15)", color: "#2d9c7a" }),
                            }}
                          >
                            {itemImageToast.message}
                          </p>
                        ) : null}
                      </div>

                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                        <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "1 1 140px" }}>
                          <label className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>Mot</label>
                          <input className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors" style={{ color: "#1c2857", minHeight: "44px" }} value={draft.label} onChange={(event) => setItemDrafts((previous) => ({ ...previous, [item.id]: { ...draft, label: event.target.value } }))} />
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "1 1 120px" }}>
                          <label className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>Phonétique</label>
                          <input className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors" style={{ color: "#1c2857", minHeight: "44px" }} value={draft.phonetic} onChange={(event) => setItemDrafts((previous) => ({ ...previous, [item.id]: { ...draft, phonetic: event.target.value } }))} />
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "0 0 90px" }}>
                          <label className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>Ordre</label>
                          <input type="number" min={0} max={2000} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors" style={{ color: "#1c2857", minHeight: "44px" }} value={draft.sortOrder} onChange={(event) => setItemDrafts((previous) => ({ ...previous, [item.id]: { ...draft, sortOrder: Number(event.target.value || "0") } }))} />
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "1 1 160px" }}>
                          <label className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>Indice</label>
                          <input className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors" style={{ color: "#1c2857", minHeight: "44px" }} value={draft.hint} onChange={(event) => setItemDrafts((previous) => ({ ...previous, [item.id]: { ...draft, hint: event.target.value } }))} />
                        </div>
                      </div>

                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                        <button type="button" className="rounded-xl text-sm font-bold text-white cursor-pointer transition-colors disabled:opacity-60" style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "10px 20px" }} disabled={savingItemId === item.id} onClick={() => void onSaveItem(item.id)}>
                          {savingItemId === item.id ? "Enregistrement..." : "Enregistrer"}
                        </button>
                        <button type="button" className="rounded-xl text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60" style={{ background: "rgba(242,139,130,0.12)", color: "#c0392b", padding: "8px 16px" }} disabled={deletingItemId === item.id} onClick={() => void onDeleteItem(item.id)}>
                          {deletingItemId === item.id ? "Suppression..." : "Supprimer"}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}

        {!isAddMotOpen ? (
          <button
            type="button"
            className="rounded-[14px] text-sm font-semibold cursor-pointer transition-colors"
            style={{
              border: "2px dashed rgba(134,98,175,0.35)",
              background: "rgba(255,255,255,0.45)",
              color: "#6b4d91",
              padding: "14px 16px",
              minHeight: "52px",
              width: "100%",
            }}
            onClick={() => setIsAddMotOpen(true)}
          >
            + Mot
          </button>
        ) : (
          <div className="rounded-[14px]" style={{ border: "1px solid rgba(134,98,175,0.25)", background: "rgba(255,255,255,0.9)", padding: "16px", display: "flex", flexDirection: "column", gap: "12px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
              <h3 className="font-title font-bold text-base" style={{ color: "#1c2857", margin: 0 }}>Nouveau mot</h3>
              <button type="button" className="text-sm font-semibold cursor-pointer" style={{ background: "transparent", border: "none", color: "#6b4d91", padding: "4px 8px" }} onClick={() => setIsAddMotOpen(false)}>
                Annuler
              </button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label htmlFor="new-item-label" className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>Mot</label>
              <input id="new-item-label" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors" style={{ color: "#1c2857", minHeight: "44px" }} value={newItemForm.label} onChange={(event) => setNewItemForm((previous) => ({ ...previous, label: event.target.value }))} placeholder="Maison" autoFocus />
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "1 1 150px" }}>
                <label htmlFor="new-item-phonetic" className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>Phonétique (optionnel)</label>
                <input id="new-item-phonetic" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors" style={{ color: "#1c2857", minHeight: "44px" }} value={newItemForm.phonetic} onChange={(event) => setNewItemForm((previous) => ({ ...previous, phonetic: event.target.value }))} placeholder="me-zon" />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "1 1 150px" }}>
                <label htmlFor="new-item-hint" className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>Indice (optionnel)</label>
                <input id="new-item-hint" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors" style={{ color: "#1c2857", minHeight: "44px" }} value={newItemForm.hint} onChange={(event) => setNewItemForm((previous) => ({ ...previous, hint: event.target.value }))} placeholder="On y dort." />
              </div>
            </div>
            <div>
              <button type="button" className="rounded-xl text-sm font-bold cursor-pointer transition-colors disabled:opacity-60" style={{ background: "#f7c948", color: "#1c2857", padding: "10px 20px" }} disabled={isAddingItem} onClick={onAddItem}>
                {isAddingItem ? "Ajout..." : "Ajouter le mot"}
              </button>
            </div>
          </div>
        )}
      </div>

    </div>
      {galleryItemId ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Galerie d'images du site"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 80,
            background: "rgba(28, 40, 87, 0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
          }}
          onClick={() => setGalleryItemId(null)}
        >
          <div
            style={{
              ...creamCard,
              width: "min(880px, 100%)",
              maxHeight: "min(86vh, 720px)",
              borderRadius: "18px",
              padding: "18px",
              display: "flex",
              flexDirection: "column",
              gap: "14px",
              overflow: "hidden",
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
              <div>
                <h3 className="text-base font-bold" style={{ color: "#1c2857" }}>
                  Galerie du site
                </h3>
                <p className="text-xs" style={{ color: "#64748b", marginTop: "2px" }}>
                  Images catalogue réutilisables. Les uploads privés des autres enseignants restent cachés.
                </p>
              </div>
              <button
                type="button"
                className="rounded-full cursor-pointer"
                aria-label="Fermer la galerie"
                onClick={() => setGalleryItemId(null)}
                style={{
                  width: "32px",
                  height: "32px",
                  border: "none",
                  background: "rgba(134,98,175,0.12)",
                  color: "#6b4d91",
                  fontSize: "18px",
                }}
              >
                ×
              </button>
            </div>

            {isLoadingGallery ? (
              <p className="text-sm" style={{ color: "#64748b" }}>Chargement de la galerie...</p>
            ) : null}
            {galleryError ? (
              <p className="text-sm font-semibold" style={{ color: "#c0392b" }}>{galleryError}</p>
            ) : null}

            {!isLoadingGallery && !galleryError ? (
              <>
                {galleryPacks.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>
                      Thème
                    </p>
                    <div
                      role="group"
                      aria-label="Filtrer la galerie par thème"
                      style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}
                    >
                      <button
                        type="button"
                        aria-pressed={galleryPackKey === "all"}
                        onClick={() => setGalleryPackKey("all")}
                        style={galleryChipStyle(galleryPackKey === "all")}
                      >
                        Tous
                        <span style={{ opacity: 0.75, marginLeft: "6px" }}>{galleryImages.length}</span>
                      </button>
                      {galleryPacks.map((pack) => {
                        const active = galleryPackKey === pack.packKey;
                        return (
                          <button
                            key={pack.packKey}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setGalleryPackKey(pack.packKey)}
                            style={galleryChipStyle(active)}
                          >
                            {pack.packTitle}
                            <span style={{ opacity: 0.75, marginLeft: "6px" }}>{pack.count}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              <div
                style={{
                  overflowY: "auto",
                  flex: "1 1 auto",
                  minHeight: 0,
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))",
                  gap: "10px",
                  paddingRight: "4px",
                  alignContent: "start",
                }}
              >
                {visibleGalleryImages.length === 0 ? (
                  <p className="text-sm" style={{ color: "#64748b", gridColumn: "1 / -1" }}>
                    {galleryImages.length === 0
                      ? "Aucune image catalogue pour le moment."
                      : "Aucune image pour ce thème."}
                  </p>
                ) : (
                  visibleGalleryImages.map((image) => (
                    <button
                      key={image.id}
                      type="button"
                      className="cursor-pointer rounded-[12px] transition-colors disabled:opacity-60"
                      style={{
                        border: "1px solid rgba(232, 214, 180, 0.9)",
                        background: "rgba(255,255,255,0.7)",
                        padding: "8px",
                        textAlign: "left",
                      }}
                      disabled={attachingGalleryItemId === galleryItemId}
                      onClick={() => {
                        const itemId = galleryItemId;
                        setGalleryItemId(null);
                        onAttachGalleryImage(itemId, image.imageUrl);
                      }}
                    >
                      <Image
                        src={image.imageUrl}
                        alt={image.displayLabel}
                        width={128}
                        height={72}
                        sizes="128px"
                        loading="lazy"
                        style={{
                          width: "100%",
                          height: "72px",
                          objectFit: "cover",
                          borderRadius: "8px",
                          display: "block",
                          background: "rgba(134,98,175,0.06)",
                        }}
                      />
                      <p className="text-xs font-semibold" style={{ color: "#1c2857", marginTop: "6px" }}>
                        {image.displayLabel}
                      </p>
                      <p className="text-[10px]" style={{ color: "#94a3b8" }}>
                        {image.packTitle}
                      </p>
                    </button>
                  ))
                )}
              </div>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}

function itemPreviewSrc(packId: string, item: AtelierPackItem, assetId: string) {
  if (isCatalogueAssetUrl(item.selectedImageUrl)) return item.selectedImageUrl;
  return `/api/teacher/packs/${packId}/items/${item.id}/assets/${assetId}/preview`;
}

function ItemRaster({
  src,
  alt,
  width,
  height,
  sizes,
  style,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  sizes: string;
  style: CSSProperties;
}) {
  return (
    <Image
      src={src}
      alt={alt}
      width={width}
      height={height}
      sizes={sizes}
      loading="lazy"
      unoptimized={!isCatalogueAssetUrl(src)}
      style={style}
    />
  );
}

function ImageFileDropZone({
  itemId,
  busy,
  upload,
  dragOver,
  setDragOverItemId,
  onPickItemImage,
}: {
  itemId: string;
  busy: boolean;
  upload: ItemImageUploadState | null;
  dragOver: boolean;
  setDragOverItemId: Dispatch<SetStateAction<string | null>>;
  onPickItemImage: (itemId: string, file: File | null) => void;
}) {
  const label =
    upload?.phase === "processing"
      ? "Traitement..."
      : upload?.phase === "upload"
        ? `Envoi ${upload.percent} %`
        : "Depuis mon PC";

  return (
    <label
      htmlFor={`item-image-${itemId}`}
      className={busy ? "rounded-[12px]" : "cursor-pointer rounded-[12px]"}
      aria-disabled={busy}
      aria-busy={busy}
      style={{
        flex: "1 1 160px",
        display: "block",
        border: dragOver ? "2px dashed #8662af" : "2px dashed rgba(134,98,175,0.3)",
        background: dragOver ? "rgba(134,98,175,0.06)" : "rgba(255,255,255,0.5)",
        padding: "12px",
        textAlign: "center",
        transition: "all 0.15s",
        opacity: busy ? 0.75 : 1,
        pointerEvents: busy ? "none" : "auto",
      }}
      onDragOver={(event) => {
        if (busy) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        if (!dragOver) setDragOverItemId(itemId);
      }}
      onDragLeave={(event) => {
        event.preventDefault();
        if (dragOver) setDragOverItemId(null);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragOverItemId(null);
        if (busy) return;
        onPickItemImage(itemId, event.dataTransfer.files?.[0] ?? null);
      }}
    >
      <input
        id={`item-image-${itemId}`}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        disabled={busy}
        style={{ display: "none" }}
        onChange={(event) => {
          const file = event.target.files?.[0] ?? null;
          event.currentTarget.value = "";
          onPickItemImage(itemId, file);
        }}
      />
      <p className="text-sm font-semibold" style={{ color: "#6b4d91" }}>
        {label}
      </p>
      {upload?.phase === "upload" ? (
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={upload.percent}
          aria-label="Progression de l'envoi"
          style={{
            marginTop: "8px",
            height: "6px",
            borderRadius: "999px",
            background: "rgba(134,98,175,0.15)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${upload.percent}%`,
              height: "100%",
              borderRadius: "999px",
              background: "#8662af",
            }}
          />
        </div>
      ) : (
        <p className="text-xs" style={{ color: "#94a3b8", marginTop: "2px" }}>
          {upload?.phase === "processing" ? "Le serveur termine l'image." : "Glisse ou clique (PNG, JPG, WEBP, GIF)"}
        </p>
      )}
    </label>
  );
}