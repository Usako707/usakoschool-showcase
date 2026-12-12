import { PreviewFrame } from "@/components/teacher/atelier-ui";
import { LectureLettersPreview } from "@/components/teacher/lecture-letters-preview";
import { markGridCell, markSentence, SILENT_LETTER_STYLE } from "@/lib/lecture/silent-letters";
import { lectureSheetInstruction } from "@/lib/lecture/templates";
import type { FicheVariant, LectureSheet } from "@/lib/lecture/types";

export function LecturePreview({ sheet, variant }: { sheet: LectureSheet; variant: FicheVariant }) {
  if (sheet.letters) return <LectureLettersPreview sheet={sheet} variant={variant} />;
  const chunks =
    variant === "corrige" || sheet.showSilentLetters
      ? markSentence(sheet.sentence, sheet.soundId, {
          underline: variant === "corrige",
          silent: sheet.showSilentLetters,
        })
      : null;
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
              {markGridCell(syllable, sheet.showSilentLetters).map((chunk, index) =>
                chunk.silent ? (
                  <span key={`${chunk.text}-${index}`} data-silent style={SILENT_LETTER_STYLE}>
                    {chunk.text}
                  </span>
                ) : (
                  <span key={`${chunk.text}-${index}`}>{chunk.text}</span>
                ),
              )}
            </div>
          )),
        )}
      </div>
      {sheet.showSentence ? (
        <div>
          <strong style={{ display: "block", marginBottom: 6, fontSize: 14 }}>La phrase</strong>
          <p style={{ margin: 0, fontSize: 16, lineHeight: 1.55, color: "#1c2857" }}>
            {chunks
              ? chunks.map((chunk, index) => (
                  <span
                    key={`${chunk.text}-${index}`}
                    {...(chunk.silent ? { "data-silent": true } : {})}
                    style={{
                      ...(chunk.silent ? SILENT_LETTER_STYLE : {}),
                      ...(chunk.hit ? { textDecoration: "underline" } : {}),
                    }}
                  >
                    {chunk.text}
                  </span>
                ))
              : sheet.sentence}
          </p>
        </div>
      ) : null}
    </PreviewFrame>
  );
}
