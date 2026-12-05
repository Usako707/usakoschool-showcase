import type { CSSProperties } from "react";

import { PreviewFrame } from "@/components/teacher/atelier-ui";
import { mathsCpSheetInstruction } from "@/lib/maths-cp/templates";
import type { FicheVariant, MathsCpSheet } from "@/lib/maths-cp/types";

function AppleIcon({ size, filled }: { size: number; filled: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 44" aria-hidden="true">
      <ellipse
        cx="20"
        cy="25"
        rx="13.5"
        ry="14.5"
        fill={filled ? "#dc4848" : "none"}
        stroke="#1c2857"
        strokeWidth="2.2"
      />
      <path d="M20 11 L22 5" fill="none" stroke="#1c2857" strokeWidth="2.2" strokeLinecap="round" />
      <ellipse
        cx="26"
        cy="10"
        rx="5"
        ry="3"
        fill={filled ? "#2e8248" : "none"}
        stroke="#1c2857"
        strokeWidth="2"
      />
    </svg>
  );
}

function formatLabel(label: string): string {
  return label.replace("+", " + ");
}

export function MathsCpPreview({ sheet, variant }: { sheet: MathsCpSheet; variant: FicheVariant }) {
  return (
    <PreviewFrame
      title={sheet.title}
      subtitle={variant === "corrige" ? "Corrigé" : "Fiche élève"}
      instruction={mathsCpSheetInstruction(sheet, variant)}
      nameLabel="Prénom : ................"
    >
      <p style={{ margin: 0, fontSize: 12, color: "#64748b" }}>
        Consigne à lire par l&apos;adulte.
      </p>
      {sheet.mode === "decomposer" ? <DecomposeView sheet={sheet} variant={variant} /> : null}
      {sheet.mode === "pommes" ? <PommesView sheet={sheet} variant={variant} /> : null}
      {sheet.mode === "relier" ? <RelierView sheet={sheet} variant={variant} /> : null}
    </PreviewFrame>
  );
}

