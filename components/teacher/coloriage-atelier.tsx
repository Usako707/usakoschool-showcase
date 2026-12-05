"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { ColoriageSymbol } from "@/components/teacher/coloriage-symbol";
import { addAtelierFicheToMonPdf, MonPdfAddButtons } from "@/components/teacher/mon-pdf-tray";
import { usePremium } from "@/components/teacher/use-premium";
import { isDrawingUnlocked, teacherColoriageEntitlements } from "@/lib/coloriages/access";
import { shouldDrawLightGrid, shouldDrawZoneEdge } from "@/lib/coloriages/grid-lines";
import { gridCellMm } from "@/lib/coloriages/label-fit";
import { DRAWINGS, fallbackDrawing } from "@/lib/coloriages/drawings";
import { generateMysterySheet } from "@/lib/coloriages/generate";
import { defaultSimplify, getLevel, LEVELS, promptKindsForLevel } from "@/lib/coloriages/levels";
import { drawingFromPixelSecret, pixelSecretExampleJson } from "@/lib/coloriages/pixel-secret";
import {
  labelBoxPx,
  previewCellPx,
  previewFontPx,
  zoneRectPx,
} from "@/lib/coloriages/preview-layout";
import { chooseBackgroundKey } from "@/lib/coloriages/zones";
import {
  ColoriageError,
  type CellSizeId,
  type LevelId,
  type MysteryDrawing,
  type MysterySheet,
  type PromptKind,
  type SheetVariant,
  type SimplifyMode,
  type SymbolId,
} from "@/lib/coloriages/types";

type BusyState = SheetVariant | "add-eleve" | "add-corrige" | null;

function hexToRgb(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16);
  return { red: (value >> 16) & 255, green: (value >> 8) & 255, blue: value & 255 };
}

function inkFor(hex: string) {
  const { red, green, blue } = hexToRgb(hex);
  const luminance = 0.299 * red + 0.587 * green + 0.114 * blue;
  return luminance > 168 ? "#1c2857" : "#ffffff";
}

function PixelPreview({ drawing, size = 72 }: { drawing: MysteryDrawing; size?: number }) {
  const cols = drawing.rows[0]?.length ?? 1;
  const colors = new Map(drawing.palette.map((color) => [color.key, color.hex]));

  return (
    <div
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        display: "grid",
        gridTemplateColumns: `repeat(${cols}, 1fr)`,
        gridTemplateRows: `repeat(${drawing.rows.length}, 1fr)`,
        borderRadius: 10,
        overflow: "hidden",
        border: "1px solid rgba(28, 40, 87, 0.16)",
        background: "#fff",
      }}
    >
      {drawing.rows.flatMap((row, rowIndex) =>
        [...row].map((key, colIndex) => (
          <span key={`${rowIndex}-${colIndex}`} style={{ background: colors.get(key) ?? "#fff" }} />
        )),
      )}
    </div>
  );
}

const PREVIEW_FONT = "800 {size}px Helvetica, Arial, sans-serif";

function previewFont(size: number) {
  return PREVIEW_FONT.replace("{size}", String(size));
}

