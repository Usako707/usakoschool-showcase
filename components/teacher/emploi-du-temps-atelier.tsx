"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type CSSProperties } from "react";

import {
  atelierCardStyle,
  atelierFieldStyle,
  atelierGoldButtonStyle,
  atelierPrimaryButtonStyle,
  atelierToggleStyle,
  savePdf,
} from "@/components/teacher/atelier-ui";
import { MesCreations } from "@/components/teacher/mes-creations";
import {
  ACTIVITY_KINDS,
  ACTIVITY_STYLES,
  addRowAfter,
  blankScheduleConfig,
  cellFill,
  clearCells,
  DAY_LABELS,
  dayViewLines,
  defaultScheduleConfig,
  hasBreakBefore,
  isCellOff,
  MAX_CELL_TEXT,
  MAX_HEADER_TEXT,
  MAX_ROWS,
  moveRow,
  parseScheduleConfig,
  pickActiveDay,
  REGULAR_DAYS,
  removeRow,
  rowTimeLabel,
  scheduleProblems,
  setRowKind,
  setRowText,
  toggleDay,
  updateCell,
  updateRowTime,
  visibleDays,
  WEDNESDAY_LABELS,
  WEDNESDAY_MODES,
  type ActivityKind,
  type ScheduleConfig,
  type ScheduleDay,
} from "@/lib/emploi-du-temps/model";
import { isScheduleConfig, type TeacherCreation } from "@/lib/fiches/creations";

type AuthState = "loading" | "guest" | "teacher" | "parent";
type Selection = { rowId: string; day: ScheduleDay } | null;
type Busy = "grille" | "vierge" | null;

const DRAFT_KEY = "usako-emploi-du-temps-brouillon";

