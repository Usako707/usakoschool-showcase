export type DrawingAccess = "free" | "premium";

export type DrawingTheme = "animaux" | "fruits" | "vehicules" | "meteo";

export type PaletteColor = {
  key: string;
  name: string;
  hex: string;
};

/**
 * Un dessin est une grille de lettres. Chaque lettre pointe vers une couleur.
 * `access` permet de marquer un dessin Premium plus tard, sans paiement pour l'instant.
 */
export type MysteryDrawing = {
  id: string;
  title: string;
  theme: DrawingTheme;
  themeLabel: string;
  packSlug: string;
  access: DrawingAccess;
  rows: readonly string[];
  palette: readonly PaletteColor[];
};

export type LevelId = "PS" | "MS" | "GS" | "CP" | "CE1" | "CE2";

export type PromptKind = "symbol" | "number" | "addition" | "subtraction" | "multiplication";

export type OperationKind = "addition" | "subtraction" | "multiplication";

export type SymbolId =
  | "circle"
  | "square"
  | "triangle"
  | "diamond"
  | "star"
  | "heart"
  | "plus"
  | "drop";

export type Operation = {
  kind: OperationKind;
  left: number;
  right: number;
  result: number;
};

export type LegendEntry = {
  colorKey: string;
  colorName: string;
  hex: string;
  result: number | null;
  symbol: SymbolId | null;
};

export type SimplifyMode = "off" | "regions" | "block2" | "block3";

export type CellSizeId = "s" | "m" | "l";

export type CellRole = "paint" | "background" | "outline";

export type SheetCell = {
  row: number;
  col: number;
  colorKey: string;
  label: string;
  symbol: SymbolId | null;
  operation: Operation | null;
  zoneId: number;
  anchor: boolean;
  spanW: number;
  spanH: number;
  boxLeft: number;
  boxUp: number;
  labelLines: string[];
  role: CellRole;
};

export type MysterySheet = {
  drawingId: string;
  levelId: LevelId;
  promptKind: PromptKind;
  seed: number;
  rows: number;
  cols: number;
  simplify: SimplifyMode;
  cellSize: CellSizeId;
  backgroundKey: string | null;
  outlineBlack: boolean;
  /** Grille gris clair à l'intérieur des zones. Désactivée : seulement les limites de zone. */
  lightGrid: boolean;
  cells: SheetCell[];
  legend: LegendEntry[];
};

export type SheetVariant = "eleve" | "corrige";

export class ColoriageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ColoriageError";
  }
}
