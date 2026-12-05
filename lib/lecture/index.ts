export { generateLectureSheet } from "@/lib/lecture/generate";
export { markSound, wordCount } from "@/lib/lecture/mark-sound";
export { buildLecturePdf, lecturePdfFileName } from "@/lib/lecture/pdf";
export { assertLectureSounds, getLectureSound, LECTURE_SOUNDS } from "@/lib/lecture/sounds";
export {
  assertLectureCatalog,
  getLectureTemplate,
  LECTURE_TEMPLATES,
  lectureInstruction,
  lectureSheetInstruction,
} from "@/lib/lecture/templates";
export type { FicheVariant, LectureSheet, LectureSound } from "@/lib/lecture/types";
