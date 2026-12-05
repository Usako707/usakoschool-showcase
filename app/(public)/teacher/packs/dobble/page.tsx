"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";

import {
  SiteGalleryDialog,
  type SiteGalleryImage,
} from "@/components/teacher/site-gallery-dialog";
import { canAccessTeacherArea } from "@/lib/access-policy";
import { cataloguePrintUrl, isCatalogueAssetUrl } from "@/lib/catalogue-assets";
import { readDataImageSize } from "@/lib/fiches/image-fit";

type AuthUser = {
  id: string;
  email: string;
  role: "teacher" | "parent" | "admin";
};

type DobbleSymbol = {
  id: string;
  text: string;
  imageObjectUrl: string | null;
  fileName: string | null;
};

const PRIME_ORDERS = [2, 3, 5, 7] as const;
type PrimeOrder = (typeof PRIME_ORDERS)[number];

const ORDER_INFO: Record<PrimeOrder, { label: string; cards: number; perCard: number; symbols: number }> = {
  2: { label: "Mini", cards: 7, perCard: 3, symbols: 7 },
  3: { label: "Petit", cards: 13, perCard: 4, symbols: 13 },
  5: { label: "Moyen", cards: 31, perCard: 6, symbols: 31 },
  7: { label: "Complet", cards: 57, perCard: 8, symbols: 57 },
};

// ─── Maths Dobble ────────────────────────────────────────────────────────────

function generateDobbleCards(p: number): number[][] {
  const cards: number[][] = [];

  // Card 0 : {0, 1, ..., p}
  cards.push(Array.from({ length: p + 1 }, (_, i) => i));

  // Groupe A : p cartes avec le symbole 0
  for (let k = 1; k <= p; k++) {
    const card = [0];
    for (let j = 0; j < p; j++) card.push(p + 1 + (k - 1) * p + j);
    cards.push(card);
  }

  // Groupes milieu : p×p cartes
  for (let i = 0; i < p; i++) {
    for (let j = 0; j < p; j++) {
      const card = [i + 1];
      for (let k = 0; k < p; k++) card.push(p + 1 + k * p + (j + i * k) % p);
      cards.push(card);
    }
  }

  return cards;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function createSymbol(index: number): DobbleSymbol {
  return { id: `sym-${index}`, text: "", imageObjectUrl: null, fileName: null };
}

function formatDateToken(d: Date) {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}_${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;
}

const PRINT_EDGE = 800;

async function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("lecture"));
    reader.readAsDataURL(blob);
  });
}

async function toPrintImage(objectUrl: string): Promise<{ dataUrl: string; format: "JPEG" | "PNG"; w: number; h: number }> {
  if (isCatalogueAssetUrl(objectUrl)) {
    const response = await fetch(cataloguePrintUrl(objectUrl));
    if (!response.ok) throw new Error("print");
    const blob = await response.blob();
    const dataUrl = await blobToDataUrl(blob);
    const size = readDataImageSize(dataUrl) ?? { width: PRINT_EDGE, height: PRINT_EDGE };
    return {
      dataUrl,
      format: blob.type === "image/png" ? "PNG" : "JPEG",
      w: size.width,
      h: size.height,
    };
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new window.Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("load error"));
    el.src = objectUrl;
  });
  const scale = Math.min(1, PRINT_EDGE / Math.max(img.naturalWidth, img.naturalHeight, 1));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return { dataUrl: canvas.toDataURL("image/jpeg", 0.85), format: "JPEG", w: width, h: height };
}

