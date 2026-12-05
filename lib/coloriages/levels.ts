import type { LevelId, OperationKind, PromptKind, SimplifyMode } from "@/lib/coloriages/types";

export type LevelGroup = "maternelle" | "elementaire";

export type AdditionRule = {
  minResult: number;
  maxResult: number;
  maxOperand: number;
};

export type SubtractionRule = {
  minResult: number;
  maxResult: number;
  maxMinuend: number;
};

export type MultiplicationRule = {
  tables: readonly number[];
};

export type LevelDefinition = {
  id: LevelId;
  label: string;
  group: LevelGroup;
  maxColors: number;
  minEdge: number;
  maxEdge: number;
  numberMin: number;
  numberMax: number;
  addition: AdditionRule;
  subtraction: SubtractionRule;
  multiplication: MultiplicationRule;
};

export const LEVELS: readonly LevelDefinition[] = [
  {
    id: "PS",
    label: "Petite section",
    group: "maternelle",
    maxColors: 5,
    minEdge: 8,
    maxEdge: 16,
    numberMin: 1,
    numberMax: 5,
    addition: { minResult: 1, maxResult: 10, maxOperand: 10 },
    subtraction: { minResult: 0, maxResult: 10, maxMinuend: 10 },
    multiplication: { tables: [2] },
  },
  {
    id: "MS",
    label: "Moyenne section",
    group: "maternelle",
    maxColors: 5,
    minEdge: 8,
    maxEdge: 20,
    numberMin: 1,
    numberMax: 5,
    addition: { minResult: 1, maxResult: 10, maxOperand: 10 },
    subtraction: { minResult: 0, maxResult: 10, maxMinuend: 10 },
    multiplication: { tables: [2] },
  },
  {
    id: "GS",
    label: "Grande section",
    group: "maternelle",
    maxColors: 6,
    minEdge: 11,
    maxEdge: 32,
    numberMin: 1,
    numberMax: 10,
    addition: { minResult: 1, maxResult: 10, maxOperand: 10 },
    subtraction: { minResult: 0, maxResult: 10, maxMinuend: 10 },
    multiplication: { tables: [2, 5] },
  },
  {
    id: "CP",
    label: "CP",
    group: "elementaire",
    maxColors: 8,
    minEdge: 8,
    maxEdge: 40,
    numberMin: 1,
    numberMax: 10,
    addition: { minResult: 1, maxResult: 10, maxOperand: 10 },
    subtraction: { minResult: 0, maxResult: 10, maxMinuend: 10 },
    multiplication: { tables: [2, 5, 10] },
  },
  {
    id: "CE1",
    label: "CE1",
    group: "elementaire",
    maxColors: 8,
    minEdge: 8,
    maxEdge: 40,
    numberMin: 1,
    numberMax: 10,
    addition: { minResult: 4, maxResult: 20, maxOperand: 20 },
    subtraction: { minResult: 0, maxResult: 18, maxMinuend: 20 },
    multiplication: { tables: [2, 3, 4, 5] },
  },
  {
    id: "CE2",
    label: "CE2 et plus",
    group: "elementaire",
    maxColors: 10,
    minEdge: 8,
    maxEdge: 40,
    numberMin: 1,
    numberMax: 10,
    addition: { minResult: 11, maxResult: 60, maxOperand: 50 },
    subtraction: { minResult: 2, maxResult: 40, maxMinuend: 80 },
    multiplication: { tables: [2, 3, 4, 5, 6, 7, 8, 9, 10] },
  },
];

const LEVEL_BY_ID = new Map(LEVELS.map((level) => [level.id, level]));

export function getLevel(levelId: LevelId): LevelDefinition {
  const level = LEVEL_BY_ID.get(levelId);
  if (!level) {
    throw new Error(`Niveau inconnu: ${levelId}`);
  }
  return level;
}

export type PromptChoice = {
  id: PromptKind;
  label: string;
  hint: string;
};

function joinTables(tables: readonly number[]): string {
  if (tables.length === 1) {
    return `La table de ${tables[0]}.`;
  }
  if (tables.length === 2) {
    return `Les tables de ${tables[0]} et de ${tables[1]}.`;
  }
  const head = tables.slice(0, -1).join(", ");
  return `Les tables de ${head} et de ${tables[tables.length - 1]}.`;
}

export function promptKindsForLevel(levelId: LevelId): PromptChoice[] {
  const level = getLevel(levelId);
  const numberHint = level.numberMax <= 5 ? "Des chiffres de 1 à 5." : "Des chiffres de 1 à 10.";
  const additionHint = `Des calculs jusqu'à ${level.addition.maxResult}.`;

  return [
    { id: "symbol", label: "Couleurs", hint: "Un signe par couleur, à retrouver dans la légende." },
    { id: "number", label: "Chiffres", hint: numberHint },
    { id: "addition", label: "Additions", hint: additionHint },
    {
      id: "subtraction",
      label: "Soustractions",
      hint: "Le résultat n'est jamais négatif.",
    },
    {
      id: "multiplication",
      label: "Multiplications",
      hint: joinTables(level.multiplication.tables),
    },
  ];
}

const LEVEL_RANK: Record<LevelId, number> = {
  PS: 0,
  MS: 1,
  GS: 2,
  CP: 3,
  CE1: 4,
  CE2: 5,
};

/** Plus de 10 cases de côté est trop fin pour la PS. Plus de 20, pour la MS. */
export function minimumLevelForEdge(edge: number): LevelId {
  if (edge > 20) return "GS";
  if (edge > 10) return "MS";
  return "PS";
}

export function levelRank(levelId: LevelId): number {
  return LEVEL_RANK[levelId];
}

export function defaultSimplify(levelId: LevelId): SimplifyMode {
  if (levelId === "PS") return "off";
  if (levelId === "MS" || levelId === "GS") return "regions";
  return "block2";
}

export function isOperationKind(kind: PromptKind): kind is OperationKind {
  return kind === "addition" || kind === "subtraction" || kind === "multiplication";
}
