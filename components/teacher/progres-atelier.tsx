"use client";

import { useMemo, useState } from "react";

import {
  AccessBadge,
  atelierCardStyle,
  atelierFieldStyle,
  atelierGoldButtonStyle,
  atelierPrimaryButtonStyle,
  atelierToggleStyle,
  fetchServerPdf,
  pdfErrorMessage,
  savePdf,
} from "@/components/teacher/atelier-ui";
import { MesCreations } from "@/components/teacher/mes-creations";
import { PremiumHint } from "@/components/teacher/premium-hint";
import { usePremium } from "@/components/teacher/use-premium";
import { ProgresPreview } from "@/components/teacher/progres-preview";
import { atelierFicheEntitlements, FicheError } from "@/lib/fiches/access";
import {
  isProgressConfig,
  type ProgressCreationConfig,
  type TeacherCreation,
} from "@/lib/fiches/creations";
import { generateProgressSheet } from "@/lib/progres/generate";
import {
  cleanLines,
  DEFAULT_SKILLS,
  MAX_STUDENTS,
  PROGRESS_TEMPLATES,
} from "@/lib/progres/templates";
import type { FicheVariant, ProgressSheet } from "@/lib/progres/types";

type BusyState = FicheVariant | null;

export function ProgresAtelier() {
  const premium = usePremium();
  const [templateId, setTemplateId] = useState(PROGRESS_TEMPLATES[0].id);
  const [title, setTitle] = useState("Tableau de progrès");
  const [className, setClassName] = useState("Ma classe");
  const [studentName, setStudentName] = useState("");
  const [skillsText, setSkillsText] = useState(DEFAULT_SKILLS.join("\n"));
  const [namesText, setNamesText] = useState("");
  const [studentCount, setStudentCount] = useState(10);
  const [periodCount, setPeriodCount] = useState(3);
  const [variant, setVariant] = useState<FicheVariant>("eleve");
  const [busy, setBusy] = useState<BusyState>(null);
  const [notice, setNotice] = useState("");
  const [creationId, setCreationId] = useState<string | null>(null);

  const template =
    PROGRESS_TEMPLATES.find((item) => item.id === templateId) ?? PROGRESS_TEMPLATES[0];
  const skills = useMemo(() => cleanLines(skillsText), [skillsText]);
  const studentNames = useMemo(() => cleanLines(namesText), [namesText]);

  const preview = useMemo(() => {
    try {
      return {
        sheet: generateProgressSheet({
          templateId: template.id,
          title,
          className,
          studentName,
          skills,
          studentNames,
          studentCount,
          periodCount,
          entitlements: atelierFicheEntitlements(premium),
        }),
        error: "",
      };
    } catch (error) {
      return {
        sheet: null as ProgressSheet | null,
        error: error instanceof FicheError ? error.message : "La fiche n'a pas pu être préparée.",
      };
    }
  }, [
    className,
    periodCount,
    premium,
    skills,
    studentCount,
    studentName,
    studentNames,
    template.id,
    title,
  ]);

  const shownStudents =
    preview.sheet?.students.length ??
    (studentNames.length > 0 ? studentNames.length : studentCount);
  const shownSkills = preview.sheet?.skills.length ?? skills.length;

  const draft = useMemo<ProgressCreationConfig>(
    () => ({
      version: 1,
      templateId: template.id,
      title,
      className,
      studentName,
      skillsText,
      namesText,
      studentCount,
      periodCount,
    }),
    [className, namesText, periodCount, skillsText, studentCount, studentName, template.id, title],
  );

  function openCreation(creation: TeacherCreation) {
    if (!isProgressConfig(creation.config)) {
      return;
    }
    const config = creation.config;
    setTemplateId(config.templateId);
    setTitle(config.title);
    setClassName(config.className);
    setStudentName(config.studentName);
    setSkillsText(config.skillsText);
    setNamesText(config.namesText);
    setStudentCount(config.studentCount);
    setPeriodCount(config.periodCount);
    setVariant("eleve");
  }

  async function download(nextVariant: FicheVariant) {
    if (!preview.sheet) return;
    setBusy(nextVariant);
    setNotice("");
    try {
      const { bytes, fileName } = await fetchServerPdf("progres", nextVariant, {
        templateId: template.id,
        title,
        className,
        studentName,
        skills,
        studentNames,
        studentCount,
        periodCount,
      });
      savePdf(bytes, fileName);
      setNotice(nextVariant === "corrige" ? "La légende est prête." : "La fiche est prête.");
    } catch (error) {
      setNotice(pdfErrorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="atelier-layout">
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <MesCreations
          tool="progres"
          draft={draft}
          activeId={creationId}
          onActiveId={setCreationId}
          onOpen={openCreation}
        />
        <section style={atelierCardStyle}>
          <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
            1. Le modèle
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {PROGRESS_TEMPLATES.map((item) => {
              const selected = item.id === template.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    if (item.access === "premium" && !premium) return;
                    setTemplateId(item.id);
                    setVariant("eleve");
                  }}
                  style={{
                    textAlign: "left",
                    borderRadius: 12,
                    border: selected ? "2px solid #8662af" : "1px solid rgba(134,98,175,0.2)",
                    background: selected ? "rgba(134,98,175,0.12)" : "#fff",
                    padding: "10px 12px",
                    cursor: "pointer",
                  }}
                >
                  <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <span style={{ fontWeight: 800, color: "#1c2857", fontSize: 14 }}>
                      {item.title}
                    </span>
                    <AccessBadge access={item.access} />
                  </span>
                  <span style={{ display: "block", color: "#64748b", fontSize: 12, marginTop: 2 }}>
                    {item.hint}
                  </span>
                </button>
              );
            })}
          </div>
          {premium ? (
            <p className="text-xs" style={{ color: "#64748b", margin: "10px 0 0" }}>
              Un modèle est gratuit. Les autres sont réservés à l&apos;abonnement Premium.
            </p>
          ) : (
            <PremiumHint>
              Un modèle est gratuit. Les autres sont réservés à l&apos;abonnement Premium.
            </PremiumHint>
          )}
        </section>

        <section style={atelierCardStyle}>
          <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
            2. La classe
          </h2>
          <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1c2857" }}>
            Titre
            <input
              aria-label="Titre de la fiche"
              value={title}
              maxLength={80}
              onChange={(event) => setTitle(event.target.value)}
              style={{ ...atelierFieldStyle, marginTop: 6 }}
            />
          </label>
          <label
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 700,
              color: "#1c2857",
              marginTop: 12,
            }}
          >
            Nom de la classe
            <input
              aria-label="Nom de la classe"
              value={className}
              maxLength={80}
              onChange={(event) => setClassName(event.target.value)}
              style={{ ...atelierFieldStyle, marginTop: 6 }}
            />
          </label>
          {template.scope === "eleve" ? (
            <label
              style={{
                display: "block",
                fontSize: 13,
                fontWeight: 700,
                color: "#1c2857",
                marginTop: 12,
              }}
            >
              Prénom de l&apos;élève
              <input
                aria-label="Prénom de l'élève"
                value={studentName}
                maxLength={80}
                placeholder="Élève"
                onChange={(event) => setStudentName(event.target.value)}
                style={{ ...atelierFieldStyle, marginTop: 6 }}
              />
            </label>
          ) : (
            <>
              <label
                style={{
                  display: "block",
                  fontSize: 13,
                  fontWeight: 700,
                  color: "#1c2857",
                  marginTop: 12,
                }}
              >
                Nombre d&apos;élèves
                <input
                  aria-label="Nombre d'élèves"
                  type="number"
                  min={1}
                  max={MAX_STUDENTS}
                  value={studentCount}
                  disabled={studentNames.length > 0}
                  onChange={(event) =>
                    setStudentCount(Number.parseInt(event.target.value, 10) || 0)
                  }
                  style={{ ...atelierFieldStyle, marginTop: 6, maxWidth: 120 }}
                />
              </label>
              <label
                style={{
                  display: "block",
                  fontSize: 13,
                  fontWeight: 700,
                  color: "#1c2857",
                  marginTop: 12,
                }}
              >
                Prénoms, un par ligne
                <textarea
                  aria-label="Prénoms des élèves"
                  value={namesText}
                  onChange={(event) => setNamesText(event.target.value)}
                  rows={5}
                  placeholder={"Lina\nNoah\nInès"}
                  style={{ ...atelierFieldStyle, marginTop: 6, resize: "vertical" }}
                />
              </label>
              <p className="text-xs" style={{ color: "#64748b", margin: "8px 0 0" }}>
                Laisse les prénoms vides pour numéroter Élève 1, Élève 2, et ainsi de suite.
              </p>
            </>
          )}
          {template.scope === "eleve" ? (
            <label
              style={{
                display: "block",
                fontSize: 13,
                fontWeight: 700,
                color: "#1c2857",
                marginTop: 12,
              }}
            >
              Nombre de périodes
              <input
                aria-label="Nombre de périodes"
                type="number"
                min={1}
                max={5}
                value={periodCount}
                onChange={(event) => setPeriodCount(Number.parseInt(event.target.value, 10) || 0)}
                style={{ ...atelierFieldStyle, marginTop: 6, maxWidth: 120 }}
              />
            </label>
          ) : null}
        </section>

        <section style={atelierCardStyle}>
          <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
            3. Les compétences
          </h2>
          <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1c2857" }}>
            Une compétence par ligne
            <textarea
              aria-label="Liste des compétences"
              value={skillsText}
              onChange={(event) => setSkillsText(event.target.value)}
              rows={8}
              style={{ ...atelierFieldStyle, marginTop: 6, resize: "vertical" }}
            />
          </label>
          <p className="text-xs" style={{ color: "#64748b", margin: "8px 0 0" }}>
            {template.scope === "classe"
              ? "Douze compétences maximum pour la grille de classe. À partir de la neuvième, le PDF est au format paysage."
              : "Douze compétences maximum pour la fiche d'un élève."}
          </p>
        </section>
      </div>

      <section style={{ ...atelierCardStyle, display: "flex", flexDirection: "column", gap: 14 }}>
        <div
          style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}
        >
          <div>
            <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: 0 }}>
              Aperçu
            </h2>
            <p className="text-xs" style={{ color: "#64748b", margin: "4px 0 0" }}>
              {template.scope === "classe"
                ? `${shownStudents} élève(s), ${shownSkills} compétence(s).`
                : `Suivi de ${preview.sheet?.studentName ?? "l'élève"}.`}
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              aria-pressed={variant === "eleve"}
              onClick={() => setVariant("eleve")}
              style={atelierToggleStyle(variant === "eleve")}
            >
              Fiche
            </button>
            <button
              type="button"
              aria-pressed={variant === "corrige"}
              onClick={() => setVariant("corrige")}
              style={atelierToggleStyle(variant === "corrige")}
            >
              Légende
            </button>
          </div>
        </div>
        {preview.error ? (
          <p className="text-sm" style={{ color: "#9a3412", margin: 0 }}>
            {preview.error}
          </p>
        ) : null}
        {preview.sheet ? <ProgresPreview sheet={preview.sheet} variant={variant} /> : null}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button
            type="button"
            disabled={!preview.sheet || busy !== null}
            onClick={() => void download("eleve")}
            style={atelierPrimaryButtonStyle}
          >
            {busy === "eleve" ? "Préparation..." : "Télécharger la fiche"}
          </button>
          <button
            type="button"
            disabled={!preview.sheet || busy !== null}
            onClick={() => void download("corrige")}
            style={atelierGoldButtonStyle}
          >
            {busy === "corrige" ? "Préparation..." : "Télécharger la légende"}
          </button>
        </div>
        <p
          className="text-xs"
          style={{ color: notice ? "#2d9c7a" : "#94a3b8", margin: 0, minHeight: 16 }}
        >
          {notice || "Format A4, prêt à imprimer."}
        </p>
      </section>
    </div>
  );
}