export function EmploiDuTempsAtelier() {
  const [config, setConfig] = useState<ScheduleConfig>(defaultScheduleConfig);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [auth, setAuth] = useState<AuthState>("loading");
  const [creationId, setCreationId] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [mobileDay, setMobileDay] = useState<ScheduleDay | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [notice, setNotice] = useState("");

  const days = useMemo(() => visibleDays(config), [config]);
  const activeDay = pickActiveDay(days, mobileDay);
  const problems = useMemo(() => scheduleProblems(config), [config]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const stored = window.localStorage.getItem(DRAFT_KEY);
        if (stored) {
          setConfig(parseScheduleConfig(JSON.parse(stored)));
        }
      } catch {
        window.localStorage.removeItem(DRAFT_KEY);
      }
      setDraftLoaded(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!draftLoaded) return;
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(config));
    } catch {
      // Stockage plein ou bloqué : le générateur marche quand même.
    }
  }, [config, draftLoaded]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me")
      .then((response) => response.json())
      .then((data: { user: { role: "teacher" | "parent" | "admin" } | null }) => {
        if (cancelled) return;
        if (!data.user) setAuth("guest");
        else setAuth("teacher");
      })
      .catch(() => {
        if (!cancelled) setAuth("guest");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedRow = selection ? config.rows.find((row) => row.id === selection.rowId) : null;
  const selectedCell = selection && selectedRow ? selectedRow.cells[selection.day] : null;

  function openCreation(creation: TeacherCreation) {
    if (!isScheduleConfig(creation.config)) return;
    setConfig(creation.config);
    setSelection(null);
  }

  async function download(blank: boolean) {
    setBusy(blank ? "vierge" : "grille");
    setNotice("");
    try {
      const { buildSchedulePdf, schedulePdfFileName } = await import("@/lib/emploi-du-temps/pdf");
      const source = blank ? blankScheduleConfig() : config;
      savePdf(buildSchedulePdf(source, { blank }), schedulePdfFileName(source, blank));
      setNotice(blank ? "Le PDF vierge est prêt." : "Ton emploi du temps est prêt.");
    } catch {
      setNotice("Le PDF n'a pas pu être préparé. Réessaie dans un instant.");
    } finally {
      setBusy(null);
    }
  }

  function clearAll() {
    if (
      !window.confirm("Effacer le texte de toutes les cases ? Les lignes et les horaires restent.")
    ) {
      return;
    }
    setConfig((current) => clearCells(current));
    setNotice("Les cases sont vides. Tu peux imprimer la grille pour écrire à la main.");
  }

  function resetDay() {
    if (!window.confirm("Revenir à la journée type ? Les lignes et les cases seront remplacées.")) {
      return;
    }
    setConfig((current) => {
      const base = defaultScheduleConfig();
      return {
        ...base,
        title: current.title,
        className: current.className,
        teacherName: current.teacherName,
        schoolYear: current.schoolYear,
        colors: current.colors,
      };
    });
    setSelection(null);
    setNotice("La journée type est revenue.");
  }

  function cellTools(mode: "semaine" | "jour") {
    return selection && selectedRow && selectedCell ? (
      <>
        <p style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 700, color: "#1c2857" }}>
          Case choisie : {DAY_LABELS[selection.day]}, {rowTimeLabel(selectedRow)}
        </p>
        <div
          role="radiogroup"
          aria-label="Type d'activité de la case"
          style={{ display: "flex", flexWrap: "wrap", gap: 6 }}
        >
          {ACTIVITY_KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              role="radio"
              aria-checked={selectedCell.kind === kind}
              onClick={() =>
                setConfig((current) =>
                  updateCell(current, selection.rowId, selection.day, { kind }),
                )
              }
              style={kindChipStyle(kind, selectedCell.kind === kind)}
            >
              {ACTIVITY_STYLES[kind].label}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 10 }}>
          <button
            type="button"
            onClick={() =>
              setConfig((current) => setRowKind(current, selection.rowId, selectedCell.kind))
            }
            style={textButtonStyle}
          >
            {mode === "jour" ? "Même couleur tous les jours" : "Même couleur pour toute la ligne"}
          </button>
          <button
            type="button"
            onClick={() =>
              setConfig((current) => setRowText(current, selection.rowId, selectedCell.text))
            }
            style={textButtonStyle}
          >
            {mode === "jour" ? "Même texte tous les jours" : "Même texte pour toute la ligne"}
          </button>
        </div>
      </>
    ) : (
      <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>
        Clique dans une case pour choisir sa couleur, ou recopier son texte sur toute la ligne.
      </p>
    );
  }

  function scrollToGenerator() {
    document.getElementById("generateur")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: 16,
        }}
      >
        <section style={{ ...atelierCardStyle, ...entryStyle }}>
          <span aria-hidden="true" style={{ fontSize: 28 }}>
            ✏️
          </span>
          <h2 className="text-base font-bold" style={{ color: "#1c2857", margin: 0 }}>
            Remplir en ligne
          </h2>
          <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
            Une journée type de maternelle est déjà prête. Change les horaires, les jours et le
            texte des cases, puis imprime.
          </p>
          <button type="button" onClick={scrollToGenerator} style={atelierPrimaryButtonStyle}>
            Remplir mon emploi du temps
          </button>
        </section>
        <section style={{ ...atelierCardStyle, ...entryStyle }}>
          <span aria-hidden="true" style={{ fontSize: 28 }}>
            🖨️
          </span>
          <h2 className="text-base font-bold" style={{ color: "#1c2857", margin: 0 }}>
            PDF vierge
          </h2>
          <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
            La grille avec les horaires classiques et des cases vides, pour écrire à la main. Lundi,
            mardi, jeudi et vendredi, en A4 paysage.
          </p>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void download(true)}
            style={atelierGoldButtonStyle}
          >
            {busy === "vierge" ? "Préparation..." : "Télécharger le PDF vierge"}
          </button>
        </section>
      </div>

      <div className="atelier-layout">
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {auth === "teacher" ? (
            <MesCreations
              tool="emploi_du_temps"
              draft={config}
              activeId={creationId}
              onActiveId={setCreationId}
              onOpen={openCreation}
              intro="Enregistre ton emploi du temps pour le retrouver, le modifier et le réimprimer plus tard. Il reste dans ton espace, sans partage."
            />
          ) : auth === "loading" ? null : (
            <section style={atelierCardStyle}>
              <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 6px" }}>
                Enregistrer dans mon compte
              </h2>
              <>
                <p className="text-xs" style={{ color: "#64748b", margin: "0 0 10px" }}>
                  Connecte-toi pour enregistrer ton emploi du temps et le retrouver plus tard. En
                  attendant, il reste sur cet appareil.
                </p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <Link href="/teacher/login" style={linkButtonStyle}>
                    Me connecter
                  </Link>
                  <Link href="/teacher/register" style={textLinkStyle}>
                    Créer un compte
                  </Link>
                </div>
              </>
            </section>
          )}

          <section style={atelierCardStyle}>
            <h2 className="text-sm font-bold" style={sectionTitleStyle}>
              1. L&apos;en-tête
            </h2>
            <TextField
              label="Titre"
              value={config.title}
              onChange={(title) => setConfig((current) => ({ ...current, title }))}
            />
            <TextField
              label="Nom de la classe"
              placeholder="Petite section des lutins"
              value={config.className}
              onChange={(className) => setConfig((current) => ({ ...current, className }))}
            />
            <TextField
              label="Nom de l'enseignant"
              placeholder="Mme Martin"
              value={config.teacherName}
              onChange={(teacherName) => setConfig((current) => ({ ...current, teacherName }))}
            />
            <TextField
              label="Année scolaire"
              placeholder="2026-2027"
              value={config.schoolYear}
              onChange={(schoolYear) => setConfig((current) => ({ ...current, schoolYear }))}
            />
            <p className="text-xs" style={{ color: "#64748b", margin: "8px 0 0" }}>
              Tout est facultatif. Ce qui est rempli s&apos;affiche en haut du PDF.
            </p>
          </section>

          <section style={atelierCardStyle}>
            <h2 className="text-sm font-bold" style={sectionTitleStyle}>
              2. Les jours
            </h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {REGULAR_DAYS.map((day) => {
                const checked = config.days.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => setConfig((current) => toggleDay(current, day))}
                    style={atelierToggleStyle(checked)}
                  >
                    {checked ? "✓ " : ""}
                    {DAY_LABELS[day]}
                  </button>
                );
              })}
            </div>
            <fieldset style={{ border: "none", padding: 0, margin: "14px 0 0" }}>
              <legend style={{ fontSize: 13, fontWeight: 700, color: "#1c2857", marginBottom: 6 }}>
                Le mercredi
              </legend>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {WEDNESDAY_MODES.map((mode) => (
                  <label
                    key={mode}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      fontSize: 14,
                      color: "#1c2857",
                    }}
                  >
                    <input
                      type="radio"
                      name="mercredi"
                      checked={config.wednesday === mode}
                      onChange={() => setConfig((current) => ({ ...current, wednesday: mode }))}
                    />
                    {WEDNESDAY_LABELS[mode]}
                  </label>
                ))}
              </div>
            </fieldset>
          </section>

          <section style={atelierCardStyle}>
            <h2 className="text-sm font-bold" style={sectionTitleStyle}>
              3. Les couleurs
            </h2>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                aria-pressed={config.colors}
                onClick={() => setConfig((current) => ({ ...current, colors: true }))}
                style={atelierToggleStyle(config.colors)}
              >
                Avec fond coloré
              </button>
              <button
                type="button"
                aria-pressed={!config.colors}
                onClick={() => setConfig((current) => ({ ...current, colors: false }))}
                style={atelierToggleStyle(!config.colors)}
              >
                Sans fond coloré
              </button>
            </div>
            <ul
              aria-label="Types d'activité"
              style={{ listStyle: "none", padding: 0, margin: "12px 0 0", display: "grid", gap: 6 }}
            >
              {ACTIVITY_KINDS.map((kind) => (
                <li
                  key={kind}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 13,
                    color: "#1c2857",
                  }}
                >
                  <span aria-hidden="true" style={swatchStyle(kind)} />
                  {ACTIVITY_STYLES[kind].label}
                </li>
              ))}
            </ul>
            <p className="text-xs" style={{ color: "#64748b", margin: "10px 0 0" }}>
              Sans fond coloré, le PDF économise l&apos;encre. Les types restent enregistrés.
            </p>
          </section>

          <section style={atelierCardStyle}>
            <h2 className="text-sm font-bold" style={sectionTitleStyle}>
              4. Pour écrire à la main
            </h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <button type="button" onClick={clearAll} style={secondaryButtonStyle}>
                Tout vider
              </button>
              <button type="button" onClick={resetDay} style={secondaryButtonStyle}>
                Revenir à la journée type
              </button>
            </div>
            <p className="text-xs" style={{ color: "#64748b", margin: "8px 0 0" }}>
              « Tout vider » garde les lignes et les horaires, et efface seulement le texte des
              cases.
            </p>
          </section>
        </div>

        <section
          id="generateur"
          className="edt-grid-card"
          style={{
            ...atelierCardStyle,
            display: "flex",
            flexDirection: "column",
            gap: 14,
            minWidth: 0,
            scrollMarginTop: 96,
          }}
        >
          <div>
            <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: 0 }}>
              La grille
            </h2>
            <p className="text-xs edt-week" style={{ color: "#64748b", margin: "4px 0 0" }}>
              Clique dans une case pour écrire. Les horaires se changent à gauche, les lignes
              s&apos;ajoutent ou se suppriment à droite.
            </p>
            <p className="text-xs edt-day" style={{ color: "#64748b", margin: "4px 0 0" }}>
              Choisis un jour, puis touche une case pour écrire. Les horaires sont les mêmes pour
              tous les jours.
            </p>
          </div>

          {problems.length > 0 ? (
            <ul style={{ margin: 0, paddingLeft: 18, color: "#9a3412", fontSize: 13 }}>
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          ) : null}

          <div className="edt-week" style={{ overflowX: "auto" }}>
            <table
              aria-label="Emploi du temps"
              style={{
                borderCollapse: "collapse",
                width: "100%",
                minWidth: 220 + days.length * 120,
                background: "#fff",
                color: "#1c2857",
              }}
            >
              <thead>
                <tr>
                  <th scope="col" style={{ ...headCellStyle(config.colors), width: 128 }}>
                    Horaires
                  </th>
                  {days.map((day) => (
                    <th key={day.day} scope="col" style={headCellStyle(config.colors)}>
                      {day.label}
                    </th>
                  ))}
                  <th scope="col" style={{ ...headCellStyle(config.colors), width: 92 }}>
                    <span className="sr-only">Actions sur la ligne</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {config.rows.map((row, index) => {
                  const label = rowTimeLabel(row);
                  return [
                    hasBreakBefore(config.rows, index) ? (
                      <tr key={`${row.id}-pause`} aria-hidden="true">
                        <td
                          colSpan={days.length + 2}
                          style={{
                            borderTop: "2px dashed rgba(90,98,120,0.45)",
                            height: 10,
                            padding: 0,
                          }}
                        />
                      </tr>
                    ) : null,
                    <tr key={row.id}>
                      <th
                        scope="row"
                        style={{ ...bodyCellStyle, padding: 6, verticalAlign: "middle" }}
                      >
                        <span className="sr-only">{label}</span>
                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                          <input
                            type="time"
                            aria-label={`Début de la ligne ${index + 1}`}
                            value={row.start}
                            onChange={(event) =>
                              setConfig((current) =>
                                updateRowTime(current, row.id, { start: event.target.value }),
                              )
                            }
                            style={timeFieldStyle}
                          />
                          <input
                            type="time"
                            aria-label={`Fin de la ligne ${index + 1}`}
                            value={row.end}
                            onChange={(event) =>
                              setConfig((current) =>
                                updateRowTime(current, row.id, { end: event.target.value }),
                              )
                            }
                            style={timeFieldStyle}
                          />
                        </div>
                      </th>
                      {days.map((day) => {
                        const cell = row.cells[day.day];
                        const off = isCellOff(day, row);
                        const selected = selection?.rowId === row.id && selection.day === day.day;
                        if (off) {
                          return (
                            <td
                              key={day.day}
                              style={{
                                ...bodyCellStyle,
                                background: cellFill(cell.kind, config.colors, true),
                                color: "#64748b",
                                fontSize: 12,
                                textAlign: "center",
                              }}
                            >
                              Pas d&apos;école
                            </td>
                          );
                        }
                        return (
                          <td
                            key={day.day}
                            style={{
                              ...bodyCellStyle,
                              padding: 0,
                              background: cellFill(cell.kind, config.colors),
                              outline: selected ? "3px solid #8662af" : "none",
                              outlineOffset: -3,
                            }}
                          >
                            <textarea
                              aria-label={`${day.label}, ${label}`}
                              value={cell.text}
                              maxLength={MAX_CELL_TEXT}
                              rows={2}
                              onFocus={() => setSelection({ rowId: row.id, day: day.day })}
                              onChange={(event) =>
                                setConfig((current) =>
                                  updateCell(current, row.id, day.day, {
                                    text: event.target.value,
                                  }),
                                )
                              }
                              style={cellFieldStyle}
                            />
                          </td>
                        );
                      })}
                      <td style={{ ...bodyCellStyle, padding: 4 }}>
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: 2,
                            justifyContent: "center",
                          }}
                        >
                          <IconButton
                            label={`Monter la ligne ${index + 1}`}
                            disabled={index === 0}
                            onClick={() => setConfig((current) => moveRow(current, row.id, -1))}
                          >
                            ↑
                          </IconButton>
                          <IconButton
                            label={`Descendre la ligne ${index + 1}`}
                            disabled={index === config.rows.length - 1}
                            onClick={() => setConfig((current) => moveRow(current, row.id, 1))}
                          >
                            ↓
                          </IconButton>
                          <IconButton
                            label={`Ajouter une ligne après la ligne ${index + 1}`}
                            disabled={config.rows.length >= MAX_ROWS}
                            onClick={() => setConfig((current) => addRowAfter(current, row.id))}
                          >
                            +
                          </IconButton>
                          <IconButton
                            label={`Supprimer la ligne ${index + 1}`}
                            disabled={config.rows.length <= 1}
                            onClick={() => {
                              if (selection?.rowId === row.id) setSelection(null);
                              setConfig((current) => removeRow(current, row.id));
                            }}
                          >
                            ×
                          </IconButton>
                        </div>
                      </td>
                    </tr>,
                  ];
                })}
              </tbody>
            </table>
          </div>

          <div className="edt-day" style={{ flexDirection: "column", gap: 10 }}>
            {activeDay ? (
              <>
                <div
                  role="tablist"
                  aria-label="Jour à remplir"
                  style={{ display: "flex", flexWrap: "wrap", gap: 6 }}
                >
                  {days.map((day) => {
                    const active = day.day === activeDay.day;
                    return (
                      <button
                        key={day.day}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setMobileDay(day.day);
                          setSelection(null);
                        }}
                        style={{ ...atelierToggleStyle(active), fontSize: 14, padding: "9px 14px" }}
                      >
                        {day.label}
                      </button>
                    );
                  })}
                </div>
                {activeDay.morningOnly ? (
                  <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>
                    Le mercredi, il n&apos;y a classe que le matin. L&apos;après-midi est fermé.
                  </p>
                ) : null}
                <div
                  role="tabpanel"
                  aria-label={activeDay.label}
                  style={{ display: "flex", flexDirection: "column", gap: 8 }}
                >
                  {dayViewLines(config, activeDay).map((line, position) => {
                    if (line.type === "break") {
                      return (
                        <p
                          key={`pause-${position}`}
                          style={{
                            margin: "4px 0",
                            borderTop: "2px dashed rgba(90,98,120,0.45)",
                            paddingTop: 6,
                            fontSize: 12,
                            color: "#64748b",
                            textAlign: "center",
                          }}
                        >
                          Pause du midi
                        </p>
                      );
                    }
                    const { row, index, cell, off } = line;
                    const label = rowTimeLabel(row);
                    const selected = selection?.rowId === row.id && selection.day === activeDay.day;
                    return (
                      <div
                        key={row.id}
                        style={{
                          borderRadius: 12,
                          border: selected ? "2px solid #8662af" : "1px solid rgba(36,48,86,0.25)",
                          background: "#fff",
                          padding: 8,
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <input
                            type="time"
                            aria-label={`Début de la ligne ${index + 1}`}
                            value={row.start}
                            onChange={(event) =>
                              setConfig((current) =>
                                updateRowTime(current, row.id, { start: event.target.value }),
                              )
                            }
                            style={{ ...timeFieldStyle, width: "auto", flex: 1, minWidth: 0 }}
                          />
                          <span aria-hidden="true" style={{ color: "#64748b", fontSize: 13 }}>
                            à
                          </span>
                          <input
                            type="time"
                            aria-label={`Fin de la ligne ${index + 1}`}
                            value={row.end}
                            onChange={(event) =>
                              setConfig((current) =>
                                updateRowTime(current, row.id, { end: event.target.value }),
                              )
                            }
                            style={{ ...timeFieldStyle, width: "auto", flex: 1, minWidth: 0 }}
                          />
                        </div>
                        {off ? (
                          <p
                            style={{
                              margin: 0,
                              borderRadius: 10,
                              background: cellFill(cell.kind, true, true),
                              color: "#64748b",
                              fontSize: 13,
                              textAlign: "center",
                              padding: "12px 8px",
                            }}
                          >
                            Pas d&apos;école l&apos;après-midi
                          </p>
                        ) : (
                          <textarea
                            aria-label={`${activeDay.label}, ${label}`}
                            value={cell.text}
                            maxLength={MAX_CELL_TEXT}
                            rows={2}
                            onFocus={() => setSelection({ rowId: row.id, day: activeDay.day })}
                            onChange={(event) =>
                              setConfig((current) =>
                                updateCell(current, row.id, activeDay.day, {
                                  text: event.target.value,
                                }),
                              )
                            }
                            style={{
                              ...cellFieldStyle,
                              minHeight: 48,
                              fontSize: 16,
                              borderRadius: 10,
                              border: "1px solid rgba(36,48,86,0.2)",
                              background: cellFill(cell.kind, config.colors),
                            }}
                          />
                        )}
                        {selected && !off ? (
                          <div style={toolsBoxStyle}>{cellTools("jour")}</div>
                        ) : null}
                        <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                          <IconButton
                            label={`Monter la ligne ${index + 1}`}
                            disabled={index === 0}
                            onClick={() => setConfig((current) => moveRow(current, row.id, -1))}
                          >
                            ↑
                          </IconButton>
                          <IconButton
                            label={`Descendre la ligne ${index + 1}`}
                            disabled={index === config.rows.length - 1}
                            onClick={() => setConfig((current) => moveRow(current, row.id, 1))}
                          >
                            ↓
                          </IconButton>
                          <IconButton
                            label={`Ajouter une ligne après la ligne ${index + 1}`}
                            disabled={config.rows.length >= MAX_ROWS}
                            onClick={() => setConfig((current) => addRowAfter(current, row.id))}
                          >
                            +
                          </IconButton>
                          <IconButton
                            label={`Supprimer la ligne ${index + 1}`}
                            disabled={config.rows.length <= 1}
                            onClick={() => {
                              if (selection?.rowId === row.id) setSelection(null);
                              setConfig((current) => removeRow(current, row.id));
                            }}
                          >
                            ×
                          </IconButton>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <p style={{ margin: 0, fontSize: 13, color: "#9a3412" }}>
                Coche au moins un jour pour remplir l&apos;emploi du temps.
              </p>
            )}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button
              type="button"
              disabled={config.rows.length >= MAX_ROWS}
              onClick={() => setConfig((current) => addRowAfter(current, null))}
              style={secondaryButtonStyle}
            >
              + Ajouter une ligne à la fin
            </button>
            <span className="text-xs" style={{ color: "#64748b", alignSelf: "center" }}>
              {config.rows.length} ligne(s) sur {MAX_ROWS}.
            </span>
          </div>

          <div className="edt-week" style={toolsBoxStyle}>
            {cellTools("semaine")}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button
              type="button"
              disabled={busy !== null || problems.length > 0}
              onClick={() => void download(false)}
              style={atelierPrimaryButtonStyle}
            >
              {busy === "grille" ? "Préparation..." : "Télécharger mon emploi du temps"}
            </button>
          </div>
          <p
            className="text-xs"
            style={{ color: notice ? "#2d9c7a" : "#94a3b8", margin: 0, minHeight: 16 }}
          >
            {notice ||
              (config.colors
                ? "Format A4 paysage, avec fond coloré."
                : "Format A4 paysage, sans fond coloré.")}
          </p>
        </section>
      </div>
    </div>
  );
}

function TextField({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label
      style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1c2857", marginTop: 10 }}
    >
      {label}
      <input
        value={value}
        placeholder={placeholder}
        maxLength={MAX_HEADER_TEXT}
        onChange={(event) => onChange(event.target.value)}
        style={{ ...atelierFieldStyle, marginTop: 6 }}
      />
    </label>
  );
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      style={{
        width: 28,
        height: 28,
        borderRadius: 8,
        border: "1px solid rgba(134,98,175,0.3)",
        background: "#fff",
        color: disabled ? "#cbd5e1" : "#6b4d91",
        fontWeight: 800,
        fontSize: 15,
        cursor: disabled ? "default" : "pointer",
        lineHeight: 1,
      }}
    >
      {children}
    </button>
  );
}

const toolsBoxStyle: CSSProperties = {
  borderRadius: 12,
  border: "1px solid rgba(134,98,175,0.2)",
  background: "rgba(255,255,255,0.8)",
  padding: 12,
};

const entryStyle: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 10,
  alignItems: "flex-start",
};

