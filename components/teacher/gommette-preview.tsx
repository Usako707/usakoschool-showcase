"use client";

import { useState } from "react";

import type { ImageSize } from "@/lib/fiches/image-fit";
import { dotPositions } from "@/lib/gommettes/dots";
import { getMathLevel } from "@/lib/gommettes/levels";
import { levelStickerFitCount, stickerRects } from "@/lib/gommettes/stamps";
import { mathInstruction } from "@/lib/gommettes/templates";
import type { CutPicture, FicheVariant, MathSheet } from "@/lib/gommettes/types";

import { PreviewFrame } from "@/components/teacher/atelier-ui";

function DotCluster({ count, color, filled }: { count: number; color: string; filled: boolean }) {
  const points = dotPositions(count);
  const radius = count <= 6 ? 8 : 6;
  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">
      {points.map((point, index) => (
        <circle
          key={`${point.x}-${point.y}-${index}`}
          cx={point.x * 100}
          cy={point.y * 100}
          r={radius}
          fill={filled ? color : "transparent"}
          stroke={color}
          strokeWidth={3}
        />
      ))}
    </svg>
  );
}

function MarkCluster({
  count,
  color,
  filled,
  imageUrl,
  fitCount,
}: {
  count: number;
  color: string;
  filled: boolean;
  imageUrl?: string;
  fitCount: number;
}) {
  const [natural, setNatural] = useState<ImageSize | null>(null);
  if (!imageUrl) {
    return <DotCluster count={count} color={color} filled={filled} />;
  }
  const ratio = natural ?? { width: 16, height: 9 };
  const rects = stickerRects(count, 100, 100, ratio, fitCount);
  return (
    <div aria-hidden="true" style={{ position: "relative", width: "100%", height: "100%" }}>
      {rects.map((rect, index) => (
        <img
          key={`${rect.x}-${rect.y}-${index}`}
          src={imageUrl}
          alt=""
          onLoad={(event) => {
            const width = event.currentTarget.naturalWidth;
            const height = event.currentTarget.naturalHeight;
            if (
              width > 0 &&
              height > 0 &&
              (width !== natural?.width || height !== natural?.height)
            ) {
              setNatural({ width, height });
            }
          }}
          style={{
            position: "absolute",
            left: `${rect.x}%`,
            top: `${rect.y}%`,
            width: `${rect.w}%`,
            height: `${rect.h}%`,
            objectFit: "contain",
            objectPosition: "center",
            opacity: filled ? 1 : 0.35,
          }}
        />
      ))}
    </div>
  );
}

function DominoFace({
  left,
  right,
  leftImageUrl,
  rightImageUrl,
  fitCount,
}: {
  left: number;
  right: number;
  leftImageUrl?: string;
  rightImageUrl?: string;
  fitCount: number;
}) {
  if (leftImageUrl || rightImageUrl) {
    return (
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          height: 78,
          border: "2px solid #243056",
          borderRadius: 8,
          background: "#fff",
          position: "relative",
        }}
      >
        <div style={{ position: "relative" }}>
          <MarkCluster
            count={left}
            color="#1c2857"
            filled
            imageUrl={leftImageUrl}
            fitCount={fitCount}
          />
        </div>
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: 6,
            bottom: 6,
            width: 2,
            background: "#243056",
          }}
        />
        <div style={{ position: "relative" }}>
          <MarkCluster
            count={right}
            color="#1c2857"
            filled
            imageUrl={rightImageUrl}
            fitCount={fitCount}
          />
        </div>
      </div>
    );
  }
  return <PlainDomino left={left} right={right} />;
}

function PlainDomino({ left, right }: { left: number; right: number }) {
  return (
    <svg viewBox="0 0 160 78" width="100%" height="78" aria-hidden="true">
      <rect
        x="1.5"
        y="1.5"
        width="157"
        height="75"
        rx="8"
        fill="#fff"
        stroke="#243056"
        strokeWidth="2"
      />
      <line x1="80" y1="8" x2="80" y2="70" stroke="#243056" strokeWidth="2" />
      {dotPositions(left).map((point, index) => (
        <circle
          key={`l-${index}`}
          cx={8 + point.x * 64}
          cy={8 + point.y * 62}
          r="5"
          fill="#1c2857"
        />
      ))}
      {dotPositions(right).map((point, index) => (
        <circle
          key={`r-${index}`}
          cx={88 + point.x * 64}
          cy={8 + point.y * 62}
          r="5"
          fill="#1c2857"
        />
      ))}
    </svg>
  );
}

function AnswerSlot({ value }: { value: string }) {
  return (
    <div
      style={{
        minWidth: 72,
        borderBottom: "2px solid #1c2857",
        textAlign: "center",
        fontWeight: 800,
        fontSize: 22,
        lineHeight: 1.2,
        minHeight: 32,
      }}
    >
      {value}
    </div>
  );
}

const gridStyle = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
  gap: 10,
} as const;

const cardStyle = {
  border: "1px solid #243056",
  borderRadius: 12,
  padding: 8,
  display: "flex",
  alignItems: "center",
  gap: 8,
  minHeight: 96,
  background: "#fff",
} as const;

function CutArt({ picture, fitCount }: { picture: CutPicture; fitCount: number }) {
  if (picture.kind === "gommettes") {
    return (
      <div style={{ width: 72, height: 72 }}>
        <MarkCluster
          count={picture.sum}
          color={picture.color}
          filled
          imageUrl={picture.imageUrl}
          fitCount={fitCount}
        />
      </div>
    );
  }
  return (
    <DominoFace
      left={picture.left}
      right={picture.right}
      leftImageUrl={picture.leftImageUrl}
      rightImageUrl={picture.rightImageUrl}
      fitCount={fitCount}
    />
  );
}

