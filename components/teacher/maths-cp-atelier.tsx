"use client";

import { useMemo, useState } from "react";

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
import { MathsCpCustomEditor } from "@/components/teacher/maths-cp-custom-editor";
import { MathsCpPreview } from "@/components/teacher/maths-cp-preview";
import { addAtelierFicheToMonPdf, MonPdfAddButtons } from "@/components/teacher/mon-pdf-tray";
import { PremiumHint } from "@/components/teacher/premium-hint";
import { usePremium } from "@/components/teacher/use-premium";
import { atelierFicheEntitlements, FicheError } from "@/lib/fiches/access";
import { customContentFromSheet, type MathsCpCustomContent } from "@/lib/maths-cp/custom";
import { generateMathsCpSheet, MATHS_CP_MAX, MATHS_CP_MIN } from "@/lib/maths-cp/generate";
import { MATHS_CP_TEMPLATES } from "@/lib/maths-cp/templates";
import type { FicheVariant, MathsCpMode, MathsCpSheet } from "@/lib/maths-cp/types";

type BusyState = FicheVariant | "add-eleve" | "add-corrige" | null;
type TargetChoice = "auto" | number;

const TARGETS: TargetChoice[] = [
  "auto",
  ...Array.from({ length: MATHS_CP_MAX - MATHS_CP_MIN + 1 }, (_, index) => MATHS_CP_MIN + index),
];

export function MathsCpAtelier() {
  const premium = usePremium();
  const [templateId, setTemplateId] = useState(MATHS_CP_TEMPLATES[0].id);
  const [target, setTarget] = useState<TargetChoice>("auto");
  const [seed, setSeed] = useState(1);
  const [variant, setVariant] = useState<FicheVariant>("eleve");
  const [source, setSource] = useState<"auto" | "custom">("auto");
  const [drafts, setDrafts] = useState<Partial<Record<MathsCpMode, MathsCpCustomContent>>>({});
  const [customInstruction, setCustomInstruction] = useState("");
  const [busy, setBusy] = useState<BusyState>(null);
  const [notice, setNotice] = useState("");
  const [noticeProblem, setNoticeProblem] = useState(false);

  const template =
    MATHS_CP_TEMPLATES.find((item) => item.id === templateId) ?? MATHS_CP_TEMPLATES[0];
  const usesTarget = template.mode === "decomposer";

  // Point de départ de la version personnalisée : un exemple automatique de ce modèle.
  const startContent = useMemo(
    () =>
      customContentFromSheet(
        generateMathsCpSheet({
          templateId: template.id,
          seed,
          // Exemple de départ affiché seulement : le PDF est fabriqué par le serveur avec le vrai droit Premium.
          entitlements: atelierFicheEntitlements(true),
        }),
      ),
    [seed, template.id],
  );
  const customContent = drafts[template.mode] ?? startContent;

  const preview = useMemo(() => {
    try {
      return {
        sheet: generateMathsCpSheet({
          templateId: template.id,
          seed,
          entitlements: atelierFicheEntitlements(premium),
          ...(source === "custom"
            ? { custom: { content: customContent, instruction: customInstruction } }
            : usesTarget
              ? { target }
              : {}),
        }),
        error: "",
      };
    } catch (error) {
      return {
        sheet: null as MathsCpSheet | null,
        error: error instanceof FicheError ? error.message : "La fiche n'a pas pu être préparée.",
      };
    }
  }, [customContent, customInstruction, premium, seed, source, target, template.id, usesTarget]);

  // Réglages envoyés au serveur, qui refait la fiche avec le droit Premium réel.
  function requestInput() {
    return {
      templateId: template.id,
      seed,
      ...(source === "custom"
        ? { custom: { content: customContent, instruction: customInstruction } }
        : usesTarget
          ? { target }
          : {}),
    };
  }

  async function download(nextVariant: FicheVariant) {
    if (!preview.sheet) return;
    setBusy(nextVariant);
    setNotice("");
    setNoticeProblem(false);
    try {
      const { bytes, fileName } = await fetchServerPdf("maths_cp", nextVariant, requestInput());
      savePdf(bytes, fileName);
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
      const { bytes } = await fetchServerPdf("maths_cp", nextVariant, requestInput());
      const result = await addAtelierFicheToMonPdf({
        atelier: "maths-cp",
        title: preview.sheet.title,
        variant: nextVariant,
        bytes,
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
        <section style={atelierCardStyle}>
          <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
            1. Le modèle
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {MATHS_CP_TEMPLATES.map((item) => {
              const selected = item.id === template.id;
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
        </section>

        <section style={atelierCardStyle}>
          <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
            2. Le contenu
          </h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <button
              type="button"
              aria-pressed={source === "auto"}
              onClick={() => setSource("auto")}
              style={atelierToggleStyle(source === "auto")}
            >
              Automatique
            </button>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                aria-pressed={source === "custom"}
                onClick={() => {
                  if (!premium) return;
                  setSource("custom");
                }}
                style={atelierToggleStyle(source === "custom")}
              >
                Personnalisé
              </button>
              <AccessBadge access="premium" />
            </span>
          </div>
          {premium ? (
            <p className="text-xs" style={{ color: "#64748b", margin: "10px 0 0" }}>
              Écris tes propres nombres, calculs et consigne.
            </p>
          ) : (
            <PremiumHint>
              Écrire ses propres exercices est réservé à l&apos;abonnement Premium.
            </PremiumHint>
          )}
          {source === "custom" ? (
            <div style={{ marginTop: 12 }}>
              <MathsCpCustomEditor
                content={customContent}
                instruction={customInstruction}
                onContent={(next) => setDrafts((current) => ({ ...current, [next.mode]: next }))}
                onInstruction={setCustomInstruction}
                onRestart={() => {
                  setSeed((current) => current + 1);
                  setDrafts((current) => ({ ...current, [template.mode]: undefined }));
                }}
              />
            </div>
          ) : null}
        </section>

        {usesTarget && source === "auto" ? (
          <section style={atelierCardStyle}>
            <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
              3. Le nombre
            </h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {TARGETS.map((item) => (
                <button
                  key={String(item)}
                  type="button"
                  aria-pressed={item === target}
                  onClick={() => setTarget(item)}
                  style={atelierToggleStyle(item === target)}
                >
                  {item === "auto" ? "Au hasard" : item}
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {source === "auto" ? (
          <button
            type="button"
            onClick={() => setSeed((current) => current + 1)}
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
            {usesTarget ? "Autres nombres" : "Autre fiche"}
          </button>
        ) : null}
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
              {template.title}.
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
        {preview.sheet ? <MathsCpPreview sheet={preview.sheet} variant={variant} /> : null}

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