const sectionTitleStyle: CSSProperties = { color: "#1c2857", margin: "0 0 10px" };

const secondaryButtonStyle: CSSProperties = {
  borderRadius: 12,
  border: "1px solid rgba(134,98,175,0.35)",
  background: "#fff",
  color: "#6b4d91",
  fontWeight: 800,
  fontSize: 14,
  padding: "8px 14px",
  cursor: "pointer",
};

const linkButtonStyle: CSSProperties = {
  ...atelierPrimaryButtonStyle,
  display: "inline-block",
  textDecoration: "none",
  fontSize: 13,
  padding: "8px 14px",
};

const textLinkStyle: CSSProperties = {
  alignSelf: "center",
  color: "#6b4d91",
  fontWeight: 800,
  fontSize: 13,
};

const textButtonStyle: CSSProperties = {
  border: "none",
  background: "transparent",
  color: "#6b4d91",
  fontWeight: 800,
  fontSize: 13,
  cursor: "pointer",
  padding: 0,
};

const bodyCellStyle: CSSProperties = {
  border: "1px solid rgba(36,48,86,0.35)",
  verticalAlign: "middle",
};

const timeFieldStyle: CSSProperties = {
  ...atelierFieldStyle,
  fontSize: 13,
  padding: "4px 6px",
  borderRadius: 8,
};

