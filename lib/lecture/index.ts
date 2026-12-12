export { generateLectureSheet } from "@/lib/lecture/generate";
export { markSound, wordCount } from "@/lib/lecture/mark-sound";
export {
  isGridWord,
  markGridCell,
  markSentence,
  markSilentLetters,
  SILENT_LETTER_COLOR,
} from "@/lib/lecture/silent-letters";
export {
  generateLetterRecognition,
  getLectureLetter,
  LECTURE_LETTER_GROUPS,
  LECTURE_LETTERS,
} from "@/lib/lecture/letters";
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
