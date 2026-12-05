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
import {
  LectureCustomEditor,
  type LectureCustomDraft,
} from "@/components/teacher/lecture-custom-editor";
import { LecturePreview } from "@/components/teacher/lecture-preview";
import { addAtelierFicheToMonPdf, MonPdfAddButtons } from "@/components/teacher/mon-pdf-tray";
import { PremiumHint } from "@/components/teacher/premium-hint";
import { usePremium } from "@/components/teacher/use-premium";
import { atelierFicheEntitlements, FicheError } from "@/lib/fiches/access";
import { generateLectureSheet } from "@/lib/lecture/generate";
import { LECTURE_SOUNDS } from "@/lib/lecture/sounds";
import { LECTURE_TEMPLATES } from "@/lib/lecture/templates";
import type { FicheVariant, LectureSheet } from "@/lib/lecture/types";

type BusyState = FicheVariant | "add-eleve" | "add-corrige" | null;

export function LectureAtelier() {
  const premium = usePremium();
  const [soundId, setSoundId] = useState(LECTURE_SOUNDS[6]?.id ?? "d");
  const [templateId, setTemplateId] = useState(LECTURE_TEMPLATES[0].id);
  const [seed, setSeed] = useState(1);
  const [variant, setVariant] = useState<FicheVariant>("eleve");
  const [source, setSource] = useState<"auto" | "custom">("auto");
  const [overrides, setOverrides] = useState<{ grid?: string[][]; sentence?: string }>({});
  const [customInstruction, setCustomInstruction] = useState("");
  const [busy, setBusy] = useState<BusyState>(null);
  const [notice, setNotice] = useState("");
  const [noticeProblem, setNoticeProblem] = useState(false);

  const sound = LECTURE_SOUNDS.find((item) => item.id === soundId) ?? LECTURE_SOUNDS[0];
  const template = LECTURE_TEMPLATES.find((item) => item.id === templateId) ?? LECTURE_TEMPLATES[0];

  // Point de départ de la version personnalisée : la grille et la phrase du modèle choisi.
  const start = useMemo(() => {
    const sheet = generateLectureSheet({
      templateId: template.id,
      soundId: sound.id,
      seed,
      // Exemple de départ affiché seulement : le PDF est fabriqué par le serveur avec le vrai droit Premium.
      entitlements: atelierFicheEntitlements(true),
    });
    return { grid: sheet.grid, sentence: sheet.sentence };
  }, [seed, sound.id, template.id]);
  const draft: LectureCustomDraft = {
    grid: overrides.grid ?? start.grid,
    sentence: overrides.sentence ?? start.sentence,
    instruction: customInstruction,
  };

  const preview = useMemo(() => {
    try {
      return {
        sheet: generateLectureSheet({
          templateId: template.id,
          soundId: sound.id,
          seed,
          entitlements: atelierFicheEntitlements(premium),
          ...(source === "custom"
            ? {
                custom: {
                  grid: overrides.grid ?? start.grid,
                  sentence: overrides.sentence ?? start.sentence,
                  instruction: customInstruction,
                },
              }
            : {}),
        }),
        error: "",
      };
    } catch (error) {
      return {
        sheet: null as LectureSheet | null,
        error: error instanceof FicheError ? error.message : "La fiche n'a pas pu être préparée.",
      };
    }
  }, [customInstruction, overrides, premium, seed, sound.id, source, start, template.id]);

  // Réglages envoyés au serveur, qui refait la fiche avec le droit Premium réel.
  function requestInput() {
    return {
      templateId: template.id,
      soundId: sound.id,
      seed,
      ...(source === "custom"
        ? {
            custom: {
              grid: overrides.grid ?? start.grid,
              sentence: overrides.sentence ?? start.sentence,
              instruction: customInstruction,
            },
          }
        : {}),
    };
  }

  async function download(nextVariant: FicheVariant) {
    if (!preview.sheet) return;
    setBusy(nextVariant);
    setNotice("");
    setNoticeProblem(false);
    try {
      const { bytes, fileName } = await fetchServerPdf("lecture", nextVariant, requestInput());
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
      const { bytes } = await fetchServerPdf("lecture", nextVariant, requestInput());
      const result = await addAtelierFicheToMonPdf({
        atelier: "lecture",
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
            1. Le son
          </h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {LECTURE_SOUNDS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === sound.id}
                onClick={() => setSoundId(item.id)}
                style={atelierToggleStyle(item.id === sound.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </section>

        <section style={atelierCardStyle}>
          <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
            2. Le modèle
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {LECTURE_TEMPLATES.map((item) => {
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
          <button
            type="button"
            onClick={() => {
              setSeed((current) => current + 1);
              setOverrides((current) => ({ grid: current.grid }));
            }}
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
            Autre phrase
          </button>
        </section>

        <section style={atelierCardStyle}>
          <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
            3. Le contenu
          </h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <button
              type="button"
              aria-pressed={source === "auto"}
              onClick={() => setSource("auto")}
              style={atelierToggleStyle(source === "auto")}
            >
              Celui du modèle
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
          {premium ? null : (
            <PremiumHint>
              Écrire ses propres syllabes et sa phrase est réservé à l&apos;abonnement Premium.
            </PremiumHint>
          )}
          {source === "custom" ? (
            <div style={{ marginTop: 12 }}>
              <LectureCustomEditor
                draft={draft}
                onChange={(next) => {
                  setOverrides({ grid: next.grid, sentence: next.sentence });
                  setCustomInstruction(next.instruction);
                }}
                onRestart={() => setOverrides({})}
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
              {`${template.title}, son ${sound.label}.`}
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
        {preview.sheet ? <LecturePreview sheet={preview.sheet} variant={variant} /> : null}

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