// Positions relatives (dx, dy) et taille pour n symboles dans un cercle de rayon R
function symbolPositions(n: number, R: number): Array<{ dx: number; dy: number; r: number }> {
  if (n === 3) {
    // n=3 : triangle. Contrainte : d + r <= R*0.85
    const d = R * 0.44;
    return Array.from({ length: 3 }, (_, i) => {
      const a = (i * 2 * Math.PI) / 3 - Math.PI / 2;
      return { dx: d * Math.cos(a), dy: d * Math.sin(a), r: R * 0.36 };
    });
    // reach max = 0.44 + 0.36 = 0.80 ✓
  }
  if (n === 4) {
    // n=4 : grille 2×2. Contrainte : d*√2 + r <= R*0.85
    // d*(1+√2) = 0.85 → d ≈ 0.352 → on utilise 0.34
    const d = R * 0.34;
    return [
      { dx: -d, dy: -d, r: R * 0.34 },
      { dx: d, dy: -d, r: R * 0.34 },
      { dx: -d, dy: d, r: R * 0.34 },
      { dx: d, dy: d, r: R * 0.34 },
    ];
    // reach max = 0.34*√2 + 0.34 = 0.481 + 0.34 = 0.821 ✓
  }
  if (n === 6) {
    // n=6 : 2 intérieurs + 4 extérieurs. Contrainte : outer + r <= R*0.85
    const inner = R * 0.22, outer = R * 0.58;
    return [
      { dx: -inner, dy: 0, r: R * 0.25 },
      { dx: inner, dy: 0, r: R * 0.25 },
      ...Array.from({ length: 4 }, (_, i) => {
        const a = (i * Math.PI) / 2 - Math.PI / 4;
        return { dx: outer * Math.cos(a), dy: outer * Math.sin(a), r: R * 0.25 };
      }),
    ];
    // reach max outer = 0.58 + 0.25 = 0.83 ✓
  }
  if (n === 8) {
    // n=8 : 1 centre + 7 extérieurs. Contrainte : outer + r <= R*0.85
    const outer = R * 0.57;
    return [
      { dx: 0, dy: 0, r: R * 0.23 },
      ...Array.from({ length: 7 }, (_, i) => {
        const a = (i * 2 * Math.PI) / 7 - Math.PI / 2;
        return { dx: outer * Math.cos(a), dy: outer * Math.sin(a), r: R * 0.22 };
      }),
    ];
    // reach max outer = 0.57 + 0.22 = 0.79 ✓
  }
  // Générique radial
  const d = R * 0.54;
  return Array.from({ length: n }, (_, i) => {
    const a = (i * 2 * Math.PI) / n - Math.PI / 2;
    return { dx: d * Math.cos(a), dy: d * Math.sin(a), r: R * 0.28 };
  });
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function TeacherDobblePage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [statusText, setStatusText] = useState("Chargement...");

  const [order, setOrder] = useState<PrimeOrder>(3);
  const [symbols, setSymbols] = useState<DobbleSymbol[]>(() =>
    Array.from({ length: ORDER_INFO[3].symbols }, (_, i) => createSymbol(i)),
  );

  const [isGenerating, setIsGenerating] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [galleryMode, setGalleryMode] = useState<
    null | { kind: "single"; index: number } | { kind: "multiple" }
  >(null);
  const [galleryImages, setGalleryImages] = useState<SiteGalleryImage[]>([]);
  const [isLoadingGallery, setIsLoadingGallery] = useState(false);
  const [galleryError, setGalleryError] = useState<string | null>(null);

  const objectUrlsRef = useRef<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingSymbolRef = useRef(-1);

  const info = ORDER_INFO[order];
  const cards = useMemo(() => generateDobbleCards(order), [order]);
  const filledCount = useMemo(
    () => symbols.filter((s) => s.text.trim() || s.imageObjectUrl).length,
    [symbols],
  );
  const usedImageUrls = useMemo(() => {
    const urls = new Set<string>();
    for (const symbol of symbols) {
      if (symbol.imageObjectUrl) urls.add(symbol.imageObjectUrl);
    }
    return urls;
  }, [symbols]);
  const canManage = useMemo(() => (user ? canAccessTeacherArea(user.role) : false), [user]);

  // Auth
  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data: { user: AuthUser | null }) => {
        if (!data.user) { router.replace("/teacher/login"); return; }
        setUser(data.user);
        setStatusText("Configure ton jeu Dobble.");
      })
      .catch(() => setStatusText("Impossible de vérifier la session."));
  }, [router]);

  // Sync symbol array length when order changes
  useEffect(() => {
    const n = ORDER_INFO[order].symbols;
    setSymbols((prev) => {
      if (prev.length === n) return prev;
      if (prev.length < n) return [...prev, ...Array.from({ length: n - prev.length }, (_, i) => createSymbol(prev.length + i))];
      return prev.slice(0, n);
    });
  }, [order]);

  // Cleanup object URLs
  useEffect(() => {
    const tracked = objectUrlsRef.current;
    return () => { for (const u of tracked) URL.revokeObjectURL(u); tracked.clear(); };
  }, []);

  useEffect(() => {
    return () => { if (pdfPreviewUrl) window.URL.revokeObjectURL(pdfPreviewUrl); };
  }, [pdfPreviewUrl]);

  // ── Symbol handlers ──────────────────────────────────────────────────────

  function updateText(index: number, text: string) {
    setSymbols((prev) => { const next = [...prev]; next[index] = { ...next[index], text }; return next; });
  }

  async function openGallery(mode: { kind: "single"; index: number } | { kind: "multiple" }) {
    setGalleryMode(mode);
    setGalleryError(null);
    if (galleryImages.length > 0) return;
    setIsLoadingGallery(true);
    try {
      const response = await fetch("/api/teacher/gallery");
      const payload = (await response.json()) as {
        images?: SiteGalleryImage[];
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

  function openImagePicker(index: number) {
    pendingSymbolRef.current = index;
    fileInputRef.current?.click();
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    const idx = pendingSymbolRef.current;
    event.currentTarget.value = "";
    if (!file || idx < 0 || !file.type.startsWith("image/")) return;

    const objectUrl = URL.createObjectURL(file);
    objectUrlsRef.current.add(objectUrl);

    setSymbols((prev) => {
      const next = [...prev];
      const old = next[idx];
      if (old.imageObjectUrl && objectUrlsRef.current.has(old.imageObjectUrl)) {
        objectUrlsRef.current.delete(old.imageObjectUrl);
        URL.revokeObjectURL(old.imageObjectUrl);
      }
      next[idx] = { ...old, imageObjectUrl: objectUrl, fileName: file.name };
      return next;
    });
  }

  function applySymbolImage(index: number, imageUrl: string, fileName: string) {
    setSymbols((prev) => {
      const current = prev[index];
      if (!current) return prev;
      if (current.imageObjectUrl && objectUrlsRef.current.has(current.imageObjectUrl)) {
        objectUrlsRef.current.delete(current.imageObjectUrl);
        URL.revokeObjectURL(current.imageObjectUrl);
      }
      const next = [...prev];
      next[index] = { ...current, imageObjectUrl: imageUrl, fileName };
      return next;
    });
  }

  function onGalleryConfirm(picked: SiteGalleryImage[]) {
    if (!galleryMode || picked.length === 0) {
      setGalleryMode(null);
      return;
    }

    if (galleryMode.kind === "single") {
      const image = picked[0];
      const index = galleryMode.index;
      setGalleryMode(null);
      if (!image) return;
      applySymbolImage(index, image.imageUrl, image.displayLabel);
      setStatusText(`Image « ${image.displayLabel} » ajoutée au symbole ${index + 1}.`);
      return;
    }

    const emptySlots = symbols.filter((symbol) => !symbol.imageObjectUrl).length;
    const placed = Math.min(emptySlots, picked.length);
    const skipped = picked.length - placed;

    setSymbols((prev) => {
      const next = [...prev];
      let cursor = 0;
      for (const image of picked) {
        while (cursor < next.length && next[cursor].imageObjectUrl) cursor += 1;
        if (cursor >= next.length) break;
        next[cursor] = {
          ...next[cursor],
          imageObjectUrl: image.imageUrl,
          fileName: image.displayLabel,
        };
        cursor += 1;
      }
      return next;
    });
    setGalleryMode(null);

    if (placed === 0) {
      setStatusText("Tous les symboles ont déjà une image.");
      return;
    }
    if (skipped > 0) {
      setStatusText(
        `${placed} image${placed > 1 ? "s" : ""} ajoutée${placed > 1 ? "s" : ""} depuis la galerie. ${skipped} non placée${skipped > 1 ? "s" : ""} : plus de symbole libre.`,
      );
      return;
    }
    setStatusText(
      `${placed} image${placed > 1 ? "s" : ""} ajoutée${placed > 1 ? "s" : ""} depuis la galerie.`,
    );
  }

  function clearImage(index: number) {
    setSymbols((prev) => {
      const next = [...prev];
      const sym = next[index];
      if (sym.imageObjectUrl && objectUrlsRef.current.has(sym.imageObjectUrl)) {
        objectUrlsRef.current.delete(sym.imageObjectUrl);
        URL.revokeObjectURL(sym.imageObjectUrl);
      }
      next[index] = { ...sym, imageObjectUrl: null, fileName: null };
      return next;
    });
  }

  // ── PDF ──────────────────────────────────────────────────────────────────

  const buildPdf = useCallback(async () => {
    const [{ jsPDF }] = await Promise.all([import("jspdf")]);
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const PW = pdf.internal.pageSize.getWidth();
    const PH = pdf.internal.pageSize.getHeight();

    // Layout : 2×2 = 4 cartes par page
    const cols = 2;
    const rows = 2;
    const mX = 10, mTop = 20, mBot = 10, gX = 6, gY = 6;
    const diameter = (PW - mX * 2 - gX * (cols - 1)) / cols;
    const R = diameter / 2;
    const rowsPerPage = rows;

    const VIOLET: [number, number, number] = [110, 60, 154];
    const GOLD: [number, number, number] = [200, 162, 93];
    const DARKBLUE: [number, number, number] = [28, 40, 87];
    const SOFT: [number, number, number] = [220, 210, 240];

    // Pré-charger les images
    const imgCache = new Map<number, { dataUrl: string; format: "JPEG" | "PNG"; w: number; h: number }>();
    for (let i = 0; i < symbols.length; i++) {
      const s = symbols[i];
      if (s.imageObjectUrl) {
        try { imgCache.set(i, await toPrintImage(s.imageObjectUrl)); } catch { /* skip */ }
      }
    }

    function drawHeader(page: number, total: number) {
      pdf.setFillColor(245, 240, 255);
      pdf.roundedRect(mX, 5, PW - mX * 2, 10, 1.5, 1.5, "F");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(9);
      pdf.setTextColor(...VIOLET);
      pdf.text(`Dobble : ${info.label}`, mX + 4, 11.5);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7.5);
      pdf.setTextColor(100, 80, 150);
      pdf.text(
        `${info.perCard} symboles/carte · ${info.cards} cartes · Page ${page}/${total}`,
        PW - mX - 4, 11.5, { align: "right" },
      );
      pdf.setDrawColor(...GOLD);
      pdf.setLineWidth(0.25);
      pdf.line(mX, 15.5, PW - mX, 15.5);
    }

    // Clip le contenu au cercle de la carte (évite tout débordement)
    function applyCircleClip(cx: number, cy: number, clipR: number) {
      const scale = (pdf as unknown as { internal: { scaleFactor: number } }).internal.scaleFactor;
      const k = 0.5523; // constante Bézier pour approximation de cercle
      const cx_pt = cx * scale;
      const cy_pt = (PH - cy) * scale; // jsPDF : Y depuis le bas
      const r_pt = clipR * scale;
      const out = (pdf as unknown as { internal: { out: (s: string) => void } }).internal.out.bind(
        (pdf as unknown as { internal: { out: (s: string) => void } }).internal,
      );
      const f = (n: number) => n.toFixed(3);
      out(`${f(cx_pt + r_pt)} ${f(cy_pt)} m`);
      out(`${f(cx_pt + r_pt)} ${f(cy_pt + k * r_pt)} ${f(cx_pt + k * r_pt)} ${f(cy_pt + r_pt)} ${f(cx_pt)} ${f(cy_pt + r_pt)} c`);
      out(`${f(cx_pt - k * r_pt)} ${f(cy_pt + r_pt)} ${f(cx_pt - r_pt)} ${f(cy_pt + k * r_pt)} ${f(cx_pt - r_pt)} ${f(cy_pt)} c`);
      out(`${f(cx_pt - r_pt)} ${f(cy_pt - k * r_pt)} ${f(cx_pt - k * r_pt)} ${f(cy_pt - r_pt)} ${f(cx_pt)} ${f(cy_pt - r_pt)} c`);
      out(`${f(cx_pt + k * r_pt)} ${f(cy_pt - r_pt)} ${f(cx_pt + r_pt)} ${f(cy_pt - k * r_pt)} ${f(cx_pt + r_pt)} ${f(cy_pt)} c`);
      out("W n"); // définit le chemin comme masque de découpe
    }

    function drawCard(cx: number, cy: number, symbolIndices: number[], cardNo: number) {
      // Fond + bordure extérieure
      pdf.setFillColor(252, 248, 255);
      pdf.setDrawColor(...VIOLET);
      pdf.setLineWidth(0.45);
      pdf.ellipse(cx, cy, R, R, "DF");

      // Anneau doré intérieur
      pdf.setDrawColor(...GOLD);
      pdf.setLineWidth(0.18);
      pdf.ellipse(cx, cy, R - 0.6, R - 0.6);

      // Numéro de carte
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(4.5);
      pdf.setTextColor(160, 140, 190);
      pdf.text(`${cardNo}`, cx, cy - R + 1.8, { align: "center" });

      // Clipper les symboles au cercle de la carte
      pdf.saveGraphicsState();
      applyCircleClip(cx, cy, R - 0.8);

      // Symboles
      const positions = symbolPositions(symbolIndices.length, R);

      for (let si = 0; si < symbolIndices.length; si++) {
        const symIdx = symbolIndices[si];
        const sym = symbols[symIdx];
        const { dx, dy, r: sr } = positions[si];
        const px = cx + dx, py = cy + dy;

        const imgData = imgCache.get(symIdx);

        // Fond symbole : uniquement si pas d'image
        if (!imgData) {
          pdf.setFillColor(...SOFT);
          pdf.setDrawColor(...GOLD);
          pdf.setLineWidth(0.12);
          pdf.ellipse(px, py, sr, sr, "DF");
        }
        if (imgData) {
          const ratio = imgData.w / Math.max(1, imgData.h);
          const maxS = sr * 2 * 0.88;
          const drawW = ratio >= 1 ? maxS : maxS * ratio;
          const drawH = ratio >= 1 ? maxS / ratio : maxS;
          pdf.addImage(imgData.dataUrl, imgData.format, px - drawW / 2, py - drawH / 2, drawW, drawH);
        } else if (sym.text.trim()) {
          const label = sym.text.trim();
          const fs = sr < 5 ? 5 : sr < 8 ? 6.5 : 8.5;
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(fs);
          pdf.setTextColor(...DARKBLUE);
          pdf.text(label, px, py, { align: "center", baseline: "middle", maxWidth: sr * 1.7 });
        } else {
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(sr < 8 ? 12 : 18);
          pdf.setTextColor(160, 140, 190);
          pdf.text(`${symIdx + 1}`, px, py, { align: "center", baseline: "middle" });
        }
      }

      // Restaurer l'état graphique (supprime le clip)
      pdf.restoreGraphicsState();

      // Redessiner la bordure par-dessus pour un rendu net
      pdf.setDrawColor(...VIOLET);
      pdf.setLineWidth(0.45);
      pdf.ellipse(cx, cy, R, R, "S");
      pdf.setDrawColor(...GOLD);
      pdf.setLineWidth(0.18);
      pdf.ellipse(cx, cy, R - 0.6, R - 0.6, "S");
    }

    const totalPages = Math.ceil(cards.length / (cols * rowsPerPage));

    for (let i = 0; i < cards.length; i++) {
      const posInPage = i % (cols * rowsPerPage);
      if (i > 0 && posInPage === 0) pdf.addPage();
      if (posInPage === 0) drawHeader(Math.floor(i / (cols * rowsPerPage)) + 1, totalPages);

      const col = posInPage % cols;
      const row = Math.floor(posInPage / cols);
      const cx = mX + R + col * (diameter + gX);
      const cy = mTop + R + row * (diameter + gY);
      drawCard(cx, cy, cards[i], i + 1);
    }

    return pdf.output("blob");
  }, [cards, info, order, symbols]);

  const generatePreview = useCallback(async () => {
    setIsGenerating(true);
    setStatusText("Génération de l'aperçu…");
    try {
      const blob = await buildPdf();
      const url = window.URL.createObjectURL(blob);
      setPdfPreviewUrl((prev) => { if (prev) window.URL.revokeObjectURL(prev); return url; });
      setStatusText("Aperçu prêt.");
    } catch {
      setStatusText("Erreur lors de la génération.");
    } finally {
      setIsGenerating(false);
    }
  }, [buildPdf]);

  const downloadPdf = useCallback(async () => {
    setIsDownloading(true);
    setStatusText("Génération du PDF…");
    try {
      const blob = await buildPdf();
      const fileName = `dobble_p${order}_${formatDateToken(new Date())}.pdf`;
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = fileName;
      document.body.append(a); a.click(); a.remove();
      window.URL.revokeObjectURL(url);
      setStatusText(`Téléchargé : ${fileName}`);
    } catch {
      setStatusText("Erreur lors du téléchargement.");
    } finally {
      setIsDownloading(false);
    }
  }, [buildPdf, order]);

  // ── Render ───────────────────────────────────────────────────────────────

  if (!canManage) {
    return (
      <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
        <div className="rounded-[24px] border border-white/60 shadow-card" style={{ background: "linear-gradient(150deg,rgba(249,253,255,.97),rgba(235,245,255,.97))", backdropFilter: "blur(8px)", padding: "40px 32px", display: "flex", flexDirection: "column", gap: "24px" }}>
          <p style={{ color: "#64748b", fontSize: "14px" }}>{statusText}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
      <div
        className="rounded-[24px] border border-white/60 shadow-card"
        style={{
          background: "radial-gradient(circle at 14% 10%,rgba(255,255,255,.55),transparent 32%),linear-gradient(150deg,rgba(249,253,255,.97),rgba(235,245,255,.97))",
          backdropFilter: "blur(8px)",
          padding: "40px 32px",
          display: "flex",
          flexDirection: "column",
          gap: "24px",
        }}
      >

        {/* Header */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#8662af" }}>
            Atelier Dobble
          </p>
          <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857", marginTop: "4px" }}>
            Créer un jeu Dobble
          </h1>
          <p className="text-sm" style={{ color: "#64748b", marginTop: "4px" }}>
            Choisis une taille, remplis les symboles (texte, image de ton PC ou galerie du site), puis génère le PDF à imprimer et découper.
            Entre chaque paire de cartes, il y aura toujours exactement 1 symbole en commun.
          </p>
          <p className="text-sm" style={{ color: "#64748b", marginTop: "6px" }}>
            {statusText || "\u00a0"}
          </p>
        </div>

        {/* Two-column layout */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: "24px", alignItems: "start" }}>

          {/* ── Left column ── */}
          <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>

            {/* Order selector */}
            <div
              className="rounded-[16px]"
              style={{ background: "rgba(255,255,255,.7)", border: "1px solid rgba(255,255,255,.8)", boxShadow: "0 2px 12px rgba(29,47,106,.08)", padding: "20px" }}
            >
              <h2 className="text-sm font-bold" style={{ color: "#1c2857", marginBottom: "12px" }}>
                1) Taille du jeu
              </h2>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {PRIME_ORDERS.map((p) => {
                  const i = ORDER_INFO[p];
                  const active = order === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setOrder(p)}
                      style={{
                        background: active ? "rgba(134,98,175,.14)" : "rgba(255,255,255,.6)",
                        border: active ? "2px solid #8662af" : "1px solid rgba(134,98,175,.2)",
                        borderRadius: "12px",
                        padding: "10px 14px",
                        textAlign: "left",
                        cursor: "pointer",
                        transition: "all .15s",
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: "13px", color: active ? "#6b4d91" : "#1c2857" }}>
                        {i.label} <span style={{ fontWeight: 400, color: "#64748b" }}>(p={p})</span>
                      </div>
                      <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "2px" }}>
                        {i.cards} cartes · {i.perCard} symb./carte · {i.symbols} symboles
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Progress */}
            <div
              className="rounded-[16px]"
              style={{ background: "rgba(255,255,255,.7)", border: "1px solid rgba(255,255,255,.8)", boxShadow: "0 2px 12px rgba(29,47,106,.08)", padding: "20px" }}
            >
              <h2 className="text-sm font-bold" style={{ color: "#1c2857", marginBottom: "10px" }}>
                Avancement
              </h2>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
                <div style={{ flex: 1, height: "8px", background: "rgba(134,98,175,.12)", borderRadius: "4px", overflow: "hidden" }}>
                  <div
                    style={{
                      height: "100%",
                      width: `${Math.round((filledCount / info.symbols) * 100)}%`,
                      background: filledCount === info.symbols ? "linear-gradient(90deg,#63c6a8,#2d9c7a)" : "linear-gradient(90deg,#8662af,#6b4d91)",
                      borderRadius: "4px",
                      transition: "width .3s",
                    }}
                  />
                </div>
                <span className="text-xs font-bold" style={{ color: filledCount === info.symbols ? "#2d9c7a" : "#6b4d91", minWidth: "40px", textAlign: "right" }}>
                  {filledCount}/{info.symbols}
                </span>
              </div>
              {filledCount < info.symbols && (
                <p className="text-xs" style={{ color: "#94a3b8" }}>
                  {info.symbols - filledCount} symbole{info.symbols - filledCount > 1 ? "s" : ""} encore vide{info.symbols - filledCount > 1 ? "s" : ""}.
                  Le PDF se génère même sans tous les remplir.
                </p>
              )}
              {filledCount === info.symbols && (
                <p className="text-xs font-semibold" style={{ color: "#2d9c7a" }}>
                  Tous les symboles sont remplis !
                </p>
              )}
            </div>

            {/* PDF export */}
            <div
              className="rounded-[16px]"
              style={{ background: "rgba(255,255,255,.7)", border: "1px solid rgba(255,255,255,.8)", boxShadow: "0 2px 12px rgba(29,47,106,.08)", padding: "20px" }}
            >
              <h2 className="text-sm font-bold" style={{ color: "#1c2857", marginBottom: "12px" }}>
                3) Export PDF
              </h2>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <button
                  type="button"
                  disabled={isGenerating || isDownloading}
                  onClick={() => void generatePreview()}
                  className="rounded-xl text-sm font-bold text-white cursor-pointer transition-colors disabled:opacity-60"
                  style={{ background: "linear-gradient(135deg,#8662af,#6b4d91)", padding: "10px 20px" }}
                >
                  {isGenerating ? "Génération…" : "Aperçu PDF"}
                </button>
                <button
                  type="button"
                  disabled={isDownloading || isGenerating}
                  onClick={() => void downloadPdf()}
                  className="rounded-xl text-sm font-bold cursor-pointer transition-colors disabled:opacity-60"
                  style={{ background: "#f7c948", color: "#1c2857", padding: "10px 20px" }}
                >
                  {isDownloading ? "Génération…" : "Télécharger le PDF"}
                </button>
              </div>
              <p className="text-xs" style={{ color: "#94a3b8", marginTop: "10px" }}>
                Les cartes sont circulaires, prêtes à imprimer et découper.
              </p>
            </div>
          </div>

          {/* ── Right column ── */}
          <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>

            {/* Symbol grid */}
            <div
              className="rounded-[16px]"
              style={{ background: "rgba(255,255,255,.7)", border: "1px solid rgba(255,255,255,.8)", boxShadow: "0 2px 12px rgba(29,47,106,.08)", padding: "20px" }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap", marginBottom: "14px" }}>
                <h2 className="text-sm font-bold" style={{ color: "#1c2857" }}>
                  2) Symboles <span style={{ fontWeight: 400, color: "#94a3b8" }}>({info.symbols} à remplir)</span>
                </h2>
                <button
                  type="button"
                  onClick={() => void openGallery({ kind: "multiple" })}
                  className="text-xs font-semibold rounded-lg cursor-pointer"
                  style={{
                    background: "rgba(255,252,245,0.95)",
                    color: "#6b4d91",
                    border: "1px solid rgba(134,98,175,0.28)",
                    padding: "6px 10px",
                  }}
                >
                  Depuis la galerie
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={onFileChange}
              />

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: info.symbols <= 13 ? "repeat(auto-fill,minmax(180px,1fr))" : "repeat(auto-fill,minmax(150px,1fr))",
                  gap: "8px",
                }}
              >
                {symbols.map((sym, index) => (
                  <div
                    key={sym.id}
                    style={{
                      background: sym.text.trim() || sym.imageObjectUrl ? "rgba(134,98,175,.07)" : "rgba(255,255,255,.6)",
                      border: sym.text.trim() || sym.imageObjectUrl ? "1px solid rgba(134,98,175,.25)" : "1px dashed rgba(134,98,175,.18)",
                      borderRadius: "10px",
                      padding: "8px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "6px",
                    }}
                  >
                    {/* Numéro */}
                    <span className="text-xs font-bold" style={{ color: "#94a3b8" }}>#{index + 1}</span>

                    {/* Image ou input */}
                    {sym.imageObjectUrl ? (
                      <div style={{ position: "relative" }}>
                        <Image
                          src={sym.imageObjectUrl}
                          alt={sym.fileName ?? `symbole ${index + 1}`}
                          width={120}
                          height={80}
                          sizes="160px"
                          unoptimized={!isCatalogueAssetUrl(sym.imageObjectUrl)}
                          style={{ width: "100%", height: "64px", objectFit: "cover", borderRadius: "6px", display: "block" }}
                        />
                        <button
                          type="button"
                          onClick={() => clearImage(index)}
                          style={{
                            position: "absolute", top: "3px", right: "3px",
                            background: "rgba(0,0,0,.5)", color: "#fff",
                            border: "none", borderRadius: "4px",
                            fontSize: "10px", padding: "2px 5px", cursor: "pointer",
                          }}
                        >
                          ×
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        value={sym.text}
                        onChange={(e) => updateText(index, e.target.value)}
                        placeholder={`Symbole ${index + 1}`}
                        maxLength={30}
                        className="w-full rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-1 focus:ring-primary/30"
                        style={{ color: "#1c2857", padding: "6px 10px" }}
                      />
                    )}

                    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <button
                        type="button"
                        onClick={() => openImagePicker(index)}
                        className="text-xs rounded-lg cursor-pointer transition-colors"
                        style={{ background: "rgba(134,98,175,.1)", color: "#6b4d91", border: "none", padding: "4px 8px" }}
                      >
                        Depuis mon PC
                      </button>
                      <button
                        type="button"
                        onClick={() => void openGallery({ kind: "single", index })}
                        className="text-xs rounded-lg cursor-pointer transition-colors"
                        style={{
                          background: "rgba(255,252,245,0.95)",
                          color: "#6b4d91",
                          border: "1px solid rgba(134,98,175,0.28)",
                          padding: "4px 8px",
                        }}
                      >
                        Depuis la galerie
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* PDF Preview */}
            {pdfPreviewUrl && (
              <div
                className="rounded-[16px]"
                style={{ background: "rgba(255,255,255,.7)", border: "1px solid rgba(255,255,255,.8)", boxShadow: "0 2px 12px rgba(29,47,106,.08)", padding: "20px" }}
              >
                <h2 className="text-sm font-bold" style={{ color: "#1c2857", marginBottom: "12px" }}>
                  Aperçu PDF
                </h2>
                <iframe
                  title="Aperçu PDF Dobble"
                  src={pdfPreviewUrl}
                  style={{ width: "100%", height: "520px", borderRadius: "12px", border: "1px solid rgba(134,98,175,.2)" }}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <SiteGalleryDialog
        open={galleryMode !== null}
        mode={galleryMode?.kind === "multiple" ? "multiple" : "single"}
        titleHint={
          galleryMode?.kind === "single"
            ? `Choisis une image pour le symbole ${galleryMode.index + 1}. Les fichiers privés des autres enseignants restent cachés.`
            : "Images catalogue partagées. Coche-en plusieurs : elles remplissent les symboles encore sans image."
        }
        images={galleryImages}
        isLoading={isLoadingGallery}
        error={galleryError}
        usedImageUrls={usedImageUrls}
        currentImageUrl={
          galleryMode?.kind === "single" ? (symbols[galleryMode.index]?.imageObjectUrl ?? null) : null
        }
        onClose={() => setGalleryMode(null)}
        onConfirm={onGalleryConfirm}
      />
    </main>
  );
}