function traceSymbol(
  ctx: CanvasRenderingContext2D,
  id: SymbolId,
  cx: number,
  cy: number,
  size: number,
) {
  const radius = size / 2;
  ctx.beginPath();
  ctx.lineWidth = Math.max(1.2, size * 0.08);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (id === "circle") {
    ctx.arc(cx, cy, radius * 0.72, 0, Math.PI * 2);
  } else if (id === "square") {
    const side = radius * 1.28;
    ctx.rect(cx - side / 2, cy - side / 2, side, side);
  } else if (id === "triangle") {
    ctx.moveTo(cx, cy - radius * 0.78);
    ctx.lineTo(cx - radius * 0.74, cy + radius * 0.62);
    ctx.lineTo(cx + radius * 0.74, cy + radius * 0.62);
    ctx.closePath();
  } else if (id === "diamond") {
    ctx.moveTo(cx, cy - radius * 0.82);
    ctx.lineTo(cx + radius * 0.7, cy);
    ctx.lineTo(cx, cy + radius * 0.82);
    ctx.lineTo(cx - radius * 0.7, cy);
    ctx.closePath();
  } else if (id === "star") {
    for (let index = 0; index < 10; index += 1) {
      const pointRadius = index % 2 === 0 ? radius * 0.82 : radius * 0.36;
      const angle = -Math.PI / 2 + index * (Math.PI / 5);
      const x = cx + pointRadius * Math.cos(angle);
      const y = cy + pointRadius * Math.sin(angle);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  } else if (id === "heart") {
    ctx.moveTo(cx, cy + radius * 0.7);
    ctx.bezierCurveTo(
      cx - radius,
      cy + radius * 0.1,
      cx - radius * 0.7,
      cy - radius * 0.7,
      cx,
      cy - radius * 0.2,
    );
    ctx.bezierCurveTo(
      cx + radius * 0.7,
      cy - radius * 0.7,
      cx + radius,
      cy + radius * 0.1,
      cx,
      cy + radius * 0.7,
    );
  } else if (id === "plus") {
    const arm = radius * 0.22;
    const reach = radius * 0.78;
    ctx.rect(cx - arm, cy - reach, arm * 2, reach * 2);
    ctx.rect(cx - reach, cy - arm, reach * 2, arm * 2);
  } else if (id === "drop") {
    ctx.moveTo(cx, cy - radius * 0.8);
    ctx.bezierCurveTo(
      cx + radius * 0.7,
      cy,
      cx + radius * 0.55,
      cy + radius * 0.75,
      cx,
      cy + radius * 0.75,
    );
    ctx.bezierCurveTo(
      cx - radius * 0.55,
      cy + radius * 0.75,
      cx - radius * 0.7,
      cy,
      cx,
      cy - radius * 0.8,
    );
  } else {
    ctx.arc(cx, cy, radius * 0.5, 0, Math.PI * 2);
  }
  ctx.stroke();
}

function paintSheetPreview(
  canvas: HTMLCanvasElement,
  drawing: MysteryDrawing,
  sheet: MysterySheet,
  variant: SheetVariant,
  cellPx: number,
) {
  const width = cellPx * sheet.cols;
  const height = cellPx * sheet.rows;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const colors = new Map(drawing.palette.map((color) => [color.key, color.hex]));
  const colored = variant === "corrige";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  for (const cell of sheet.cells) {
    const color = colors.get(cell.colorKey) ?? "#ffffff";
    ctx.fillStyle =
      cell.role === "background"
        ? "#ffffff"
        : cell.role === "outline" || colored
          ? color
          : "#ffffff";
    ctx.fillRect(cell.col * cellPx, cell.row * cellPx, cellPx, cellPx);
  }

  const at = new Map(sheet.cells.map((cell) => [`${cell.row}:${cell.col}`, cell]));
  const zoneEdge = (row: number, col: number, otherRow: number, otherCol: number) =>
    shouldDrawZoneEdge(at.get(`${row}:${col}`), at.get(`${otherRow}:${otherCol}`));

  ctx.strokeStyle = "#D5D9E4";
  ctx.lineWidth = Math.max(1, cellPx * 0.045);
  ctx.beginPath();
  for (const cell of sheet.cells) {
    if (!shouldDrawLightGrid(cell.role, sheet.lightGrid)) continue;
    const x = cell.col * cellPx;
    const y = cell.row * cellPx;
    ctx.rect(x, y, cellPx, cellPx);
  }
  ctx.stroke();

  ctx.strokeStyle = "#3A4468";
  ctx.lineWidth = Math.max(1.25, cellPx * 0.07);
  ctx.beginPath();
  for (const cell of sheet.cells) {
    const x = cell.col * cellPx;
    const y = cell.row * cellPx;
    if (zoneEdge(cell.row, cell.col, cell.row - 1, cell.col)) {
      ctx.moveTo(x, y);
      ctx.lineTo(x + cellPx, y);
    }
    if (zoneEdge(cell.row, cell.col, cell.row, cell.col - 1)) {
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + cellPx);
    }
    if (zoneEdge(cell.row, cell.col, cell.row, cell.col + 1)) {
      ctx.moveTo(x + cellPx, y);
      ctx.lineTo(x + cellPx, y + cellPx);
    }
    if (zoneEdge(cell.row, cell.col, cell.row + 1, cell.col)) {
      ctx.moveTo(x, y + cellPx);
      ctx.lineTo(x + cellPx, y + cellPx);
    }
  }
  ctx.stroke();

  const cellMm = gridCellMm(sheet.cols, sheet.rows, sheet.cellSize, sheet.legend.length);

  const measure = (text: string, fontPx: number) => {
    ctx.font = previewFont(fontPx);
    return ctx.measureText(text).width;
  };

  for (const cell of sheet.cells) {
    if (colored || !cell.anchor) continue;
    const color = colors.get(cell.colorKey) ?? "#ffffff";
    const ink = cell.role === "outline" ? "#ffffff" : colored ? inkFor(color) : "#1c2857";
    const rect = zoneRectPx(
      cell.col,
      cell.row,
      cell.boxLeft,
      cell.boxUp,
      cell.spanW,
      cell.spanH,
      cellPx,
    );
    const lines = cell.labelLines.length > 0 ? cell.labelLines : cell.label ? [cell.label] : [];
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.width, rect.height);
    ctx.clip();

    if (cell.symbol && sheet.promptKind === "symbol") {
      const box = labelBoxPx(cell.spanW, cell.spanH, cellPx, cellMm);
      ctx.strokeStyle = ink;
      traceSymbol(
        ctx,
        cell.symbol,
        rect.x + rect.width / 2,
        rect.y + rect.height / 2,
        Math.min(box.width, box.height) * 0.72,
      );
      ctx.restore();
      continue;
    }

    if (lines.length === 0) {
      ctx.restore();
      continue;
    }

    const fontPx = previewFontPx(lines, cell.spanW, cell.spanH, cellPx, cellMm, measure);
    ctx.fillStyle = ink;
    ctx.font = previewFont(fontPx);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const gap = fontPx * 1.22;
    const total = lines.length * gap;
    let cursor = rect.y + rect.height / 2 - total / 2 + gap / 2;
    const centerX = rect.x + rect.width / 2;
    for (const line of lines) {
      ctx.fillText(line, centerX, cursor);
      cursor += gap;
    }
    ctx.restore();
  }
}

