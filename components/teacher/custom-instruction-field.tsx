import { atelierFieldStyle } from "@/components/teacher/atelier-ui";
import { MAX_CUSTOM_INSTRUCTION } from "@/lib/fiches/custom-text";

/** Zone où la personne écrit sa propre consigne. Vide : la consigne du modèle est gardée. */
export function CustomInstructionField({
  value,
  standard,
  onChange,
}: {
  value: string;
  standard: string;
  onChange: (value: string) => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <label
        htmlFor="consigne-personnalisee"
        className="text-xs"
        style={{ color: "#1c2857", fontWeight: 800 }}
      >
        La consigne
      </label>
      <textarea
        id="consigne-personnalisee"
        value={value}
        rows={2}
        maxLength={MAX_CUSTOM_INSTRUCTION}
        placeholder={standard}
        onChange={(event) => onChange(event.target.value)}
        style={{ ...atelierFieldStyle, resize: "vertical", fontWeight: 600 }}
      />
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <span className="text-xs" style={{ color: "#64748b" }}>
          Écris la tienne en entier, ou laisse vide pour garder celle du modèle.
        </span>
        <span className="text-xs" style={{ color: "#64748b", flexShrink: 0 }}>
          {`${value.length}/${MAX_CUSTOM_INSTRUCTION}`}
        </span>
      </div>
    </div>
  );
}
