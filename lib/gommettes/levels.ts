import { FicheError } from "@/lib/fiches/access";

import type { LevelDefinition, LevelId } from "@/lib/gommettes/types";

export const MATH_LEVELS: readonly LevelDefinition[] = [
  {
    id: "PS",
    label: "Petite section",
    countMin: 1,
    countMax: 3,
    addMin: 1,
    addMax: 3,
    tables: [],
    colsMax: 0,
  },
  {
    id: "MS",
    label: "Moyenne section",
    countMin: 1,
    countMax: 5,
    addMin: 1,
    addMax: 5,
    tables: [],
    colsMax: 0,
  },
  {
    id: "GS",
    label: "Grande section",
    countMin: 1,
    countMax: 6,
    addMin: 1,
    addMax: 6,
    tables: [],
    colsMax: 0,
  },
  {
    id: "CP",
    label: "CP",
    countMin: 1,
    countMax: 10,
    addMin: 0,
    addMax: 10,
    tables: [],
    colsMax: 0,
  },
  {
    id: "CE1",
    label: "CE1",
    countMin: 2,
    countMax: 12,
    addMin: 0,
    addMax: 12,
    tables: [2, 3, 4, 5],
    colsMax: 6,
  },
  {
    id: "CE2",
    label: "CE2",
    countMin: 2,
    countMax: 12,
    addMin: 0,
    addMax: 12,
    tables: [2, 3, 4, 5, 6, 7, 8, 9, 10],
    colsMax: 10,
  },
];

// Gommettes et dominos est un atelier de maternelle : seules PS, MS et GS sont proposées
// pour créer une nouvelle fiche. CP, CE1 et CE2 restent connus pour relire et imprimer
// les anciennes créations enregistrées avec ces niveaux.
export const MATERNELLE_MATH_LEVEL_IDS: readonly LevelId[] = ["PS", "MS", "GS"];

export const MATERNELLE_MATH_LEVELS: readonly LevelDefinition[] = MATH_LEVELS.filter((level) =>
  MATERNELLE_MATH_LEVEL_IDS.includes(level.id),
);

export function isMaternelleMathLevel(levelId: LevelId): boolean {
  return MATERNELLE_MATH_LEVEL_IDS.includes(levelId);
}

const BY_ID = new Map(MATH_LEVELS.map((level) => [level.id, level]));

export function getMathLevel(levelId: LevelId): LevelDefinition {
  const level = BY_ID.get(levelId);
  if (!level) {
    throw new FicheError(`Niveau inconnu: ${levelId}`);
  }
  return level;
}
