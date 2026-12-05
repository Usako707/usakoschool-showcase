"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";

import { CURSIVE_FONT, PreviewFrame } from "@/components/teacher/atelier-ui";
import { cursiveImagesFor } from "@/components/teacher/cursive-images";
import { readDataImageSize } from "@/lib/fiches/image-fit";
import { isTeacherImageUrl, REMOVED_IMAGE_LABEL } from "@/lib/teacher-images/format";
import { vocabInstruction } from "@/lib/vocabulaire/script";
import type { FicheVariant, VocabCard, VocabSheet } from "@/lib/vocabulaire/types";
import {
  PREVIEW_CURSIVE_MAX_PX,
  PREVIEW_FONT_MIN_PX,
  PREVIEW_TEXT_MAX_PX,
  sharedCursiveScale,
  sharedFontSize,
  type WordFit,
} from "@/lib/vocabulaire/word-size";

const WORD_SLOT_PX = 64;

function wordStyle(sheet: VocabSheet): CSSProperties {
  return {
    fontWeight: sheet.script === "cursive" ? 400 : 800,
    fontSize: sheet.script === "cursive" ? 30 : 18,
    fontFamily: sheet.script === "cursive" ? CURSIVE_FONT : "inherit",
    fontFeatureSettings:
      sheet.script === "cursive" ? '"calt" 1, "init" 1, "medi" 1, "fina" 1, "rlig" 1' : "normal",
    lineHeight: 1.15,
    textAlign: "center",
  };
}

function Picture({ card }: { card: VocabCard }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const removed = card.imageRemoved || !card.imageUrl || failedUrl === card.imageUrl;
  if (removed) {
    return (
      <span
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: "100%",
          height: 94,
          color: "#64748b",
          fontSize: 13,
          fontWeight: 700,
          textAlign: "center",
          padding: "0 8px",
        }}
      >
        {REMOVED_IMAGE_LABEL}
      </span>
    );
  }
  return (
    <Image
      src={card.imageUrl}
      alt={card.label}
      width={168}
      height={94}
      sizes="168px"
      unoptimized={isTeacherImageUrl(card.imageUrl)}
      onError={() => setFailedUrl(card.imageUrl)}
      style={{ width: "100%", height: 94, objectFit: "contain" }}
    />
  );
}

const gridStyle = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
  gap: 14,
} as const;

const cardStyle = {
  border: "1px solid #243056",
  borderRadius: 12,
  padding: 10,
  display: "flex",
  flexDirection: "column" as const,
  alignItems: "stretch",
  gap: 8,
  background: "#fff",
};

const pasteStyle: CSSProperties = {
  border: "1.5px dashed #243056",
  borderRadius: 10,
  minHeight: 52,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "6px 8px",
  background: "#fff",
};

function useCursiveImages(words: readonly string[]) {
  const key = words.join("\u0000");
  const [images, setImages] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!key) return;
    let cancel = false;
    cursiveImagesFor(key.split("\u0000"))
      .then((next) => {
        if (!cancel) setImages(next);
      })
      .catch(() => {
        if (!cancel) setImages({});
      });
    return () => {
      cancel = true;
    };
  }, [key]);
  return images;
}

const wordSlotStyle: CSSProperties = {
  width: "100%",
  height: WORD_SLOT_PX,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  overflow: "hidden",
};

function Word({
  sheet,
  value,
  images,
  fit,
}: {
  sheet: VocabSheet;
  value: string;
  images: Record<string, string>;
  fit: WordFit;
}) {
  const src = sheet.script === "cursive" ? images[value] : undefined;
  const size = src && fit.cursiveScale > 0 ? readDataImageSize(src) : null;
  if (src && size) {
    const width = Math.max(1, Math.floor(size.width * fit.cursiveScale));
    const height = Math.max(1, Math.floor(size.height * fit.cursiveScale));
    return (
      <span
        role="img"
        aria-label={value}
        style={{
          display: "block",
          width,
          height,
          flexShrink: 0,
          backgroundImage: `url("${src}")`,
          backgroundRepeat: "no-repeat",
          backgroundPosition: "center",
          backgroundSize: `${width}px ${height}px`,
        }}
      />
    );
  }
  return (
    <span style={{ ...wordStyle(sheet), fontSize: fit.fontSize, whiteSpace: "nowrap" }}>
      {value}
    </span>
  );
}

