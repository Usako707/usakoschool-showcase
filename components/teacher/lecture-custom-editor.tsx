import { atelierFieldStyle } from "@/components/teacher/atelier-ui";
import { CustomInstructionField } from "@/components/teacher/custom-instruction-field";
import { MAX_CUSTOM_SENTENCE, MAX_CUSTOM_SYLLABLE } from "@/lib/lecture/custom";
import { lectureInstruction } from "@/lib/lecture/templates";

export type LectureCustomDraft = {
  grid: string[][];
  sentence: string;
  instruction: string;
};

/** Grille de syllabes, phrase et consigne à écrire soi-même (fiches de lecture CP, Premium). */
export function LectureCustomEditor({
  draft,
  onChange,
  onRestart,
  showSentence,
}: {
  draft: LectureCustomDraft;
  onChange: (draft: LectureCustomDraft) => void;
  onRestart: () => void;
  /** La phrase ne se modifie que si la phrase d'entraînement est ajoutée à la fiche. */
  showSentence: boolean;
}) {
  function setCell(row: number, col: number, value: string) {
    onChange({
      ...draft,
      grid: draft.grid.map((cells, rowIndex) =>
        rowIndex === row ? cells.map((cell, colIndex) => (colIndex === col ? value : cell)) : cells,
      ),
    });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
        {showSentence
          ? "Modifie les syllabes, la phrase et la consigne comme tu veux. Tu peux tout remplacer par tes propres mots."
          : "Modifie les syllabes et la consigne comme tu veux. Tu peux tout remplacer par tes propres mots."}
      </p>
      <div>
        <span className="text-xs" style={{ color: "#1c2857", fontWeight: 800 }}>
          Les syllabes
        </span>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
            gap: 6,
            marginTop: 6,
          }}
        >
          {draft.grid.flatMap((cells, row) =>
            cells.map((cell, col) => (
              <input
                key={`${row}-${col}`}
                aria-label={`Syllabe, ligne ${row + 1}, colonne ${col + 1}`}
                value={cell}
                maxLength={MAX_CUSTOM_SYLLABLE}
                onChange={(event) => setCell(row, col, event.target.value)}
                style={{ ...atelierFieldStyle, textAlign: "center", padding: "8px 4px" }}
              />
            )),
          )}
        </div>
      </div>
      {showSentence ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <label
            htmlFor="phrase-personnalisee"
            className="text-xs"
            style={{ color: "#1c2857", fontWeight: 800 }}
          >
            La phrase à lire
          </label>
          <textarea
            id="phrase-personnalisee"
            value={draft.sentence}
            rows={3}
            maxLength={MAX_CUSTOM_SENTENCE}
            onChange={(event) => onChange({ ...draft, sentence: event.target.value })}
            style={{ ...atelierFieldStyle, resize: "vertical", fontWeight: 600 }}
          />
          <span className="text-xs" style={{ color: "#64748b", textAlign: "right" }}>
            {`${draft.sentence.length}/${MAX_CUSTOM_SENTENCE}`}
          </span>
        </div>
      ) : null}
      <CustomInstructionField
        value={draft.instruction}
        standard={lectureInstruction("eleve", showSentence)}
        onChange={(instruction) => onChange({ ...draft, instruction })}
      />
      <button
        type="button"
        onClick={onRestart}
        style={{
          border: "none",
          background: "transparent",
          color: "#6b4d91",
          fontWeight: 800,
          fontSize: 13,
          cursor: "pointer",
          padding: 0,
          alignSelf: "flex-start",
        }}
      >
        Recommencer avec le son et le modèle choisis
      </button>
    </div>
  );
}