export function GommettePreview({ sheet, variant }: { sheet: MathSheet; variant: FicheVariant }) {
  const level = getMathLevel(sheet.levelId);
  const fitCount = levelStickerFitCount(sheet.levelId, sheet.mode);
  const answered = variant === "corrige";
  return (
    <PreviewFrame
      title={answered ? `Corrigé. ${sheet.title}` : sheet.title}
      subtitle={`${level.label}.`}
      instruction={mathInstruction(sheet.mode, variant)}
      nameLabel={answered ? null : "Prénom : ........................"}
    >
      {sheet.mode === "compter" || sheet.mode === "coller" ? (
        <div style={gridStyle}>
          {sheet.items.map((item, index) => (
            <div key={`${item.count}-${index}`} style={cardStyle}>
              {sheet.mode === "compter" ? (
                <>
                  <div style={{ width: 84, height: 84, flexShrink: 0 }}>
                    <MarkCluster
                      count={item.count}
                      color={item.color}
                      filled
                      imageUrl={item.imageUrl}
                      fitCount={fitCount}
                    />
                  </div>
                  <AnswerSlot value={answered ? String(item.count) : ""} />
                </>
              ) : (
                <>
                  <strong style={{ fontSize: 28, width: 42, textAlign: "center" }}>
                    {item.count}
                  </strong>
                  <div style={{ width: 96, height: 84 }}>
                    <MarkCluster
                      count={item.count}
                      color={item.color}
                      filled={answered}
                      imageUrl={item.imageUrl}
                      fitCount={fitCount}
                    />
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      ) : null}

      {sheet.mode === "dominos" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {sheet.items.map((item, index) => (
            <div key={`${item.left}-${item.right}-${index}`} style={{ ...cardStyle, minHeight: 0 }}>
              <div style={{ width: 180, flexShrink: 0 }}>
                <DominoFace
                  left={item.left}
                  right={item.right}
                  leftImageUrl={item.leftImageUrl}
                  rightImageUrl={item.rightImageUrl}
                  fitCount={fitCount}
                />
              </div>
              <AnswerSlot value={answered ? String(item.sum) : ""} />
            </div>
          ))}
        </div>
      ) : null}

      {sheet.mode === "associer" ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1.3fr) minmax(120px, 0.7fr)",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <strong>Dominos</strong>
            {sheet.items.map((item) => (
              <div key={item.code} style={{ ...cardStyle, minHeight: 0 }}>
                <strong style={{ width: 18 }}>{item.code}</strong>
                <div style={{ width: 170 }}>
                  <DominoFace
                    left={item.left}
                    right={item.right}
                    leftImageUrl={item.leftImageUrl}
                    rightImageUrl={item.rightImageUrl}
                    fitCount={fitCount}
                  />
                </div>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <strong>Résultats</strong>
            {sheet.results.map((result) => (
              <div
                key={`${result.code}-${result.sum}`}
                style={{
                  border: "1px solid #243056",
                  borderRadius: 12,
                  minHeight: 64,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 800,
                  fontSize: 20,
                }}
              >
                {answered ? `${result.code} : ${result.sum}` : result.sum}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {sheet.mode === "decoupage" ? (
        answered ? (
          <div style={gridStyle}>
            {sheet.pictures.map((picture) => (
              <div key={picture.code} style={cardStyle}>
                <CutArt picture={picture} fitCount={fitCount} />
                <strong style={{ fontSize: 26, marginLeft: "auto" }}>{picture.sum}</strong>
              </div>
            ))}
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
              gap: 12,
            }}
          >
            {sheet.pictures.map((picture, index) => (
              <div key={picture.code} style={{ display: "flex", flexDirection: "column" }}>
                <div
                  style={{
                    border: "1px dashed #243056",
                    borderBottom: "none",
                    borderRadius: "12px 12px 0 0",
                    minHeight: 96,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: 6,
                    background: "#fff",
                  }}
                >
                  <CutArt picture={picture} fitCount={fitCount} />
                </div>
                <div
                  style={{
                    border: "1px dashed #243056",
                    borderRadius: "0 0 12px 12px",
                    minHeight: 42,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 800,
                    fontSize: 22,
                    background: "#fff",
                  }}
                >
                  {sheet.labels[index]?.sum}
                </div>
              </div>
            ))}
          </div>
        )
      ) : null}

      {sheet.mode === "tableaux" ? (
        <div style={gridStyle}>
          {sheet.items.map((item, index) => (
            <div
              key={`${item.rows}x${item.cols}-${index}`}
              style={{ ...cardStyle, flexDirection: "column", alignItems: "stretch" }}
            >
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: `repeat(${item.cols}, 1fr)`,
                  gap: 4,
                  justifyItems: "center",
                  padding: 4,
                }}
              >
                {Array.from({ length: item.rows * item.cols }, (_, dot) =>
                  item.imageUrl ? (
                    <img
                      key={dot}
                      src={item.imageUrl}
                      alt=""
                      style={{
                        width: 26,
                        height: 18,
                        objectFit: "contain",
                        objectPosition: "center",
                        display: "block",
                      }}
                    />
                  ) : (
                    <span
                      key={dot}
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: "50%",
                        background: item.color,
                        display: "inline-block",
                      }}
                    />
                  ),
                )}
              </div>
              <strong style={{ textAlign: "center", fontSize: 16 }}>
                {answered
                  ? `${item.rows} × ${item.cols} = ${item.product}`
                  : "...... × ...... = ......"}
              </strong>
            </div>
          ))}
        </div>
      ) : null}
    </PreviewFrame>
  );
}
