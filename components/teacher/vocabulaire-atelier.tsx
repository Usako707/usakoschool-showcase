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
import { MesCreations } from "@/components/teacher/mes-creations";
import { PremiumHint } from "@/components/teacher/premium-hint";
import { usePremium } from "@/components/teacher/use-premium";
import { VocabCustomEditor, type CustomWordChoice } from "@/components/teacher/vocab-custom-editor";
import { addAtelierFicheToMonPdf, MonPdfAddButtons } from "@/components/teacher/mon-pdf-tray";
import { VocabPreview } from "@/components/teacher/vocab-preview";
import { atelierFicheEntitlements, FicheError } from "@/lib/fiches/access";
import {
  isVocabConfig,
  type TeacherCreation,
  type VocabCreationConfig,
} from "@/lib/fiches/creations";
import { generateVocabSheet } from "@/lib/vocabulaire/generate";
import { SCRIPTS } from "@/lib/vocabulaire/script";
import { VOCAB_TEMPLATES } from "@/lib/vocabulaire/templates";
import { isTeacherImageId, teacherImageUrl } from "@/lib/teacher-images/format";
import { getBankWord, VOCAB_THEMES } from "@/lib/vocabulaire/themes";
import type { FicheVariant, ScriptId, VocabSheet } from "@/lib/vocabulaire/types";

type BusyState = FicheVariant | "add-eleve" | "add-corrige" | null;

export function VocabulaireAtelier() {
  const premium = usePremium();
  const [themeId, setThemeId] = useState(VOCAB_THEMES[0]?.id ?? "animaux");
  const [source, setSource] = useState<"theme" | "custom">("theme");
  const [customWords, setCustomWords] = useState<CustomWordChoice[]>([]);
  const [templateId, setTemplateId] = useState(VOCAB_TEMPLATES[0].id);
  const [script, setScript] = useState<ScriptId>("script");
  const [seed, setSeed] = useState(1);
  const [variant, setVariant] = useState<FicheVariant>("eleve");
  const [busy, setBusy] = useState<BusyState>(null);
  const [notice, setNotice] = useState("");
  const [noticeProblem, setNoticeProblem] = useState(false);
  const [creationId, setCreationId] = useState<string | null>(null);

  const theme = VOCAB_THEMES.find((item) => item.id === themeId) ?? VOCAB_THEMES[0];
  const template = VOCAB_TEMPLATES.find((item) => item.id === templateId) ?? VOCAB_TEMPLATES[0];

  const preview = useMemo(() => {
    try {
      return {
        sheet: generateVocabSheet({
          templateId: template.id,
          themeId: theme.id,
          script,
          seed,
          entitlements: atelierFicheEntitlements(premium),
          ...(source === "custom"
            ? {
                words: customWords.map((word) => ({
                  id: word.id,
                  label: word.label,
                  ...(word.removed ? { removed: true } : {}),
                })),
              }
            : {}),
        }),
        error: "",
      };
    } catch (error) {
      return {
        sheet: null as VocabSheet | null,
        error: error instanceof FicheError ? error.message : "La fiche n'a pas pu être préparée.",
      };
    }
  }, [customWords, premium, script, seed, source, template.id, theme.id]);

  const draft = useMemo<VocabCreationConfig>(
    () => ({
      version: 1,
      templateId: template.id,
      script,
      source,
      themeId: theme.id,
      seed,
      words:
        source === "custom" ? customWords.map((word) => ({ id: word.id, label: word.label })) : [],
    }),
    [customWords, script, seed, source, template.id, theme.id],
  );

  function openCreation(creation: TeacherCreation) {
    if (!isVocabConfig(creation.config)) {
      return;
    }
    const config = creation.config;
    setTemplateId(config.templateId);
    setScript(config.script);
    setSeed(config.seed);
    setSource(config.source);
    setThemeId(config.themeId);
    setCustomWords(
      config.words.flatMap((word) => {
        const bank = getBankWord(word.id);
        if (bank) {
          return [{ id: bank.id, label: word.label, imageUrl: bank.imageUrl }];
        }
        if (isTeacherImageId(word.id)) {
          return [{ id: word.id, label: word.label, imageUrl: teacherImageUrl(word.id) }];
        }
        return [];
      }),
    );
    setVariant("eleve");
  }

  // Le serveur refait la fiche avec le droit Premium réel, charge les images et
  // dessine l'écriture cursive lui-même.
  async function buildVocabFile(nextVariant: FicheVariant) {
    if (!preview.sheet) return null;
    return fetchServerPdf("vocabulaire", nextVariant, {
      templateId: template.id,
      themeId: theme.id,
      script,
      seed,
      ...(source === "custom"
        ? {
            words: customWords.map((word) => ({
              id: word.id,
              label: word.label,
              ...(word.removed ? { removed: true } : {}),
            })),
          }
        : {}),
    });
  }

  async function download(nextVariant: FicheVariant) {
    if (!preview.sheet) return;
    setBusy(nextVariant);
    setNotice("");
    setNoticeProblem(false);
    try {
      const file = await buildVocabFile(nextVariant);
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
      const file = await buildVocabFile(nextVariant);
      if (!file) return;
      const result = await addAtelierFicheToMonPdf({
        atelier: "vocabulaire",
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
          tool="vocabulaire"
          draft={draft}
          activeId={creationId}
          onActiveId={setCreationId}
          onOpen={openCreation}
        />
        <section style={atelierCardStyle}>
          <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
            1. Les images
          </h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <button
              type="button"
              aria-pressed={source === "theme"}
              onClick={() => setSource("theme")}
              style={atelierToggleStyle(source === "theme")}
            >
              Un thème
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
                Mes mots
              </button>
              <AccessBadge access="premium" />
            </span>
          </div>
          {premium ? (
            <p className="text-xs" style={{ color: "#64748b", margin: "10px 0 0" }}>
              Choisis des images des packs, ou ajoute les tiennes.
            </p>
          ) : (
            <PremiumHint>Mes mots est réservé à l&apos;abonnement Premium.</PremiumHint>
          )}
          {source === "theme" ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
              {VOCAB_THEMES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={item.id === theme.id}
                  onClick={() => setThemeId(item.id)}
                  style={atelierToggleStyle(item.id === theme.id)}
                >
                  {item.title}
                </button>
              ))}
            </div>
          ) : (
            <div style={{ marginTop: 10 }}>
              <VocabCustomEditor
                words={customWords}
                themeId={theme.id}
                onThemeId={setThemeId}
                onChange={setCustomWords}
              />
            </div>
          )}
        </section>

        <section style={atelierCardStyle}>
          <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
            2. Le modèle
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {VOCAB_TEMPLATES.map((item) => {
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
          {source === "theme" || template.mode !== "ecrire" ? (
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
              {source === "custom" ? "Mélanger les étiquettes" : "Autres images"}
            </button>
          ) : null}
        </section>

        <section style={atelierCardStyle}>
          <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
            3. L&apos;écriture
          </h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {SCRIPTS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={script === item.id}
                onClick={() => setScript(item.id)}
                style={atelierToggleStyle(script === item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="text-xs" style={{ color: "#64748b", margin: "10px 0 0" }}>
            {SCRIPTS.find((item) => item.id === script)?.hint}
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
              {source === "custom"
                ? `${template.title}, mes mots.`
                : `${template.title}, ${theme.title.toLowerCase()}.`}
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
        {preview.sheet ? <VocabPreview sheet={preview.sheet} variant={variant} /> : null}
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
