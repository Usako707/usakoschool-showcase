import {
  teacherFicheEntitlements,
  FicheError,
  isTemplateUnlocked,
  type TeacherFicheEntitlements,
} from "@/lib/fiches/access";
import { createRng } from "@/lib/fiches/rng";
import {
  CUSTOM_LECTURE_ACCESS,
  prepareLectureCustom,
  type LectureCustom,
} from "@/lib/lecture/custom";
import {
  generateLetterRecognition,
  getLectureLetter,
  letterInstruction,
} from "@/lib/lecture/letters";
import { getLectureSound } from "@/lib/lecture/sounds";
import { getLectureTemplate, lectureInstruction } from "@/lib/lecture/templates";
import type { LectureSheet } from "@/lib/lecture/types";

export type GenerateLectureInput = {
  templateId: string;
  soundId: string;
  /**
   * La lettre de « Reconnaître la lettre » (a, é, l...). Sans elle, on prend `soundId`.
   */
  letterId?: string;
  seed: number;
  entitlements?: TeacherFicheEntitlements;
  /** Grille, phrase et consigne écrites par la personne (Premium). */
  custom?: LectureCustom;
  /** Gris clair sur les consonnes muettes. Activé par défaut. */
  showSilentLetters?: boolean;
  /** Phrase d'entraînement sous la grille. Masquée par défaut (début de CP). */
  showSentence?: boolean;
};

export function generateLectureSheet(input: GenerateLectureInput): LectureSheet {
  const template = getLectureTemplate(input.templateId);
  const entitlements = input.entitlements ?? teacherFicheEntitlements();
  if (!isTemplateUnlocked(template, entitlements)) {
    throw new FicheError("Ce modèle n'est pas encore disponible.");
  }

  if (template.mode === "lettre") {
    return generateLetterSheet(input, template.id, template.access);
  }

  const custom = input.custom;
  if (custom && !isTemplateUnlocked({ access: CUSTOM_LECTURE_ACCESS }, entitlements)) {
    throw new FicheError("Le mode personnalisé n'est pas encore disponible.");
  }
  const prepared = custom ? prepareLectureCustom(custom) : null;
  const showSentence = input.showSentence === true;

  const sound = getLectureSound(input.soundId);
  const rng = createRng(input.seed);
  const sentence =
    sound.sentences[Math.floor(rng() * sound.sentences.length)] ?? sound.sentences[0];
  const source = template.mode === "complexe" ? sound.complexGrid : sound.simpleGrid;
  const grid = prepared?.grid ?? source.map((row) => [...row]);

  return {
    templateId: template.id,
    access: custom ? CUSTOM_LECTURE_ACCESS : template.access,
    mode: template.mode,
    soundId: sound.id,
    soundLabel: sound.label,
    seed: input.seed,
    title: `Les syllabes du son ${sound.label}`,
    instruction: prepared?.instruction ?? lectureInstruction("eleve", showSentence),
    grid,
    sentence: prepared?.sentence ?? sentence,
    showSilentLetters: input.showSilentLetters !== false,
    showSentence,
    ...(custom ? { custom: true } : {}),
  };
}

function generateLetterSheet(
  input: GenerateLectureInput,
  templateId: string,
  access: LectureSheet["access"],
): LectureSheet {
  if (input.custom) {
    throw new FicheError(
      "Ce modèle ne se personnalise pas : change de grille avec « Autre grille ».",
    );
  }
  const letter = getLectureLetter(input.letterId ?? input.soundId);
  return {
    templateId,
    access,
    mode: "lettre",
    soundId: letter.id,
    soundLabel: letter.id,
    seed: input.seed,
    title: `Reconnaître la lettre ${letter.id}`,
    instruction: letterInstruction(letter.id, "eleve"),
    grid: [],
    sentence: "",
    showSentence: false,
    showSilentLetters: false,
    letters: generateLetterRecognition(letter.id, input.seed),
  };
}