function SheetPreview({
  drawing,
  sheet,
  variant,
}: {
  drawing: MysteryDrawing;
  sheet: MysterySheet;
  variant: SheetVariant;
}) {
  const colored = variant === "corrige";
  const minCell = sheet.cellSize === "s" ? 16 : sheet.cellSize === "l" ? 34 : 24;
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [cellPx, setCellPx] = useState(minCell);

  useLayoutEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const update = () => {
      setCellPx(previewCellPx(node.clientWidth, sheet.cols, minCell));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [minCell, sheet.cols, sheet.rows, variant]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    paintSheetPreview(canvas, drawing, sheet, variant, cellPx);
  }, [cellPx, drawing, sheet, variant]);

  const width = cellPx * sheet.cols;
  const height = cellPx * sheet.rows;

  return (
    <div>
      <div ref={wrapRef} style={{ overflowX: "auto", paddingBottom: 4 }}>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={
            colored ? "Aperçu du corrigé en couleur" : "Aperçu de la fiche en noir et blanc"
          }
          style={{
            width,
            height,
            display: "block",
            margin: "0 auto",
            background: "#fff",
          }}
        />
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
        {sheet.legend.map((entry) => (
          <span
            key={entry.colorKey}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              background: "rgba(255,255,255,0.8)",
              border: "1px solid rgba(134,98,175,0.2)",
              borderRadius: 999,
              padding: "4px 10px",
              fontSize: 13,
              color: "#1c2857",
              fontWeight: 700,
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 16,
                height: 16,
                borderRadius: 4,
                background: entry.hex,
                border: "1px solid #243056",
                flex: "0 0 auto",
              }}
            />
            {entry.symbol && sheet.promptKind === "symbol" ? (
              <ColoriageSymbol id={entry.symbol} size={14} />
            ) : null}
            {entry.symbol && sheet.promptKind === "symbol"
              ? entry.colorName
              : `${entry.result}  ${entry.colorName}`}
          </span>
        ))}
      </div>
    </div>
  );
}

