// Export PDF des fiches de l'atelier, fait par le serveur.
//
// Le navigateur envoie seulement les réglages de la fiche (modèle, graine, texte
// personnalisé). Le serveur refait la fiche avec le droit Premium réel de la
// personne (jamais celui annoncé par le navigateur), puis construit le PDF.
// Un modèle Premium ou un mode personnalisé est donc refusé sans abonnement,
// même si le JavaScript du navigateur est modifié.
//
// Ce module ne touche ni la base ni le disque : tout passe par `RenderDeps`,
// ce qui permet de le tester sans serveur.

import { FicheError, type TeacherFicheEntitlements } from "@/lib/fiches/access";
import { parseGommetteChoices } from "@/lib/fiches/creations";
import { generateMathSheet } from "@/lib/gommettes/generate";
import { customKindFor, mathImageUrls } from "@/lib/gommettes/custom";
import { getMathLevel } from "@/lib/gommettes/levels";
import { getMathTemplate } from "@/lib/gommettes/templates";
import type { LevelId } from "@/lib/gommettes/types";
import { buildMathPdf, mathPdfFileName } from "@/lib/gommettes/pdf";
import { generateLectureSheet } from "@/lib/lecture/generate";
import { NO_LETTER_IMAGES, rasterizeLetterImages } from "@/lib/lecture/letters-cursive";
import { buildLecturePdf, lecturePdfFileName } from "@/lib/lecture/pdf";
import { generateMathsCpSheet } from "@/lib/maths-cp/generate";
import { buildMathsCpPdf, mathsCpPdfFileName } from "@/lib/maths-cp/pdf";
import { generateProgressSheet } from "@/lib/progres/generate";
import { buildProgressPdf, progressPdfFileName } from "@/lib/progres/pdf";
import type { TeacherImageAccessLoader } from "@/lib/teacher-images/format";
import { collectTeacherImageIds } from "@/lib/teacher-images/format";
import { rasterizeCursiveWords } from "@/lib/vocabulaire/cursive-raster";
import { generateVocabSheet } from "@/lib/vocabulaire/generate";
import { buildVocabPdf, vocabPdfFileName } from "@/lib/vocabulaire/pdf";
import type { ScriptId } from "@/lib/vocabulaire/types";

export const RENDER_TOOLS = ["lecture", "maths_cp", "vocabulaire", "gommettes", "progres"] as const;
export type RenderTool = (typeof RENDER_TOOLS)[number];

/** Plafond du corps de la demande (JSON de réglages). */
export const RENDER_MAX_BODY_BYTES = 64 * 1024;

export type RenderDeps = {
  /** Droit Premium réel, calculé par le serveur. */
  entitlements: TeacherFicheEntitlements;
  /** Images de la banque personnelle : seules celles de la personne sont acceptées. */
  imageAccess: TeacherImageAccessLoader;
  /** Images (catalogue ou banque personnelle) en data URL PNG ou JPEG, par adresse. */
  loadImages(urls: string[]): Promise<Record<string, string>>;
  /** Octets de la police cursive. */
  cursiveFont(): Promise<Uint8Array>;
};

export type RenderResult =
  | { ok: true; bytes: ArrayBuffer; fileName: string }
  | { ok: false; error: string; status: number };

const SCRIPTS = new Set<ScriptId>(["capitales", "script", "cursive"]);
const LEVELS = new Set<LevelId>(["PS", "MS", "GS", "CP", "CE1", "CE2"]);
const MAX_LINES = 60;
const MAX_LINE_LENGTH = 200;

function record(value: unknown, message = "La demande est incomplète."): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new FicheError(message);
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, fallback: string | undefined, max: number): string {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== "string" || value.length > max) {
    throw new FicheError("Un texte de la fiche est invalide ou trop long.");
  }
  return value;
}

function seedOf(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 1_000_000_000) {
    throw new FicheError("Le mélange de la fiche est invalide.");
  }
  return value;
}

function lines(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_LINES) {
    throw new FicheError("Une liste de la fiche est invalide.");
  }
  return value.map((item) => text(item, undefined, MAX_LINE_LENGTH));
}

function optionalInt(value: unknown, message: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new FicheError(message);
  }
  return value;
}

type Variant = "eleve" | "corrige";

function pdf(bytes: ArrayBuffer, fileName: string): RenderResult {
  return { ok: true, bytes, fileName };
}

