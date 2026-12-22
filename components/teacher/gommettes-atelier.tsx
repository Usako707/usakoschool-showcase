"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { GommettePreview } from "@/components/teacher/gommette-preview";
import { addAtelierFicheToMonPdf, MonPdfAddButtons } from "@/components/teacher/mon-pdf-tray";
import { MathCustomEditor } from "@/components/teacher/math-custom-editor";
import { MesCreations } from "@/components/teacher/mes-creations";
import { PremiumHint } from "@/components/teacher/premium-hint";
import { usePremium } from "@/components/teacher/use-premium";
import {
  AccessBadge,
  atelierCardStyle,
  atelierGoldButtonStyle,
  atelierPrimaryButtonStyle,
  atelierToggleStyle,
  fetchServerPdf,
  pdfErrorMessage,
  savePdf,
} from "@/components/teacher/atelier-ui";
import { atelierFicheEntitlements, FicheError } from "@/lib/fiches/access";
import {
  isGommetteConfig,
  type GommetteCreationConfig,
  type TeacherCreation,
} from "@/lib/fiches/creations";
import { choicesFromSheet, customKindFor, type CustomMathChoices } from "@/lib/gommettes/custom";
import { generateMathSheet } from "@/lib/gommettes/generate";
import {
  getMathLevel,
  isMaternelleMathLevel,
  MATH_LEVELS,
  MATERNELLE_MATH_LEVELS,
} from "@/lib/gommettes/levels";
import { MATH_TEMPLATES, templatesForLevel } from "@/lib/gommettes/templates";
import type { FicheVariant, LevelId, MathSheet } from "@/lib/gommettes/types";

type BusyState = FicheVariant | "add-eleve" | "add-corrige" | null;

