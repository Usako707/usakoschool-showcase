import type { CSSProperties } from "react";

import { PreviewFrame } from "@/components/teacher/atelier-ui";
import type { FicheVariant, ProgressSheet } from "@/lib/progres/types";

function StarMark({ filled, color }: { filled: boolean; color: string }) {
  const points = starOutline();
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <polygon
        points={points}
        fill={filled ? color : "transparent"}
        stroke={filled ? color : "#1c2857"}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function starOutline(): string {
  const coords = [
    [12, 2],
    [14.6, 8.6],
    [21.5, 9.2],
    [16.4, 13.8],
    [18, 20.6],
    [12, 16.8],
    [6, 20.6],
    [7.6, 13.8],
    [2.5, 9.2],
    [9.4, 8.6],
  ];
  return coords.map((pair) => pair.join(",")).join(" ");
}

function instruction(sheet: ProgressSheet, variant: FicheVariant): string {
  if (variant === "corrige") {
    if (sheet.mark === "etoiles") {
      return "Colorie l'étoile selon la légende. Rouge : pas encore. Jaune : en cours. Vert : acquis.";
    }
    return "Coche la case quand la compétence est acquise. Une case vide n'est pas encore évaluée.";
  }
  if (sheet.mark === "etoiles") {
    return "Colorie une étoile pour chaque compétence, selon la légende.";
  }
  return "Coche la case quand la compétence est acquise.";
}

export function ProgresPreview({
  sheet,
  variant,
}: {
  sheet: ProgressSheet;
  variant: FicheVariant;
}) {
  const columns = sheet.scope === "classe" ? sheet.skills : sheet.periods;
  const rows = sheet.scope === "classe" ? sheet.students : sheet.skills;
  const corner = sheet.scope === "classe" ? "Élève" : "Compétence";
  const answered = variant === "corrige";

  return (
    <PreviewFrame
      title={answered ? `Légende. ${sheet.title}` : sheet.title}
      subtitle={
        sheet.scope === "eleve"
          ? `${sheet.studentName}. ${sheet.className}.`
          : `${sheet.className}.`
      }
      instruction={instruction(sheet, variant)}
      nameLabel={null}
    >
      <div style={{ overflowX: "auto" }}>
        <table
          style={{
            width: "100%",
            minWidth: columns.length > 8 ? 120 + columns.length * 92 : undefined,
            borderCollapse: "collapse",
            fontSize: 13,
          }}
        >
          <thead>
            <tr>
              <th style={cellStyle(true)}>{corner}</th>
              {columns.map((column) => (
                <th
                  key={column}
                  style={{ ...cellStyle(true), minWidth: columns.length > 8 ? 92 : undefined }}
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row}>
                <th style={{ ...cellStyle(false), fontWeight: 700 }}>{row}</th>
                {columns.map((column) => (
                  <td key={`${row}-${column}`} style={cellStyle(false)}>
                    <span
                      style={{ display: "inline-flex", justifyContent: "center", width: "100%" }}
                    >
                      {sheet.mark === "etoiles" ? (
                        <StarMark filled={false} color="#1c2857" />
                      ) : (
                        <span
                          style={{
                            width: 16,
                            height: 16,
                            border: "1.5px solid #1c2857",
                            borderRadius: 3,
                            display: "inline-block",
                          }}
                        />
                      )}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {answered ? (
        <div>
          <strong style={{ display: "block", marginBottom: 8 }}>Légende des marques</strong>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center" }}>
            {sheet.mark === "etoiles"
              ? sheet.legend.map((entry) => (
                  <span
                    key={entry.label}
                    style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                  >
                    <StarMark filled={answered} color={entry.hex} />
                    {entry.label}
                  </span>
                ))
              : sheet.legend.map((entry, index) => (
                  <span
                    key={entry.label}
                    style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                  >
                    <span
                      style={{
                        width: 16,
                        height: 16,
                        border: "1.5px solid #1c2857",
                        borderRadius: 3,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 12,
                        fontWeight: 800,
                      }}
                    >
                      {answered && index === 1 ? "✓" : ""}
                    </span>
                    {entry.label}
                  </span>
                ))}
          </div>
        </div>
      ) : null}
    </PreviewFrame>
  );
}

function cellStyle(header: boolean): CSSProperties {
  return {
    border: "1px solid #243056",
    padding: "6px 8px",
    background: header ? "#f3eef8" : "#fff",
    textAlign: "center",
    verticalAlign: "middle",
    color: "#1c2857",
  };
}
