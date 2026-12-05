"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";

export type SiteGalleryImage = {
  id: string;
  displayLabel: string;
  packKey: string;
  packTitle: string;
  imageUrl: string;
  fileName: string;
};

type SiteGalleryDialogProps = {
  open: boolean;
  mode: "single" | "multiple";
  titleHint: string;
  images: SiteGalleryImage[];
  isLoading: boolean;
  error: string | null;
  usedImageUrls: ReadonlySet<string>;
  currentImageUrl?: string | null;
  onClose: () => void;
  onConfirm: (images: SiteGalleryImage[]) => void;
};

const creamCard = {
  background: "rgba(255, 252, 245, 0.92)",
  border: "1px solid rgba(232, 214, 180, 0.85)",
  boxShadow: "0 2px 12px rgba(29, 47, 106, 0.06)",
} as const;

export function SiteGalleryDialog({
  open,
  mode,
  titleHint,
  images,
  isLoading,
  error,
  usedImageUrls,
  currentImageUrl,
  onClose,
  onConfirm,
}: SiteGalleryDialogProps) {
  const [theme, setTheme] = useState<string>("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);

  function resetLocal() {
    setSelectedIds([]);
    setTheme("all");
  }

  function close() {
    resetLocal();
    onClose();
  }

  function confirm(picked: SiteGalleryImage[]) {
    resetLocal();
    onConfirm(picked);
  }

  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
  }, [open]);

  const themes = useMemo(() => {
    const seen = new Map<string, string>();
    for (const image of images) {
      const packKey = image.packKey || image.packTitle || "autre";
      if (!seen.has(packKey)) seen.set(packKey, image.packTitle || packKey);
    }
    return [...seen.entries()].map(([packKey, packTitle]) => ({ packKey, packTitle }));
  }, [images]);

  const visibleImages = useMemo(() => {
    if (theme === "all") return images;
    return images.filter((image) => (image.packKey || image.packTitle) === theme);
  }, [images, theme]);

  const selectedImages = useMemo(
    () =>
      selectedIds
        .map((id) => images.find((image) => image.id === id))
        .filter((image): image is SiteGalleryImage => Boolean(image)),
    [images, selectedIds],
  );

  if (!open) return null;

  function isBlocked(image: SiteGalleryImage) {
    if (image.imageUrl === currentImageUrl) return false;
    return usedImageUrls.has(image.imageUrl);
  }

  function chooseSingle(image: SiteGalleryImage) {
    if (isBlocked(image)) return;
    confirm([image]);
  }

  function toggleSelected(image: SiteGalleryImage) {
    if (isBlocked(image)) return;
    setSelectedIds((previous) =>
      previous.includes(image.id)
        ? previous.filter((id) => id !== image.id)
        : [...previous, image.id],
    );
  }

  return (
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
      onClick={close}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === "Escape") close();
        }}
        style={{
          ...creamCard,
          width: "min(720px, 100%)",
          maxHeight: "min(80vh, 680px)",
          borderRadius: "18px",
          padding: "18px",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
          outline: "none",
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
          <div>
            <h3 className="text-base font-bold" style={{ color: "#1c2857" }}>
              Galerie du site
            </h3>
            <p className="text-xs" style={{ color: "#64748b", marginTop: "2px" }}>
              {titleHint}
            </p>
          </div>
          <button
            type="button"
            className="rounded-full cursor-pointer"
            aria-label="Fermer la galerie"
            onClick={close}
            style={{
              width: "32px",
              height: "32px",
              border: "none",
              background: "rgba(134,98,175,0.12)",
              color: "#6b4d91",
              fontSize: "18px",
              flexShrink: 0,
            }}
          >
            ×
          </button>
        </div>

        {isLoading ? (
          <p className="text-sm" style={{ color: "#64748b" }}>
            Chargement de la galerie...
          </p>
        ) : null}
        {error ? (
          <p className="text-sm font-semibold" style={{ color: "#c0392b" }}>
            {error}
          </p>
        ) : null}

        {!isLoading && !error && themes.length > 0 ? (
          <div
            role="group"
            aria-label="Filtrer par thème"
            style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}
          >
            <ThemeChip active={theme === "all"} onClick={() => setTheme("all")}>
              Tous
            </ThemeChip>
            {themes.map((entry) => (
              <ThemeChip
                key={entry.packKey}
                active={theme === entry.packKey}
                onClick={() => setTheme(entry.packKey)}
              >
                {entry.packTitle}
              </ThemeChip>
            ))}
          </div>
        ) : null}

        {!isLoading && !error ? (
          <div
            style={{
              overflowY: "auto",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))",
              gap: "10px",
              paddingRight: "4px",
            }}
          >
            {images.length === 0 ? (
              <p className="text-sm" style={{ color: "#64748b", gridColumn: "1 / -1" }}>
                Aucune image catalogue pour le moment.
              </p>
            ) : visibleImages.length === 0 ? (
              <p className="text-sm" style={{ color: "#64748b", gridColumn: "1 / -1" }}>
                Aucune image pour ce thème.
              </p>
            ) : (
              visibleImages.map((image) => {
                const blocked = isBlocked(image);
                const selected = mode === "multiple" && selectedIds.includes(image.id);
                const current = image.imageUrl === currentImageUrl;
                return (
                  <button
                    key={image.id}
                    type="button"
                    className="cursor-pointer rounded-[12px] transition-colors disabled:opacity-60"
                    aria-pressed={mode === "multiple" ? selected : current}
                    disabled={blocked}
                    style={{
                      border: selected || current ? "2px solid #8662af" : "1px solid rgba(232, 214, 180, 0.9)",
                      background: selected ? "rgba(134,98,175,0.12)" : "rgba(255,255,255,0.7)",
                      padding: "8px",
                      textAlign: "left",
                    }}
                    onClick={() => (mode === "single" ? chooseSingle(image) : toggleSelected(image))}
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
                      {blocked ? "Déjà utilisé" : current ? "Image actuelle" : image.packTitle}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        ) : null}

        {mode === "multiple" && !isLoading && !error ? (
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
            <button
              type="button"
              className="rounded-xl text-sm font-semibold cursor-pointer"
              style={{ background: "rgba(134,98,175,0.1)", color: "#6b4d91", border: "none", padding: "8px 14px" }}
              onClick={close}
            >
              Annuler
            </button>
            <button
              type="button"
              className="rounded-xl text-sm font-bold text-white cursor-pointer disabled:opacity-60"
              style={{ background: "linear-gradient(135deg,#8662af,#6b4d91)", border: "none", padding: "8px 14px" }}
              disabled={selectedImages.length === 0}
              onClick={() => confirm(selectedImages)}
            >
              Utiliser {selectedImages.length > 1 ? `ces ${selectedImages.length} images` : "cette image"}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ThemeChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className="rounded-full text-xs font-semibold cursor-pointer"
      style={{
        background: active ? "rgba(134,98,175,0.14)" : "rgba(255,255,255,0.7)",
        border: active ? "2px solid #8662af" : "1px solid rgba(134,98,175,0.25)",
        color: active ? "#6b4d91" : "#1c2857",
        padding: "4px 10px",
      }}
    >
      {children}
    </button>
  );
}