function DecomposeView({
  sheet,
  variant,
}: {
  sheet: Extract<MathsCpSheet, { mode: "decomposer" }>;
  variant: FicheVariant;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {sheet.frames.map((frame, frameIndex) => (
        <div
          key={`${frameIndex}-${frame.target}`}
          style={{
            border: "1.5px solid #1c2857",
            borderRadius: 12,
            padding: 12,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ textAlign: "center", fontWeight: 800, fontSize: 28, color: "#1c2857" }}>
            {frame.target}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {frame.prompts.map((prompt) => (
              <div
                key={`${frameIndex}-${prompt.left}`}
                style={{
                  border: "1.5px solid #1c2857",
                  borderRadius: 8,
                  minHeight: 48,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 800,
                  fontSize: 18,
                  color: "#1c2857",
                }}
              >
                {variant === "corrige"
                  ? `${prompt.left} + ${prompt.missing}`
                  : `${prompt.left} + ......`}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function PommesView({
  sheet,
  variant,
}: {
  sheet: Extract<MathsCpSheet, { mode: "pommes" }>;
  variant: FicheVariant;
}) {
  return (
    <div style={{ border: "1.5px solid #1c2857", borderRadius: 8, overflow: "hidden" }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "88px minmax(0, 1fr)",
          background: "rgba(28,40,87,0.06)",
          fontWeight: 800,
          fontSize: 13,
          color: "#1c2857",
        }}
      >
        <div
          style={{ padding: "8px 6px", borderRight: "1.5px solid #1c2857", textAlign: "center" }}
        >
          Nombre
        </div>
        <div style={{ padding: "8px 6px", textAlign: "center" }}>Dessine les pommes</div>
      </div>
      {sheet.rows.map((row, rowIndex) => (
        <div
          key={`${rowIndex}-${row.count}`}
          style={{
            display: "grid",
            gridTemplateColumns: "88px minmax(0, 1fr)",
            borderTop: "1.5px solid #1c2857",
            minHeight: 64,
          }}
        >
          <div
            style={{
              borderRight: "1.5px solid #1c2857",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 800,
              fontSize: 22,
              color: "#1c2857",
            }}
          >
            {row.count}
          </div>
          <div style={{ position: "relative", padding: row.example ? "16px 8px 8px" : 8 }}>
            {row.example ? (
              <span
                style={{
                  position: "absolute",
                  top: 4,
                  left: 8,
                  fontSize: 10,
                  color: "#64748b",
                  fontWeight: 700,
                }}
              >
                exemple
              </span>
            ) : null}
            {variant === "corrige" || row.example ? (
              <AppleRow count={row.count} filled={variant === "corrige"} />
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}

function AppleRow({ count, filled }: { count: number; filled: boolean }) {
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 6,
        justifyContent: "center",
        alignItems: "center",
        minHeight: 40,
      }}
    >
      {Array.from({ length: count }, (_, index) => (
        <AppleIcon key={index} size={28} filled={filled} />
      ))}
    </div>
  );
}

function RelierView({
  sheet,
  variant,
}: {
  sheet: Extract<MathsCpSheet, { mode: "relier" }>;
  variant: FicheVariant;
}) {
  const rowH = 52;
  const gap = 8;
  const gutter = 72;
  const height = sheet.left.length * rowH + (sheet.left.length - 1) * gap;
  const dots = gutterDots(sheet.left.length, gutter, rowH, gap);
  const map = new Map(sheet.right.map((item, index) => [item.pairId, index]));
  const links =
    variant === "corrige"
      ? sheet.left.map((item, leftIndex) => {
          const rightIndex = map.get(item.pairId) ?? 0;
          const from = dots.left[leftIndex] ?? { x: 0, y: 0 };
          const to = dots.right[rightIndex] ?? { x: 0, y: 0 };
          return { x1: from.x, y1: from.y, x2: to.x, y2: to.y };
        })
      : [];

  return (
    <div style={{ position: "relative", minHeight: height }}>
      {sheet.left.map((item, index) => (
        <div key={`l-${item.pairId}`} style={sideBoxStyle(index, rowH, gap, "left", gutter)}>
          {formatLabel(item.label)}
        </div>
      ))}
      {sheet.right.map((item, index) => (
        <div key={`r-${item.pairId}`} style={sideBoxStyle(index, rowH, gap, "right", gutter)}>
          {formatLabel(item.label)}
        </div>
      ))}
      <svg
        width={gutter}
        height={height}
        viewBox={`0 0 ${gutter} ${height}`}
        style={{
          position: "absolute",
          left: "50%",
          top: 0,
          transform: "translateX(-50%)",
          overflow: "visible",
        }}
        aria-hidden="true"
      >
        {links.map((link) => (
          <line
            key={`${link.x1}-${link.y1}-${link.x2}-${link.y2}`}
            x1={link.x1}
            y1={link.y1}
            x2={link.x2}
            y2={link.y2}
            stroke="#1c2857"
            strokeWidth="2"
          />
        ))}
        {[...dots.left, ...dots.right].map((dot, index) => (
          <circle key={`${dot.x}-${dot.y}-${index}`} cx={dot.x} cy={dot.y} r={5} fill="#1c2857" />
        ))}
      </svg>
    </div>
  );
}

function gutterDots(count: number, gutter: number, rowH: number, gap: number) {
  const left: Array<{ x: number; y: number }> = [];
  const right: Array<{ x: number; y: number }> = [];
  for (let index = 0; index < count; index += 1) {
    const y = index * (rowH + gap) + rowH / 2;
    left.push({ x: gutter * 0.28, y });
    right.push({ x: gutter * 0.72, y });
  }
  return { left, right };
}

function sideBoxStyle(
  index: number,
  rowH: number,
  gap: number,
  side: "left" | "right",
  gutter: number,
): CSSProperties {
  return {
    position: "absolute",
    top: index * (rowH + gap),
    left: side === "left" ? 0 : undefined,
    right: side === "right" ? 0 : undefined,
    width: `calc(50% - ${gutter / 2}px)`,
    height: rowH,
    border: "1.5px solid #1c2857",
    borderRadius: 8,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 800,
    fontSize: 18,
    color: "#1c2857",
    background: "#fff",
  };
}