function useSheetWordFit(
  sheet: VocabSheet,
  cursiveImages: Record<string, string>,
  rootRef: { current: HTMLElement | null },
) {
  const maxFont = sheet.script === "cursive" ? PREVIEW_CURSIVE_MAX_PX : PREVIEW_TEXT_MAX_PX;
  const [fit, setFit] = useState<WordFit>({ fontSize: maxFont, cursiveScale: 0 });

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const measure = () => {
      const slots = root.querySelectorAll<HTMLElement>("[data-word-box]");
      let width = Number.POSITIVE_INFINITY;
      let height = Number.POSITIVE_INFINITY;
      slots.forEach((slot) => {
        width = Math.min(width, slot.clientWidth);
        height = Math.min(height, slot.clientHeight);
      });
      const words = [
        ...new Set([
          ...sheet.cards.map((card) => card.formatted),
          ...sheet.labels.map((label) => label.formatted),
        ]),
      ];
      const box =
        Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0
          ? { w: Math.max(1, width - 4), h: Math.max(1, height - 2) }
          : { w: 0, h: 0 };
      let widest = 0;
      if (box.w > 0) {
        for (const word of words) {
          widest = Math.max(widest, measurePreviewText(word, maxFont, sheet));
        }
      }
      const images: { width: number; height: number }[] = [];
      if (sheet.script === "cursive") {
        for (const word of words) {
          const src = cursiveImages[word];
          if (!src) continue;
          const size = readDataImageSize(src);
          if (size) images.push(size);
        }
      }
      const next: WordFit = {
        fontSize: sharedFontSize({
          maxSize: maxFont,
          minSize: PREVIEW_FONT_MIN_PX,
          boxWidth: box.w,
          textWidthAtMax: widest,
        }),
        cursiveScale: sharedCursiveScale(box, images),
      };
      setFit((current) =>
        current.fontSize === next.fontSize && current.cursiveScale === next.cursiveScale
          ? current
          : next,
      );
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [cursiveImages, maxFont, rootRef, sheet]);

  return fit;
}