const cellFieldStyle: CSSProperties = {
  display: "block",
  width: "100%",
  minHeight: 52,
  border: "none",
  background: "transparent",
  color: "#1c2857",
  fontWeight: 700,
  fontSize: 14,
  textAlign: "center",
  resize: "none",
  padding: "8px 6px",
  fontFamily: "inherit",
};

function headCellStyle(colors: boolean): CSSProperties {
  return {
    border: "1px solid rgba(36,48,86,0.35)",
    background: colors ? "#F3EEF8" : "#fff",
    padding: "8px 6px",
    fontSize: 14,
    fontWeight: 800,
    textAlign: "center",
  };
}

function swatchStyle(kind: ActivityKind): CSSProperties {
  return {
    display: "inline-block",
    width: 18,
    height: 18,
    borderRadius: 6,
    background: ACTIVITY_STYLES[kind].fill,
    border: "1px solid rgba(36,48,86,0.3)",
    flexShrink: 0,
  };
}

function kindChipStyle(kind: ActivityKind, selected: boolean): CSSProperties {
  return {
    borderRadius: 999,
    border: selected ? "2px solid #6b4d91" : "1px solid rgba(36,48,86,0.25)",
    background: ACTIVITY_STYLES[kind].fill,
    color: "#1c2857",
    fontWeight: selected ? 800 : 600,
    fontSize: 13,
    padding: selected ? "5px 11px" : "6px 12px",
    cursor: "pointer",
  };
}