export async function renderFichePdf(raw: unknown, deps: RenderDeps): Promise<RenderResult> {
  try {
    const body = record(raw);
    const tool = body.tool;
    const variant = body.variant;
    if (typeof tool !== "string" || !(RENDER_TOOLS as readonly string[]).includes(tool)) {
      throw new FicheError("Cet outil est inconnu.");
    }
    if (variant !== "eleve" && variant !== "corrige") {
      throw new FicheError("Choisis la fiche élève ou le corrigé.");
    }
    const input = record(body.input);
    const entitlements = deps.entitlements;

    if (tool === "lecture") {
      const sheet = generateLectureSheet({
        templateId: text(input.templateId, undefined, 80),
        soundId: text(input.soundId, undefined, 80),
        ...(input.letterId !== undefined ? { letterId: text(input.letterId, undefined, 80) } : {}),
        seed: seedOf(input.seed),
        entitlements,
        showSilentLetters: input.showSilentLetters !== false,
        showSentence: input.showSentence === true,
        ...(input.custom !== undefined
          ? { custom: record(input.custom) as Parameters<typeof generateLectureSheet>[0]["custom"] }
          : {}),
      });
      // « Reconnaître la lettre » : les lettres cursives sont des images de la police Marelle.
      const letterImages = sheet.letters
        ? rasterizeLetterImages(sheet.letters, await deps.cursiveFont())
        : NO_LETTER_IMAGES;
      return pdf(buildLecturePdf(sheet, variant, letterImages), lecturePdfFileName(sheet, variant));
    }

    if (tool === "maths_cp") {
      const target =
        input.target === "auto" ? "auto" : optionalInt(input.target, "Choisis un nombre.");
      const sheet = generateMathsCpSheet({
        templateId: text(input.templateId, undefined, 80),
        seed: seedOf(input.seed),
        ...(target !== undefined ? { target } : {}),
        entitlements,
        ...(input.custom !== undefined
          ? { custom: record(input.custom) as Parameters<typeof generateMathsCpSheet>[0]["custom"] }
          : {}),
      });
      return pdf(buildMathsCpPdf(sheet, variant), mathsCpPdfFileName(sheet, variant));
    }

    if (tool === "progres") {
      const sheet = generateProgressSheet({
        templateId: text(input.templateId, undefined, 80),
        title: text(input.title, "", 80),
        className: text(input.className, "", 80),
        studentName: text(input.studentName, "", 80),
        skills: lines(input.skills),
        studentNames: lines(input.studentNames),
        ...(input.studentCount !== undefined
          ? { studentCount: optionalInt(input.studentCount, "Choisis un nombre d'élèves.") }
          : {}),
        ...(input.periodCount !== undefined
          ? { periodCount: optionalInt(input.periodCount, "Choisis un nombre de périodes.") }
          : {}),
        entitlements,
      });
      return pdf(buildProgressPdf(sheet, variant), progressPdfFileName(sheet, variant));
    }

    if (tool === "gommettes") {
      const levelId = input.levelId;
      if (typeof levelId !== "string" || !LEVELS.has(levelId as LevelId)) {
        throw new FicheError("Ce niveau est inconnu.");
      }
      const templateId = text(input.templateId, undefined, 80);
      const template = getMathTemplate(templateId);
      const level = getMathLevel(levelId as LevelId);
      const custom =
        input.custom === undefined || input.custom === null
          ? null
          : parseGommetteChoices(input.custom, template.mode, level.id);
      if (custom && custom.kind !== customKindFor(template.mode, level.id)) {
        throw new FicheError("Ces choix ne vont pas avec ce modèle.");
      }
      const sheet = generateMathSheet({
        templateId,
        levelId: level.id,
        seed: seedOf(input.seed),
        entitlements,
        ...(custom ? { custom } : {}),
      });
      const images = await deps.loadImages(mathImageUrls(sheet));
      return pdf(buildMathPdf(sheet, variant, images), mathPdfFileName(sheet, variant));
    }

    // vocabulaire
    const script = input.script;
    if (typeof script !== "string" || !SCRIPTS.has(script as ScriptId)) {
      throw new FicheError("Cette écriture n'est pas disponible.");
    }
    let words: Array<{ id: string; label: string; removed?: boolean }> | undefined;
    if (input.words !== undefined) {
      if (!Array.isArray(input.words) || input.words.length > 12) {
        throw new FicheError("Choisis les images de la fiche.");
      }
      words = input.words.map((item) => {
        const word = record(item, "Cette image n'est pas dans la banque.");
        const id = text(word.id, undefined, 80);
        const label = text(word.label, undefined, 80);
        return word.removed === true ? { id, label, removed: true } : { id, label };
      });
    }
    const access = words ? await deps.imageAccess(collectTeacherImageIds(words)) : undefined;
    const sheet = generateVocabSheet({
      templateId: text(input.templateId, undefined, 80),
      themeId: text(input.themeId, undefined, 80),
      script: script as ScriptId,
      seed: seedOf(input.seed),
      entitlements,
      ...(words ? { words, ...(access ? { images: access } : {}) } : {}),
    });
    const images = await deps.loadImages(
      sheet.cards
        .filter((card) => card.imageUrl && !card.imageRemoved)
        .map((card) => card.imageUrl),
    );
    let cursiveImages: Record<string, string> = {};
    if (sheet.script === "cursive") {
      cursiveImages = rasterizeCursiveWords(
        [...sheet.cards.map((card) => card.formatted), ...sheet.labels.map((l) => l.formatted)],
        await deps.cursiveFont(),
      );
    }
    return pdf(
      buildVocabPdf(sheet, variant as Variant, images, cursiveImages),
      vocabPdfFileName(sheet, variant as Variant),
    );
  } catch (error) {
    if (error instanceof FicheError) {
      return { ok: false, error: error.message, status: 400 };
    }
    return { ok: false, error: "La fiche n'a pas pu être préparée.", status: 400 };
  }
}