function measurePreviewText(value: string, fontSize: number, sheet: VocabSheet): number {
  const probe = document.createElement("span");
  const style = wordStyle(sheet);
  probe.textContent = value;
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  probe.style.whiteSpace = "nowrap";
  probe.style.fontSize = `${fontSize}px`;
  probe.style.fontWeight = String(style.fontWeight ?? 800);
  probe.style.fontFamily = String(style.fontFamily ?? "inherit");
  probe.style.fontFeatureSettings = String(style.fontFeatureSettings ?? "normal");
  document.body.append(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width;
}

export function VocabPreview({ sheet, variant }: { sheet: VocabSheet; variant: FicheVariant }) {
  const answered = variant === "corrige";
  const cursiveWords = useMemo(
    () =>
      sheet.script === "cursive"
        ? [
            ...new Set(
              sheet.cards
                .map((card) => card.formatted)
                .concat(sheet.labels.map((label) => label.formatted)),
            ),
          ]
        : [],
    [sheet],
  );
  const cursiveImages = useCursiveImages(cursiveWords);
  const fitRootRef = useRef<HTMLDivElement>(null);
  const fit = useSheetWordFit(sheet, cursiveImages, fitRootRef);
  const scriptName =
    sheet.script === "capitales" ? "Capitales" : sheet.script === "cursive" ? "Cursive" : "Script";

  return (
    <PreviewFrame
      title={answered ? `Corrigé. ${sheet.title}` : sheet.title}
      subtitle={`${sheet.themeTitle}. ${scriptName}.`}
      instruction={vocabInstruction(sheet.mode, variant)}
      nameLabel={answered ? null : "Prénom : ........................"}
    >
      <div ref={fitRootRef}>
        {sheet.mode === "relier" ? (
          <RelierColumns
            sheet={sheet}
            answered={answered}
            cursiveImages={cursiveImages}
            fit={fit}
          />
        ) : null}

        {sheet.mode === "etiquettes" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <strong>Images</strong>
            <div style={gridStyle}>
              {sheet.cards.map((card) => (
                <div key={card.id} style={cardStyle}>
                  <Picture card={card} />
                  <div style={pasteStyle}>
                    {answered ? (
                      <span data-word-box="" style={wordSlotStyle}>
                        <Word
                          sheet={sheet}
                          value={card.formatted}
                          images={cursiveImages}
                          fit={fit}
                        />
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
            {answered ? null : (
              <>
                <strong>Étiquettes à découper</strong>
                <div style={gridStyle}>
                  {sheet.labels.map((label, index) => (
                    <div key={`${label.cardId}-${index}`} style={pasteStyle}>
                      <span data-word-box="" style={wordSlotStyle}>
                        <Word
                          sheet={sheet}
                          value={label.formatted}
                          images={cursiveImages}
                          fit={fit}
                        />
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        ) : null}

        {sheet.mode === "ecrire" ? (
          <Gallery sheet={sheet} showWord={answered} cursiveImages={cursiveImages} fit={fit} />
        ) : null}
      </div>
    </PreviewFrame>
  );
}

function Dot({ marker }: { marker: string }) {
  return (
    <span
      data-dot={marker}
      aria-hidden="true"
      style={{
        width: 14,
        height: 14,
        borderRadius: 999,
        background: "#1c2857",
        flexShrink: 0,
      }}
    />
  );
}

type GuideLine = { x1: number; y1: number; x2: number; y2: number };

function RelierColumns({
  sheet,
  answered,
  cursiveImages,
  fit,
}: {
  sheet: VocabSheet;
  answered: boolean;
  cursiveImages: Record<string, string>;
  fit: WordFit;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<GuideLine[]>([]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const measure = () => {
      if (!answered) {
        setLines([]);
        return;
      }
      const box = root.getBoundingClientRect();
      const next: GuideLine[] = [];
      for (const card of sheet.cards) {
        const from = root.querySelector(`[data-dot="image-${card.id}"]`);
        const to = root.querySelector(`[data-dot="word-${card.id}"]`);
        if (!(from instanceof HTMLElement) || !(to instanceof HTMLElement)) continue;
        const start = from.getBoundingClientRect();
        const end = to.getBoundingClientRect();
        next.push({
          x1: start.left + start.width / 2 - box.left,
          y1: start.top + start.height / 2 - box.top,
          x2: end.left + end.width / 2 - box.left,
          y2: end.top + end.height / 2 - box.top,
        });
      }
      setLines(next);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [answered, sheet]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.15fr) minmax(160px, 0.85fr)",
          columnGap: 48,
        }}
      >
        <strong>Images</strong>
        <strong>Mots</strong>
      </div>
      <div ref={rootRef} style={{ position: "relative" }}>
        <svg
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            pointerEvents: "none",
            overflow: "visible",
          }}
        >
          {lines.map((line, index) => (
            <line
              key={index}
              x1={line.x1}
              y1={line.y1}
              x2={line.x2}
              y2={line.y2}
              stroke="#1c2857"
              strokeWidth={2}
            />
          ))}
        </svg>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1.15fr) minmax(160px, 0.85fr)",
            columnGap: 48,
            rowGap: 12,
          }}
        >
          {sheet.cards.map((card, index) => (
            <div
              key={card.id}
              style={{
                ...cardStyle,
                gridColumn: 1,
                gridRow: index + 1,
                minHeight: 112,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <Picture card={card} />
              <Dot marker={`image-${card.id}`} />
            </div>
          ))}
          {sheet.labels.map((label, index) => (
            <div
              key={`${label.cardId}-${index}`}
              style={{
                border: "1px solid #243056",
                borderRadius: 12,
                minHeight: 112,
                gridColumn: 2,
                gridRow: index + 1,
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "8px 12px",
                background: "#fff",
              }}
            >
              <Dot marker={`word-${label.cardId}`} />
              <span
                data-word-box=""
                style={{ ...wordSlotStyle, flex: 1, width: "auto", minWidth: 0 }}
              >
                <Word sheet={sheet} value={label.formatted} images={cursiveImages} fit={fit} />
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Gallery({
  sheet,
  showWord,
  cursiveImages,
  fit,
}: {
  sheet: VocabSheet;
  showWord: boolean;
  cursiveImages: Record<string, string>;
  fit: WordFit;
}) {
  return (
    <div style={gridStyle}>
      {sheet.cards.map((card) => (
        <div key={card.id} style={{ ...cardStyle, alignItems: "center" }}>
          <Picture card={card} />
          {showWord ? (
            <span data-word-box="" style={wordSlotStyle}>
              <Word sheet={sheet} value={card.formatted} images={cursiveImages} fit={fit} />
            </span>
          ) : (
            <span style={{ width: "80%", borderBottom: "2px solid #1c2857", minHeight: 28 }} />
          )}
        </div>
      ))}
    </div>
  );
}
