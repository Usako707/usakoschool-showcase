export { appleSlots } from "@/lib/maths-cp/apples";
export { generateMathsCpSheet, MATHS_CP_MAX, MATHS_CP_MIN } from "@/lib/maths-cp/generate";
export { buildMathsCpPdf, mathsCpPdfFileName } from "@/lib/maths-cp/pdf";
export {
  connectingLines,
  connectionsMissOtherDots,
  dotsClearOfDecorations,
  relierLayout,
} from "@/lib/maths-cp/relier-layout";
export {
  assertMathsCpCatalog,
  getMathsCpTemplate,
  MATHS_CP_TEMPLATES,
  mathsCpInstruction,
  mathsCpSheetInstruction,
} from "@/lib/maths-cp/templates";
export type { FicheVariant, MathsCpSheet } from "@/lib/maths-cp/types";
