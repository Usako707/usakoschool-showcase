export {
  atelierFicheEntitlements,
  isTemplateUnlocked,
  teacherFicheEntitlements,
} from "@/lib/fiches/access";
export { gommetteColor, dotPositions, GOMMETTE_COLORS } from "@/lib/gommettes/dots";
export { exerciseCount, generateMathSheet, sheetNumbers } from "@/lib/gommettes/generate";
export { getMathLevel, MATH_LEVELS } from "@/lib/gommettes/levels";
export { buildMathPdf, mathPdfFileName } from "@/lib/gommettes/pdf";
export {
  assertMathCatalog,
  getMathTemplate,
  MATH_TEMPLATES,
  mathInstruction,
  templatesForLevel,
} from "@/lib/gommettes/templates";
export type { MathMode, MathSheet, MathTemplate, LevelId } from "@/lib/gommettes/types";