const cardStyle = {
  background: "rgba(255,255,255,0.72)",
  border: "1px solid rgba(255,255,255,0.85)",
  boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
  borderRadius: 16,
  padding: 18,
} as const;

export function ColoriageAtelier() {
  const premium = usePremium();
  const [levelId, setLevelId] = useState<LevelId>("PS");
  const [drawingId, setDrawingId] = useState(() => fallbackDrawing()?.id ?? "");
  const [promptKind, setPromptKind] = useState<PromptKind>("number");
  const [seed, setSeed] = useState(1);
  const [variant, setVariant] = useState<SheetVariant>("eleve");
  const [busy, setBusy] = useState<BusyState>(null);
  const [notice, setNotice] = useState("");
  const [noticeProblem, setNoticeProblem] = useState(false);
  const [importError, setImportError] = useState("");
  const [imported, setImported] = useState<MysteryDrawing[]>([]);
  const [simplify, setSimplify] = useState<SimplifyMode>(defaultSimplify("PS"));
  const [cellSize, setCellSize] = useState<CellSizeId>("l");
  const [backgroundByDrawing, setBackgroundByDrawing] = useState<Record<string, string | null>>({});
  const [outlineBlack, setOutlineBlack] = useState(true);
  const [lightGrid, setLightGrid] = useState(true);

  const level = getLevel(levelId);
  const choices = promptKindsForLevel(levelId);
  const activeKind = choices.some((choice) => choice.id === promptKind)
    ? promptKind
    : choices[0].id;
  const drawings = useMemo(
    () =>
      [...DRAWINGS, ...imported].filter((item) =>
        isDrawingUnlocked(item, teacherColoriageEntitlements(premium)),
      ),
    [imported, premium],
  );
  const drawing =
    drawings.find((item) => item.id === drawingId) ??
    drawings.find((item) => item.id === "vache") ??
    drawings[0] ??
    null;

  useEffect(() => {
    if (drawings.some((item) => item.id === drawingId)) return;
    const next = drawings.find((item) => item.id === "vache") ?? drawings[0];
    if (!next) return;
    setDrawingId(next.id);
    setNoticeProblem(false);
    setNotice("Ce dessin n'est plus au catalogue. Un autre dessin est affiché.");
  }, [drawingId, drawings]);
  const detectedBackground = drawing ? chooseBackgroundKey(drawing.rows, drawing.palette) : null;
  const backgroundKey =
    drawing && Object.prototype.hasOwnProperty.call(backgroundByDrawing, drawing.id)
      ? backgroundByDrawing[drawing.id]
      : detectedBackground;

  const preview = useMemo(() => {
    if (!drawing) {
      return { sheet: null as MysterySheet | null, error: "" };
    }
    try {
      return {
        sheet: generateMysterySheet({
          drawing,
          levelId,
          promptKind: activeKind,
          seed,
          simplify,
          cellSize,
          backgroundKey,
          outlineBlack,
          lightGrid,
          entitlements: teacherColoriageEntitlements(premium),
        }),
        error: "",
      };
    } catch (error) {
      return {
        sheet: null,
        error:
          error instanceof ColoriageError ? error.message : "La fiche n'a pas pu être préparée.",
      };
    }
  }, [
    activeKind,
    backgroundKey,
    cellSize,
    drawing,
    levelId,
    lightGrid,
    outlineBlack,
    premium,
    seed,
    simplify,
  ]);
  const sheet = preview.sheet;

  function downloadExample() {
    const blob = new Blob([pixelSecretExampleJson()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "modele-pixelsecret.json";
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function importDrawing(file: File) {
    setNotice("");
    setImportError("");
    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch {
      setImportError(
        "Ce fichier n'est pas un JSON valide. Vérifie les accolades, les guillemets et les virgules.",
      );
      return;
    }

    try {
      const parsed = drawingFromPixelSecret(data);
      const nextDrawing = { ...parsed, id: `importe-${Date.now()}` };
      setImported((current) => [...current, nextDrawing]);
      setDrawingId(nextDrawing.id);
      setVariant("eleve");
      setSimplify(defaultSimplify(levelId));
      if (level.group === "maternelle") {
        setCellSize("l");
      }
      setNoticeProblem(false);
      setNotice("Le dessin importé est prêt. Tu peux régler le niveau, la consigne et les zones.");
    } catch (error) {
      setImportError(
        error instanceof ColoriageError
          ? error.message
          : "Ce JSON n'a pas pu être lu. Utilise le modèle PixelSecret.",
      );
    }
  }

  async function download(nextVariant: SheetVariant) {
    if (!drawing || !sheet) {
      return;
    }
    setBusy(nextVariant);
    setNotice("");
    setNoticeProblem(false);
    try {
      const { buildMysteryPdf, mysteryPdfFileName } = await import("@/lib/coloriages/pdf");
      const bytes = buildMysteryPdf(drawing, sheet, nextVariant);
      const blob = new Blob([bytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = mysteryPdfFileName(drawing, sheet, nextVariant);
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice(nextVariant === "corrige" ? "Le corrigé est prêt." : "La fiche est prête.");
    } catch {
      setNoticeProblem(true);
      setNotice("Le PDF n'a pas pu être préparé. Réessaie dans un instant.");
    } finally {
      setBusy(null);
    }
  }

  async function addToMonPdf(nextVariant: SheetVariant) {
    if (!drawing || !sheet) {
      return;
    }
    setBusy(nextVariant === "corrige" ? "add-corrige" : "add-eleve");
    setNotice("");
    setNoticeProblem(false);
    try {
      const { buildMysteryPdf } = await import("@/lib/coloriages/pdf");
      const bytes = buildMysteryPdf(drawing, sheet, nextVariant);
      const result = await addAtelierFicheToMonPdf({
        atelier: "coloriage",
        title: drawing.title,
        variant: nextVariant,
        bytes,
      });
      setNoticeProblem(!result.ok);
      setNotice(result.message);
    } catch {
      setNoticeProblem(true);
      setNotice("Le PDF n'a pas pu être préparé. Réessaie dans un instant.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="coloriage-layout">
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <section style={cardStyle}>
          <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
            1. Le niveau
          </h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {LEVELS.map((item) => {
              const selected = item.id === levelId;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    if (item.id === "PS" && levelId !== "PS") setOutlineBlack(true);
                    setLevelId(item.id);
                    setSimplify(defaultSimplify(item.id));
                    setVariant("eleve");
                  }}
                  style={{
                    borderRadius: 999,
                    border: selected ? "2px solid #8662af" : "1px solid rgba(134,98,175,0.25)",
                    background: selected ? "rgba(134,98,175,0.14)" : "#fff",
                    color: selected ? "#5b3d86" : "#1c2857",
                    fontWeight: 800,
                    fontSize: 13,
                    padding: "8px 12px",
                    cursor: "pointer",
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <p className="text-xs" style={{ color: "#64748b", margin: "10px 0 0" }}>
            {level.group === "maternelle"
              ? "Le niveau règle la difficulté. Un grand dessin peut être simplifié en zones."
              : "Le CP et le CE commencent avec des blocs de 2×2, pour alléger les calculs."}
          </p>
        </section>

        <section style={cardStyle}>
          <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
            2. Le dessin
          </h2>
          <p className="text-xs" style={{ color: "#64748b", margin: "0 0 10px" }}>
            Choisis un dessin intégré, ou importe un JSON PixelSecret.
          </p>
          <div className="coloriage-drawings">
            {drawings.map((item) => {
              const selected = item.id === drawing?.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setDrawingId(item.id)}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 6,
                    borderRadius: 14,
                    border: selected ? "2px solid #8662af" : "1px solid rgba(134,98,175,0.18)",
                    background: selected ? "rgba(134,98,175,0.08)" : "rgba(255,255,255,0.85)",
                    padding: 8,
                    cursor: "pointer",
                    color: "#1c2857",
                  }}
                >
                  <PixelPreview drawing={item} />
                  <span style={{ fontSize: 12, fontWeight: 800, textAlign: "center" }}>
                    {item.title}
                  </span>
                  <span style={{ fontSize: 11, color: "#8662af", fontWeight: 700 }}>
                    {item.id.startsWith("importe-") ? "Importé" : item.themeLabel}
                  </span>
                </button>
              );
            })}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
            <label
              style={{
                display: "inline-flex",
                borderRadius: 999,
                border: "1px solid rgba(134,98,175,0.35)",
                background: "#fff",
                color: "#5b3d86",
                fontWeight: 800,
                fontSize: 13,
                padding: "8px 12px",
                cursor: "pointer",
              }}
            >
              Importer un JSON
              <input
                type="file"
                accept="application/json,.json"
                aria-label="Importer un dessin JSON"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) {
                    void importDrawing(file);
                  }
                }}
                style={{ display: "none" }}
              />
            </label>
            <button
              type="button"
              onClick={downloadExample}
              style={{
                borderRadius: 999,
                border: "1px solid rgba(134,98,175,0.35)",
                background: "#fff",
                color: "#5b3d86",
                fontWeight: 800,
                fontSize: 13,
                padding: "8px 12px",
                cursor: "pointer",
              }}
            >
              Télécharger un modèle
            </button>
          </div>
          <div
            style={{
              marginTop: 12,
              borderRadius: 12,
              background: "rgba(255,255,255,0.8)",
              border: "1px solid rgba(134,98,175,0.18)",
              padding: "10px 12px",
            }}
          >
            <p className="text-xs" style={{ color: "#1c2857", margin: 0, fontWeight: 800 }}>
              Format PixelSecret
            </p>
            <p
              className="text-xs"
              style={{ color: "#64748b", margin: "6px 0 0", lineHeight: 1.45 }}
            >
              Le fichier est un objet JSON. rows et cols donnent la taille. grid liste les cases,
              ligne par ligne : un indice de couleur par case, soit rows fois cols nombres. palette
              associe chaque indice à un code hexadécimal. Chaque nombre de la grille doit figurer
              dans la palette. Le 0 n&apos;est pas une case vide. Tu peux dessiner l&apos;image dans
              PixelSecret, puis exporter ce JSON. Le modèle ci-dessous est prêt à importer.
            </p>
            <pre
              style={{
                margin: "8px 0 0",
                padding: 8,
                borderRadius: 8,
                background: "#f8f5fb",
                color: "#1c2857",
                fontSize: 11,
                lineHeight: 1.4,
                overflowX: "auto",
              }}
            >{`{
  "rows": 2,
  "cols": 2,
  "grid": [1, 2, 2, 1],
  "palette": { "1": "#F6C431", "2": "#1A1A2E" }
}`}</pre>
            {importError ? (
              <p className="text-xs" role="alert" style={{ color: "#9a3412", margin: "8px 0 0" }}>
                {importError}
              </p>
            ) : null}
          </div>
        </section>

        <section style={cardStyle}>
          <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
            3. La consigne
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {choices.map((choice) => {
              const selected = choice.id === activeKind;
              return (
                <button
                  key={choice.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setPromptKind(choice.id)}
                  style={{
                    textAlign: "left",
                    borderRadius: 12,
                    border: selected ? "2px solid #8662af" : "1px solid rgba(134,98,175,0.2)",
                    background: selected ? "rgba(134,98,175,0.12)" : "#fff",
                    padding: "10px 12px",
                    cursor: "pointer",
                  }}
                >
                  <span
                    style={{ display: "block", fontWeight: 800, color: "#1c2857", fontSize: 14 }}
                  >
                    {choice.label}
                  </span>
                  <span style={{ display: "block", color: "#64748b", fontSize: 12, marginTop: 2 }}>
                    {choice.hint}
                  </span>
                </button>
              );
            })}
          </div>
          {activeKind === "addition" ||
          activeKind === "subtraction" ||
          activeKind === "multiplication" ? (
            <button
              type="button"
              onClick={() => setSeed((current) => current + 1)}
              style={{
                marginTop: 12,
                border: "none",
                background: "transparent",
                color: "#6b4d91",
                fontWeight: 800,
                fontSize: 13,
                cursor: "pointer",
                padding: 0,
              }}
            >
              Autres calculs
            </button>
          ) : null}
        </section>

        <section style={cardStyle}>
          <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
            4. Le rendu
          </h2>
          <p className="text-xs" style={{ color: "#64748b", margin: "0 0 8px" }}>
            Taille des cases
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {(
              [
                ["s", "Petites"],
                ["m", "Moyennes"],
                ["l", "Grandes"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={cellSize === id}
                onClick={() => setCellSize(id)}
                style={toggleStyle(cellSize === id)}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-xs" style={{ color: "#64748b", margin: "12px 0 8px" }}>
            Couleur du fond
          </p>
          <select
            aria-label="Couleur du fond"
            value={backgroundKey ?? ""}
            disabled={!drawing}
            onChange={(event) => {
              if (!drawing) return;
              const value = event.target.value;
              setBackgroundByDrawing((current) => ({
                ...current,
                [drawing.id]: value === "" ? null : value,
              }));
            }}
            style={{
              borderRadius: 12,
              border: "1px solid rgba(134,98,175,0.35)",
              background: "#fff",
              color: "#1c2857",
              fontWeight: 700,
              fontSize: 13,
              padding: "8px 12px",
              maxWidth: "100%",
            }}
          >
            <option value="">Aucun fond</option>
            {(drawing?.palette ?? []).map((color) => (
              <option key={color.key} value={color.key}>
                {color.name}
                {color.key === detectedBackground ? " (détectée)" : ""}
              </option>
            ))}
          </select>
          <p className="text-xs" style={{ color: "#64748b", margin: "8px 0 0" }}>
            {backgroundKey
              ? `La couleur « ${
                  drawing?.palette.find((color) => color.key === backgroundKey)?.name ?? "fond"
                } » reste sans consigne. Le blanc n'est jamais une couleur à colorier : les zones blanches restent blanches, sans signe, sans chiffre et sans calcul, et le blanc n'apparaît pas dans la légende. Le menu affiche d'abord la couleur détectée. L'aperçu et le PDF suivent ce choix tout de suite.`
              : "Aucun fond supplémentaire : le blanc reste non coloriable, sans consigne et hors légende. Les autres couleurs reçoivent un signe, un chiffre ou un calcul, sauf le noir si les contours sont déjà coloriés. L'aperçu et le PDF suivent ce choix tout de suite."}
          </p>
          <p className="text-xs" style={{ color: "#64748b", margin: "12px 0 8px" }}>
            Simplification
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {(
              [
                ["off", "Aucune"],
                ["block2", "Blocs 2×2"],
                ["block3", "Blocs 3×3"],
                ["regions", "Régions"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={simplify === id}
                onClick={() => setSimplify(id)}
                style={toggleStyle(simplify === id)}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-xs" style={{ color: "#64748b", margin: "10px 0 0" }}>
            {simplify === "off"
              ? "Chaque pixel garde sa propre case."
              : simplify === "block2"
                ? "Les pixels de la même couleur sont regroupés en blocs de 2×2. Un seul calcul par bloc."
                : simplify === "block3"
                  ? "Les pixels de la même couleur sont regroupés en blocs de 3×3. Un seul calcul par bloc."
                  : "Les pixels voisins de la même couleur forment une grande zone, avec un seul chiffre ou calcul."}
          </p>
          <div style={{ marginTop: 14 }}>
            <p className="text-xs" style={{ color: "#64748b", margin: "0 0 8px" }}>
              Contours
            </p>
            <label
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
                color: "#1c2857",
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              <input
                type="checkbox"
                checked={outlineBlack}
                onChange={(event) => setOutlineBlack(event.target.checked)}
                style={{ marginTop: 2 }}
              />
              Les contours noirs sont déjà coloriés
            </label>
            <p className="text-xs" style={{ color: "#64748b", margin: "8px 0 0" }}>
              Les traits noirs restent noirs, sans consigne et hors légende, sauf s&apos;ils sont
              choisis comme couleur du fond. Décoche seulement si tu veux que le noir soit une
              couleur à colorier. En petite section, une zone trop fine partage sa consigne avec la
              zone voisine de la même couleur.
            </p>
            <label
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
                color: "#1c2857",
                fontSize: 13,
                fontWeight: 700,
                marginTop: 14,
              }}
            >
              <input
                type="checkbox"
                checked={lightGrid}
                onChange={(event) => setLightGrid(event.target.checked)}
                style={{ marginTop: 2 }}
              />
              Grille gris clair dans les zones
            </label>
            <p className="text-xs" style={{ color: "#64748b", margin: "8px 0 0" }}>
              Cochée : un trait gris clair sépare les cases à l&apos;intérieur de chaque zone.
              Décochée : on ne garde que les traits plus marqués en limite de zone, et les contours
              noirs. L&apos;aperçu et le PDF suivent ce choix tout de suite.
            </p>
          </div>
        </section>
      </div>

      <section style={{ ...cardStyle, display: "flex", flexDirection: "column", gap: 14 }}>
        <div
          style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}
        >
          <div>
            <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: 0 }}>
              Aperçu
            </h2>
            <p className="text-xs" style={{ color: "#64748b", margin: "4px 0 0" }}>
              {drawing
                ? `${drawing.title}, ${level.label.toLowerCase()}.${
                    sheet
                      ? ` ${sheet.cells.filter((cell) => cell.anchor).length} zone${
                          sheet.cells.filter((cell) => cell.anchor).length > 1 ? "s" : ""
                        } à colorier.`
                      : ""
                  }`
                : "Choisis un dessin pour préparer la fiche."}
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              aria-pressed={variant === "eleve"}
              onClick={() => setVariant("eleve")}
              style={toggleStyle(variant === "eleve")}
            >
              Fiche élève
            </button>
            <button
              type="button"
              aria-pressed={variant === "corrige"}
              onClick={() => setVariant("corrige")}
              style={toggleStyle(variant === "corrige")}
            >
              Corrigé
            </button>
          </div>
        </div>

        {drawing ? (
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <PixelPreview drawing={drawing} size={84} />
            <p className="text-sm" style={{ color: "#475569", margin: 0 }}>
              {variant === "corrige"
                ? "Le corrigé montre le dessin en couleur."
                : "La fiche élève reste en noir et blanc, pour l'impression."}
            </p>
          </div>
        ) : null}

        {preview.error ? (
          <p className="text-sm" style={{ color: "#9a3412", margin: 0 }}>
            {preview.error}
          </p>
        ) : null}

        {drawing && sheet ? (
          <SheetPreview drawing={drawing} sheet={sheet} variant={variant} />
        ) : null}

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button
            type="button"
            disabled={!sheet || busy !== null}
            onClick={() => void download("eleve")}
            style={primaryButtonStyle}
          >
            {busy === "eleve" ? "Préparation..." : "Télécharger la fiche"}
          </button>
          <button
            type="button"
            disabled={!sheet || busy !== null}
            onClick={() => void download("corrige")}
            style={goldButtonStyle}
          >
            {busy === "corrige" ? "Préparation..." : "Télécharger le corrigé"}
          </button>
          <MonPdfAddButtons
            disabled={!sheet || busy !== null}
            busy={busy}
            onAdd={(variant) => void addToMonPdf(variant)}
          />
        </div>
        <p
          className="text-xs"
          style={{
            color: notice ? (noticeProblem ? "#9a3412" : "#2d9c7a") : "#94a3b8",
            margin: 0,
            minHeight: 16,
          }}
        >
          {notice || "Format A4, prêt à imprimer."}
        </p>
      </section>
    </div>
  );
}

function toggleStyle(selected: boolean) {
  return {
    borderRadius: 999,
    border: selected ? "2px solid #8662af" : "1px solid rgba(134,98,175,0.25)",
    background: selected ? "#8662af" : "#fff",
    color: selected ? "#fff" : "#1c2857",
    fontWeight: 800,
    fontSize: 13,
    padding: "8px 12px",
    cursor: "pointer",
  } as const;
}

const primaryButtonStyle = {
  border: "none",
  borderRadius: 12,
  background: "linear-gradient(135deg,#8662af,#6b4d91)",
  color: "#fff",
  fontWeight: 800,
  fontSize: 14,
  padding: "10px 16px",
  cursor: "pointer",
} as const;

const goldButtonStyle = {
  border: "none",
  borderRadius: 12,
  background: "#f7c948",
  color: "#1c2857",
  fontWeight: 800,
  fontSize: 14,
  padding: "10px 16px",
  cursor: "pointer",
} as const;
