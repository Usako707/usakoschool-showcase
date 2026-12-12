import type { CSSProperties } from "react";

import { CURSIVE_FONT, PreviewFrame } from "@/components/teacher/atelier-ui";
import { isCursiveScript, LETTER_SCRIPT_LABELS } from "@/lib/lecture/letters";
import { lectureSheetInstruction } from "@/lib/lecture/templates";
import type { FicheVariant, LectureSheet, LetterCell } from "@/lib/lecture/types";

/** Même rouge que le PDF du corrigé. */
const CIRCLE_COLOR = "#c83046";

function letterStyle(cell: LetterCell, size: "model" | "cell"): CSSProperties {
  const cursive = isCursiveScript(cell.script);
  const big = size === "model";
  return {
    fontFamily: cursive ? CURSIVE_FONT : "inherit",
    fontWeight: cursive ? 400 : 800,
    fontFeatureSettings: cursive ? '"calt" 1, "init" 1, "medi" 1, "fina" 1, "rlig" 1' : "normal",
    fontSize: big
      ? cursive
        ? "clamp(48px, 11vw, 78px)"
        : "clamp(40px, 9vw, 64px)"
      : cursive
        ? "clamp(24px, 4.6vw, 40px)"
        : "clamp(18px, 3.6vw, 30px)",
    lineHeight: 1,
    color: "#1c2857",
  };
}

const boxStyle: CSSProperties = {
  position: "relative",
  border: "1.5px solid #243056",
  borderRadius: 6,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "#fff",
};

export function LectureLettersPreview({
  sheet,
  variant,
}: {
  sheet: LectureSheet;
  variant: FicheVariant;
}) {
  const letters = sheet.letters;
  if (!letters) return null;
  return (
    <PreviewFrame
      title={sheet.title}
      subtitle={variant === "corrige" ? "Corrigé" : "Fiche élève"}
      instruction={lectureSheetInstruction(sheet, variant)}
      nameLabel="Prénom : ................"
    >
      <p style={{ margin: 0, fontSize: 12, color: "#64748b" }}>
        Consigne à lire par l&apos;adulte.
      </p>
      <div
        data-letter-models
        style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}
      >
        {letters.models.map((cell) => (
          <figure key={cell.script} style={{ margin: 0 }}>
            <div style={{ ...boxStyle, minHeight: 92 }}>
              <span style={letterStyle(cell, "model")}>{cell.text}</span>
            </div>
            <figcaption
              style={{ textAlign: "center", fontSize: 11, color: "#64748b", marginTop: 3 }}
            >
              {LETTER_SCRIPT_LABELS[cell.script]}
            </figcaption>
          </figure>
        ))}
      </div>
      <div
        data-letter-grid
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${letters.columns}, minmax(0, 1fr))`,
          gap: 4,
        }}
      >
        {letters.cells.map((cell, index) => {
          const circled = variant === "corrige" && cell.target;
          return (
            <div
              key={`${index}-${cell.script}-${cell.text}`}
              data-script={cell.script}
              {...(circled ? { "data-circled": true } : {})}
              style={{ ...boxStyle, aspectRatio: "21 / 26" }}
            >
              <span style={letterStyle(cell, "cell")}>{cell.text}</span>
              {circled ? (
                <span
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    inset: 1,
                    borderRadius: "50%",
                    border: `2.5px solid ${CIRCLE_COLOR}`,
                  }}
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </PreviewFrame>
  );
}
