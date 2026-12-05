export { isDrawingUnlocked, teacherColoriageEntitlements } from "@/lib/coloriages/access";
export type { TeacherColoriageEntitlements } from "@/lib/coloriages/access";
export {
  DRAWINGS,
  assertDrawingCatalog,
  drawingEdge,
  fallbackDrawing,
  findDrawing,
  getDrawing,
} from "@/lib/coloriages/drawings";
export { drawingFromPixelSecret, nearestColorName } from "@/lib/coloriages/pixel-secret";
export {
  drawingAvailability,
  drawingsForLevel,
  formatPrompt,
  generateMysterySheet,
  isDrawingOffered,
} from "@/lib/coloriages/generate";
export { LEVELS, defaultSimplify, getLevel, promptKindsForLevel } from "@/lib/coloriages/levels";
export { COLORIAGE_SYMBOLS, symbolLabel } from "@/lib/coloriages/symbols";
export { buildMysteryPdf, mysteryPdfFileName } from "@/lib/coloriages/pdf";
export {
  buildZones,
  detectBackgroundKey,
  isNearBlack,
  mergeThinZones,
} from "@/lib/coloriages/zones";
export type {
  CellSizeId,
  DrawingAccess,
  LegendEntry,
  LevelId,
  MysteryDrawing,
  MysterySheet,
  PromptKind,
  SheetVariant,
  SimplifyMode,
} from "@/lib/coloriages/types";