export function GommettesAtelier() {
  const premium = usePremium();
  const [levelId, setLevelId] = useState<LevelId>("PS");
  const [templateId, setTemplateId] = useState(MATH_TEMPLATES[0].id);
  const [source, setSource] = useState<"auto" | "custom">("auto");
  const [choices, setChoices] = useState<CustomMathChoices | null>(null);
  const [seed, setSeed] = useState(1);
  const [variant, setVariant] = useState<FicheVariant>("eleve");
  const [busy, setBusy] = useState<BusyState>(null);
  const [notice, setNotice] = useState("");
  const [noticeProblem, setNoticeProblem] = useState(false);
  const [creationId, setCreationId] = useState<string | null>(null);
  const seedRef = useRef(seed);
  seedRef.current = seed;

  const available = templatesForLevel(levelId);
  const template = available.find((item) => item.id === templateId) ?? available[0];
  const level = MATH_LEVELS.find((item) => item.id === levelId) ?? MATH_LEVELS[0];

  const preview = useMemo(() => {
    if (!template) {
      return { sheet: null as MathSheet | null, error: "Aucun modèle pour ce niveau." };
    }
    try {
      return {
        sheet: generateMathSheet({
          templateId: template.id,
          levelId,
          seed,
          entitlements: atelierFicheEntitlements(premium),
          ...(source === "custom" &&
          choices &&
          choices.kind === customKindFor(template.mode, levelId)
            ? { custom: choices }
            : {}),
        }),
        error: "",
      };
    } catch (error) {
      return {
        sheet: null,
        error: error instanceof FicheError ? error.message : "La fiche n'a pas pu être préparée.",
      };
    }
  }, [choices, levelId, premium, seed, source, template]);

  useEffect(() => {
    if (source !== "custom" || !template) {
      return;
    }
    const kind = customKindFor(template.mode, levelId);
    setChoices((current) => {
      if (current?.kind === kind) {
        return current;
      }
      try {
        const sheet = generateMathSheet({
          templateId: template.id,
          levelId,
          seed: seedRef.current,
          entitlements: atelierFicheEntitlements(premium),
        });
        return choicesFromSheet(sheet);
      } catch {
        return current;
      }
    });
  }, [levelId, premium, source, template]);

  const draft = useMemo<GommetteCreationConfig>(
    () => ({
      version: 1,
      templateId: template?.id ?? MATH_TEMPLATES[0].id,
      levelId,
      seed,
      source,
      choices: source === "custom" ? choices : null,
    }),
    [choices, levelId, seed, source, template],
  );

  function enableCustom() {
    if (!premium || !template) {
      return;
    }
    const kind = customKindFor(template.mode, levelId);
    setSource("custom");
    setChoices((current) => {
      if (current?.kind === kind) {
        return current;
      }
      if (preview.sheet) {
        return choicesFromSheet(preview.sheet);
      }
      return current;
    });
  }

  function openCreation(creation: TeacherCreation) {
    if (!isGommetteConfig(creation.config)) {
      return;
    }
    const config = creation.config;
    setLevelId(config.levelId);
    setTemplateId(config.templateId);
    setSeed(config.seed);
    setSource(config.source);
    setChoices(config.choices);
    setVariant("eleve");
  }

  // Le serveur refait la fiche avec le droit Premium réel et charge les images lui-même.
  async function buildMathPdfFile(nextVariant: FicheVariant) {
    if (!preview.sheet || !template) return null;
    return fetchServerPdf("gommettes", nextVariant, {
      templateId: template.id,
      levelId,
      seed,
      ...(source === "custom" && choices && choices.kind === customKindFor(template.mode, levelId)
        ? { custom: choices }
        : {}),
    });
  }

  async function download(nextVariant: FicheVariant) {
    if (!preview.sheet) return;
    setBusy(nextVariant);
    setNotice("");
    setNoticeProblem(false);
    try {
      const file = await buildMathPdfFile(nextVariant);
      if (!file) return;
      savePdf(file.bytes, file.fileName);
      setNotice(nextVariant === "corrige" ? "Le corrigé est prêt." : "La fiche est prête.");
    } catch (error) {
      setNoticeProblem(true);
      setNotice(pdfErrorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  async function addToMonPdf(nextVariant: FicheVariant) {
    if (!preview.sheet) return;
    setBusy(nextVariant === "corrige" ? "add-corrige" : "add-eleve");
    setNotice("");
    setNoticeProblem(false);
    try {
      const file = await buildMathPdfFile(nextVariant);
      if (!file) return;
      const result = await addAtelierFicheToMonPdf({
        atelier: "gommettes",
        title: preview.sheet.title,
        variant: nextVariant,
        bytes: file.bytes,
      });
      setNoticeProblem(!result.ok);
      setNotice(result.message);
    } catch (error) {
      setNoticeProblem(true);
      setNotice(pdfErrorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="atelier-layout">
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <MesCreations
          tool="gommettes"
          draft={draft}
          activeId={creationId}
          onActiveId={setCreationId}
          onOpen={openCreation}
        />
        <section style={atelierCardStyle}>
          <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
            1. Le niveau
          </h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {MATERNELLE_MATH_LEVELS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === levelId}
                onClick={() => {
                  setLevelId(item.id);
                  setVariant("eleve");
                }}
                style={atelierToggleStyle(item.id === levelId)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="text-xs" style={{ color: "#64748b", margin: "10px 0 0" }}>
            Pour la maternelle : petite, moyenne et grande section. Les nombres changent selon le
            niveau. Ils restent positifs, jamais négatifs.
          </p>
          {!isMaternelleMathLevel(levelId) ? (
            <p className="text-xs" style={{ color: "#6b4d91", margin: "6px 0 0" }}>
              Cette création enregistrée est au niveau {getMathLevel(levelId).label}, un ancien
              niveau qui n&apos;est plus proposé ici. Tu peux la garder et l&apos;imprimer, ou
              choisir un niveau de maternelle pour continuer.
            </p>
          ) : null}
        </section>

        <section style={atelierCardStyle}>
          <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
            2. Le modèle
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {available.map((item) => {
              const selected = item.id === template?.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    if (item.access === "premium" && !premium) return;
                    setTemplateId(item.id);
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
          {source === "auto" ? (
            <button
              type="button"
              onClick={() => setSeed((current) => current + 1)}
              style={{
                marginTop: 12,
                border: "none",
                background: "transparent",
                color: "#6b4d91",
                fontWeight: 800,
                fontSize: 13,
                cursor: "pointer",
                padding: 0,
              }}
            >
              Autres nombres
            </button>
          ) : null}
        </section>

        <section style={atelierCardStyle}>
          <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
            3. Les valeurs
          </h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <button
              type="button"
              aria-pressed={source === "auto"}
              onClick={() => setSource("auto")}
              style={atelierToggleStyle(source === "auto")}
            >
              Nombres automatiques
            </button>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                aria-pressed={source === "custom"}
                onClick={enableCustom}
                style={atelierToggleStyle(source === "custom")}
              >
                Mes choix
              </button>
              <AccessBadge access="premium" />
            </span>
          </div>
          {premium ? null : (
            <PremiumHint>Mes choix est réservé à l&apos;abonnement Premium.</PremiumHint>
          )}
          {source === "custom" && choices && template ? (
            <div style={{ marginTop: 12 }}>
              <MathCustomEditor
                mode={template.mode}
                level={level}
                choices={choices}
                onChange={setChoices}
              />
            </div>
          ) : null}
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
              {template ? `${template.title}, ${level.label.toLowerCase()}.` : "Choisis un modèle."}
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              aria-pressed={variant === "eleve"}
              onClick={() => setVariant("eleve")}
              style={atelierToggleStyle(variant === "eleve")}
            >
              Fiche élève
            </button>
            <button
              type="button"
              aria-pressed={variant === "corrige"}
              onClick={() => setVariant("corrige")}
              style={atelierToggleStyle(variant === "corrige")}
            >
              Corrigé
            </button>
          </div>
        </div>

        {preview.error ? (
          <p className="text-sm" style={{ color: "#9a3412", margin: 0 }}>
            {preview.error}
          </p>
        ) : null}
        {preview.sheet ? <GommettePreview sheet={preview.sheet} variant={variant} /> : null}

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
            {busy === "corrige" ? "Préparation..." : "Télécharger le corrigé"}
          </button>
          <MonPdfAddButtons
            disabled={!preview.sheet || busy !== null}
            busy={busy}
            onAdd={(variant) => void addToMonPdf(variant)}
          />
        </div>
        <p
          className="text-xs"
          style={{
            color: notice ? (noticeProblem ? "#9a3412" : "#2d9c7a") : "#94a3b8",
            margin: 0,
            minHeight: 16,
          }}
        >
          {notice || "Format A4, prêt à imprimer."}
        </p>
      </section>
    </div>
  );
}
