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
import { getLectureSound } from "@/lib/lecture/sounds";
import { getLectureTemplate, lectureInstruction } from "@/lib/lecture/templates";
import type { LectureSheet } from "@/lib/lecture/types";

export type GenerateLectureInput = {
  templateId: string;
  soundId: string;
  seed: number;
  entitlements?: TeacherFicheEntitlements;
  /** Grille, phrase et consigne écrites par la personne (Premium). */
  custom?: LectureCustom;
};

export function generateLectureSheet(input: GenerateLectureInput): LectureSheet {
  const template = getLectureTemplate(input.templateId);
  const entitlements = input.entitlements ?? teacherFicheEntitlements();
  if (!isTemplateUnlocked(template, entitlements)) {
    throw new FicheError("Ce modèle n'est pas encore disponible.");
  }

  const custom = input.custom;
  if (custom && !isTemplateUnlocked({ access: CUSTOM_LECTURE_ACCESS }, entitlements)) {
    throw new FicheError("Le mode personnalisé n'est pas encore disponible.");
  }
  const prepared = custom ? prepareLectureCustom(custom) : null;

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
    instruction: prepared?.instruction ?? lectureInstruction("eleve"),
    grid,
    sentence: prepared?.sentence ?? sentence,
    ...(custom ? { custom: true } : {}),
  };
}
