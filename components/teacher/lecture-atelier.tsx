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
import {
  LectureCustomEditor,
  type LectureCustomDraft,
} from "@/components/teacher/lecture-custom-editor";
import { LecturePreview } from "@/components/teacher/lecture-preview";
import { addAtelierFicheToMonPdf, MonPdfAddButtons } from "@/components/teacher/mon-pdf-tray";
import { PremiumHint } from "@/components/teacher/premium-hint";
import { usePremium } from "@/components/teacher/use-premium";
import { atelierFicheEntitlements, FicheError } from "@/lib/fiches/access";
import { MAX_CUSTOM_SENTENCE } from "@/lib/lecture/custom";
import { generateLectureSheet } from "@/lib/lecture/generate";
import { LECTURE_LETTER_GROUPS, LECTURE_LETTERS } from "@/lib/lecture/letters";
import { LECTURE_SOUND_GROUPS, LECTURE_SOUNDS } from "@/lib/lecture/sounds";
import { LECTURE_TEMPLATES } from "@/lib/lecture/templates";
import type { FicheVariant, LectureSheet } from "@/lib/lecture/types";

type BusyState = FicheVariant | "add-eleve" | "add-corrige" | null;

export function LectureAtelier() {
  const premium = usePremium();
  const [soundId, setSoundId] = useState(LECTURE_SOUNDS[6]?.id ?? "d");
  // « Reconnaître la lettre » travaille sur une lettre seule, pas sur un son.
  const [letterId, setLetterId] = useState("a");
  const [templateId, setTemplateId] = useState(LECTURE_TEMPLATES[0].id);
  const [seed, setSeed] = useState(1);
  const [variant, setVariant] = useState<FicheVariant>("eleve");
  const [source, setSource] = useState<"auto" | "custom">("auto");
  const [overrides, setOverrides] = useState<{ grid?: string[][]; sentence?: string }>({});
  const [customInstruction, setCustomInstruction] = useState("");
  const [showSilentLetters, setShowSilentLetters] = useState(true);
  // Au début du CP, les élèves lisent seulement les syllabes : la phrase est facultative.
  const [showSentence, setShowSentence] = useState(false);
  // Phrase écrite par la maîtresse (Premium). Vide : la phrase du modèle est gardée.
  const [ownSentence, setOwnSentence] = useState("");
  const [busy, setBusy] = useState<BusyState>(null);
  const [notice, setNotice] = useState("");
  const [noticeProblem, setNoticeProblem] = useState(false);

  const sound = LECTURE_SOUNDS.find((item) => item.id === soundId) ?? LECTURE_SOUNDS[0];
  const template = LECTURE_TEMPLATES.find((item) => item.id === templateId) ?? LECTURE_TEMPLATES[0];
  const isLetterTemplate = template.mode === "lettre";

  // Point de départ de la version personnalisée : la grille et la phrase du modèle choisi.
  const start = useMemo(() => {
    const sheet = generateLectureSheet({
      templateId: template.id,
      soundId: sound.id,
      letterId,
      seed,
      // Exemple de départ affiché seulement : le PDF est fabriqué par le serveur avec le vrai droit Premium.
      entitlements: atelierFicheEntitlements(true),
    });
    return { grid: sheet.grid, sentence: sheet.sentence };
  }, [letterId, seed, sound.id, template.id]);
  const draft: LectureCustomDraft = {
    grid: overrides.grid ?? start.grid,
    sentence: overrides.sentence ?? start.sentence,
    instruction: customInstruction,
  };

  // Personnalisation envoyée au générateur : toute la fiche en mode personnalisé,
  // ou seulement la phrase écrite par la maîtresse quand la phrase est ajoutée.
  const customInput = useMemo(
    () =>
      isLetterTemplate
        ? null
        : source === "custom"
          ? {
              grid: overrides.grid ?? start.grid,
              sentence: overrides.sentence ?? start.sentence,
              instruction: customInstruction,
            }
          : showSentence && premium && ownSentence.trim().length > 0
            ? { sentence: ownSentence }
            : null,
    [
      customInstruction,
      isLetterTemplate,
      overrides,
      ownSentence,
      premium,
      showSentence,
      source,
      start,
    ],
  );

  const preview = useMemo(() => {
    try {
      return {
        sheet: generateLectureSheet({
          templateId: template.id,
          soundId: sound.id,
          letterId,
          seed,
          entitlements: atelierFicheEntitlements(premium),
          showSilentLetters,
          showSentence,
          ...(customInput ? { custom: customInput } : {}),
        }),
        error: "",
      };
    } catch (error) {
      return {
        sheet: null as LectureSheet | null,
        error: error instanceof FicheError ? error.message : "La fiche n'a pas pu être préparée.",
      };
    }
  }, [
    premium,
    seed,
    customInput,
    showSilentLetters,
    showSentence,
    sound.id,
    letterId,
    template.id,
  ]);

  // Réglages envoyés au serveur, qui refait la fiche avec le droit Premium réel.
  function requestInput() {
    return {
      templateId: template.id,
      soundId: sound.id,
      ...(isLetterTemplate ? { letterId } : {}),
      seed,
      showSilentLetters,
      showSentence,
      ...(customInput ? { custom: customInput } : {}),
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
        {isLetterTemplate ? (
          <>
            <section style={atelierCardStyle}>
              <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
                1. La lettre
              </h2>
              {LECTURE_LETTER_GROUPS.map((group, groupIndex) => (
                <div key={group.id} style={{ marginTop: groupIndex === 0 ? 0 : 12 }}>
                  <p
                    className="text-xs font-bold"
                    style={{ color: "#64748b", margin: "0 0 6px" }}
                    id={`lecture-lettre-${group.id}`}
                  >
                    {group.label}
                  </p>
                  <div
                    role="group"
                    aria-labelledby={`lecture-lettre-${group.id}`}
                    style={{ display: "flex", flexWrap: "wrap", gap: 8 }}
                  >
                    {LECTURE_LETTERS.filter((item) => item.group === group.id).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={item.id === letterId}
                        onClick={() => setLetterId(item.id)}
                        style={atelierToggleStyle(item.id === letterId)}
                      >
                        {item.id}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <p className="text-xs" style={{ color: "#64748b", margin: "10px 0 0" }}>
                Ce modèle fonctionne avec une lettre seule. Pour un son comme « ch » ou « bl »,
                choisis un modèle de syllabes.
              </p>
            </section>
          </>
        ) : (
          <>
            <section style={atelierCardStyle}>
              <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
                1. Le son
              </h2>
              {LECTURE_SOUND_GROUPS.map((group, groupIndex) => (
                <div key={group.id} style={{ marginTop: groupIndex === 0 ? 0 : 12 }}>
                  <p
                    className="text-xs font-bold"
                    style={{ color: "#64748b", margin: "0 0 6px" }}
                    id={`lecture-son-${group.id}`}
                  >
                    {group.label}
                  </p>
                  <div
                    role="group"
                    aria-labelledby={`lecture-son-${group.id}`}
                    style={{ display: "flex", flexWrap: "wrap", gap: 8 }}
                  >
                    {LECTURE_SOUNDS.filter((item) => item.group === group.id).map((item) => (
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
                </div>
              ))}
            </section>
          </>
        )}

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
        </section>

        {isLetterTemplate ? (
          <>
            <section style={atelierCardStyle}>
              <h2 className="text-sm font-bold" style={{ color: "#1c2857", margin: "0 0 10px" }}>
                3. Le contenu
              </h2>
              <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
                La lettre est montrée en minuscule et en majuscule, en script et en cursive. Les
                élèves l&apos;entourent dans la grille, au milieu de lettres qui lui ressemblent. Il
                n&apos;y a pas de phrase sur cette fiche.
              </p>
              <button
                type="button"
                onClick={() => setSeed((current) => current + 1)}
                style={{ ...atelierToggleStyle(false), marginTop: 12 }}
              >
                Autre grille
              </button>
            </section>
          </>
        ) : (
          <>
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
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  marginTop: 14,
                  color: "#1c2857",
                  fontWeight: 700,
                  fontSize: 14,
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={showSilentLetters}
                  onChange={(event) => setShowSilentLetters(event.target.checked)}
                />
                Griser les lettres muettes
              </label>
              <p className="text-xs" style={{ color: "#64748b", margin: "4px 0 0 24px" }}>
                Les consonnes qu&apos;on n&apos;entend pas (le t de « plat », le s de « gris ») passent
                en gris clair. Les voyelles, comme le e final, restent noires, et les n et m des sons
                nasals (on, an, en, in) aussi.
              </p>
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  marginTop: 14,
                  color: "#1c2857",
                  fontWeight: 700,
                  fontSize: 14,
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={showSentence}
                  onChange={(event) => setShowSentence(event.target.checked)}
                />
                Ajouter une phrase d&apos;entraînement
              </label>
              <p className="text-xs" style={{ color: "#64748b", margin: "4px 0 0 24px" }}>
                Au début du CP, les élèves lisent seulement les syllabes. Coche pour ajouter une
                phrase sous la grille.
              </p>
              {showSentence ? (
                <div
                  style={{
                    marginTop: 10,
                    marginLeft: 24,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  {source === "custom" ? (
                    <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
                      Tu peux écrire ta phrase plus bas, dans « La phrase à lire ».
                    </p>
                  ) : (
                    <>
                      <p
                        aria-live="polite"
                        style={{
                          margin: 0,
                          padding: "8px 10px",
                          borderRadius: 10,
                          background: "rgba(134,98,175,0.08)",
                          color: "#1c2857",
                          fontSize: 14,
                          fontWeight: 600,
                        }}
                      >
                        {preview.sheet?.sentence ?? start.sentence}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSeed((current) => current + 1);
                          setOverrides((current) => ({ grid: current.grid }));
                          setOwnSentence("");
                        }}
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
                        Autre phrase
                      </button>
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                          <label
                            htmlFor="phrase-de-la-maitresse"
                            className="text-xs"
                            style={{ color: "#1c2857", fontWeight: 800 }}
                          >
                            Ou écris ta propre phrase
                          </label>
                          <AccessBadge access="premium" />
                        </span>
                        <textarea
                          id="phrase-de-la-maitresse"
                          value={ownSentence}
                          rows={2}
                          maxLength={MAX_CUSTOM_SENTENCE}
                          disabled={!premium}
                          placeholder={
                            premium
                              ? "Écris ici la phrase que tu veux faire lire."
                              : "Réservé à l'abonnement Premium."
                          }
                          onChange={(event) => setOwnSentence(event.target.value)}
                          style={{
                            ...atelierFieldStyle,
                            resize: "vertical",
                            fontWeight: 600,
                            opacity: premium ? 1 : 0.6,
                          }}
                        />
                        {premium ? (
                          <span className="text-xs" style={{ color: "#64748b" }}>
                            Laisse vide pour garder la phrase du modèle. « Autre phrase » efface ta
                            phrase et en propose une autre.
                          </span>
                        ) : (
                          <PremiumHint>
                            Écrire ta propre phrase est réservé à l&apos;abonnement Premium. Tu peux
                            quand même ajouter la phrase du modèle et en changer avec « Autre phrase
                            ».
                          </PremiumHint>
                        )}
                      </div>
                    </>
                  )}
                </div>
              ) : null}
              {source === "custom" ? (
                <div style={{ marginTop: 12 }}>
                  <LectureCustomEditor
                    draft={draft}
                    showSentence={showSentence}
                    onChange={(next) => {
                      setOverrides({ grid: next.grid, sentence: next.sentence });
                      setCustomInstruction(next.instruction);
                    }}
                    onRestart={() => setOverrides({})}
                  />
                </div>
              ) : null}
            </section>
          </>
        )}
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
              {isLetterTemplate
                ? `${template.title}, lettre ${letterId}.`
                : `${template.title}, son ${sound.label}.`}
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
