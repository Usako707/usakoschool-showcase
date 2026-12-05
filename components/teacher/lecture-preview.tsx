import { PreviewFrame } from "@/components/teacher/atelier-ui";
import { markSound } from "@/lib/lecture/mark-sound";
import { lectureSheetInstruction } from "@/lib/lecture/templates";
import type { FicheVariant, LectureSheet } from "@/lib/lecture/types";

export function LecturePreview({ sheet, variant }: { sheet: LectureSheet; variant: FicheVariant }) {
  const chunks = variant === "corrige" ? markSound(sheet.sentence, sheet.soundId) : null;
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
        style={{
          textAlign: "center",
          fontSize: 36,
          fontWeight: 800,
          color: "#1c2857",
          lineHeight: 1,
        }}
      >
        {sheet.soundLabel}
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: 8,
        }}
      >
        {sheet.grid.flatMap((row, rowIndex) =>
          row.map((syllable, colIndex) => (
            <div
              key={`${rowIndex}-${colIndex}-${syllable}`}
              style={{
                border: "1.5px solid #1c2857",
                borderRadius: 8,
                minHeight: 52,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 800,
                color: "#1c2857",
                fontSize: "clamp(16px, 4.4vw, 26px)",
                padding: 4,
              }}
            >
              {syllable}
            </div>
          )),
        )}
      </div>
      <div>
        <strong style={{ display: "block", marginBottom: 6, fontSize: 14 }}>La phrase</strong>
        <p style={{ margin: 0, fontSize: 16, lineHeight: 1.55, color: "#1c2857" }}>
          {chunks
            ? chunks.map((chunk, index) =>
                chunk.hit ? (
                  <span key={`${chunk.text}-${index}`} style={{ textDecoration: "underline" }}>
                    {chunk.text}
                  </span>
                ) : (
                  <span key={`${chunk.text}-${index}`}>{chunk.text}</span>
                ),
              )
            : sheet.sentence}
        </p>
      </div>
    </PreviewFrame>
  );
}
