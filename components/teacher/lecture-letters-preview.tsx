import type { CSSProperties } from "react";

import { CURSIVE_FONT, PreviewFrame } from "@/components/teacher/atelier-ui";
import { isCursiveScript, LETTER_SCRIPT_LABELS } from "@/lib/lecture/letters";
import { lectureSheetInstruction } from "@/lib/lecture/templates";
import type { FicheVariant, LectureSheet, LetterCell } from "@/lib/lecture/types";

/** Même rouge que le PDF du corrigé. */
const CIRCLE_COLOR = "#c83046";

/**
 * La police Marelle dépasse largement son cadratin : les hampes montent à 1,44 em, les
 * accents des majuscules (É, È) à 1,78 em, et les jambages (f, g, j, p, q, y, z, G, J, Y)
 * descendent à 0,96 em. Avec line-height 1, la ligne de base tombe presque en bas de la
 * ligne : les majuscules cursives sortaient par le haut de leur case, les jambages par le
 * bas, et les minuscules sans hampe paraissaient trop basses.
 *
 * Chaque écriture cursive garde une ligne de base commune. On remonte la lettre pour que
 * l'étendue complète (de la plus haute hampe au plus bas jambage) soit centrée dans la case,
 * et on réduit le corps pour que cette étendue tienne dans la case avec de la marge.
 * Le corps suit la largeur de la grille (cqw), pour rester proportionné sur petit écran.
 */
const CURSIVE_LAYOUT: Record<
  "model" | "cell",
  Record<"lower" | "upper", { fontSize: string; shift: string }>
> = {
  model: {
    lower: { fontSize: "clamp(22px, 7.2cqw, 46px)", shift: "-0.24em" },
    upper: { fontSize: "clamp(20px, 6.25cqw, 40px)", shift: "-0.04em" },
  },
  cell: {
    lower: { fontSize: "clamp(12px, 5.15cqw, 33px)", shift: "-0.24em" },
    upper: { fontSize: "clamp(11px, 4.35cqw, 28px)", shift: "-0.06em" },
  },
};

function letterStyle(cell: LetterCell, size: "model" | "cell"): CSSProperties {
  const cursive = isCursiveScript(cell.script);
  const big = size === "model";
  if (cursive) {
    const layout = CURSIVE_LAYOUT[size][cell.script === "cursive-majuscule" ? "upper" : "lower"];
    return {
      // inline-block : la translation verticale ne s'applique pas à un élément en ligne.
      display: "inline-block",
      fontFamily: CURSIVE_FONT,
      fontWeight: 400,
      fontFeatureSettings: '"calt" 1, "init" 1, "medi" 1, "fina" 1, "rlig" 1',
      fontSize: layout.fontSize,
      lineHeight: 1,
      transform: `translateY(${layout.shift})`,
      color: "#1c2857",
    };
  }
  return {
    fontFamily: "inherit",
    fontWeight: 800,
    fontFeatureSettings: "normal",
    fontSize: big ? "clamp(40px, 9vw, 64px)" : "clamp(18px, 3.6vw, 30px)",
    lineHeight: 1,
    color: "#1c2857",
  };
}

/** Assez haut pour la majuscule cursive É et le f cursif, marges comprises. */
const MODEL_BOX_MIN_HEIGHT = 124;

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
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: 8,
          containerType: "inline-size",
        }}
      >
        {letters.models.map((cell) => (
          <figure key={cell.script} style={{ margin: 0 }}>
            <div style={{ ...boxStyle, minHeight: MODEL_BOX_MIN_HEIGHT }}>
              <span data-script={cell.script} style={letterStyle(cell, "model")}>
                {cell.text}
              </span>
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
          containerType: "inline-size",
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
              <span data-script={cell.script} style={letterStyle(cell, "cell")}>
                {cell.text}
              </span>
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
