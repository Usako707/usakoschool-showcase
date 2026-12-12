import { FicheError } from "@/lib/fiches/access";
import { createRng, shuffle, type Rng } from "@/lib/fiches/rng";

import type {
  LectureLetter,
  LectureLetterGroup,
  LetterCell,
  LetterRecognition,
  LetterScript,
} from "@/lib/lecture/types";

function letter(
  id: string,
  group: LectureLetterGroup,
  confusables: string,
  slug = id,
): LectureLetter {
  return {
    id,
    upper: id.toUpperCase(),
    group,
    slug,
    confusables: [...confusables],
  };
}

/**
 * Les lettres de « Reconnaître la lettre ». Pour chacune, les lettres qu'on
 * prend facilement pour elle (b, d, p, q ; m, n, u ; a, o, e, c ; e, é, è...).
 */
export const LECTURE_LETTERS: readonly LectureLetter[] = [
  letter("a", "voyelles", "oecudq"),
  letter("e", "voyelles", "aocéè"),
  letter("i", "voyelles", "ltjur"),
  letter("o", "voyelles", "aecud"),
  letter("u", "voyelles", "nmvio"),
  letter("é", "voyelles", "eèaoc", "e-aigu"),
  letter("è", "voyelles", "eéaoc", "e-grave"),
  letter("l", "consonnes", "itbhf"),
  letter("m", "consonnes", "nurw"),
  letter("r", "consonnes", "nvtif"),
  letter("s", "consonnes", "czaog"),
  letter("t", "consonnes", "lifj"),
  letter("p", "consonnes", "qbdg"),
  letter("d", "consonnes", "bpqa"),
  letter("n", "consonnes", "murh"),
  letter("f", "consonnes", "tljp"),
  letter("v", "consonnes", "uwyr"),
  letter("b", "consonnes", "dpqh"),
  letter("c", "consonnes", "eoas"),
  letter("g", "consonnes", "qpyj"),
  letter("j", "consonnes", "igyl"),
];

export const LECTURE_LETTER_GROUPS: readonly { id: LectureLetterGroup; label: string }[] = [
  { id: "voyelles", label: "Voyelles" },
  { id: "consonnes", label: "Consonnes" },
];

export const LETTER_SCRIPTS: readonly LetterScript[] = [
  "minuscule",
  "majuscule",
  "cursive-minuscule",
  "cursive-majuscule",
];

export const LETTER_SCRIPT_LABELS: Readonly<Record<LetterScript, string>> = {
  minuscule: "minuscule",
  majuscule: "majuscule",
  "cursive-minuscule": "minuscule cursive",
  "cursive-majuscule": "majuscule cursive",
};

export const LETTER_GRID_COLUMNS = 8;
export const LETTER_GRID_ROWS = 6;
/** Chaque écriture apporte autant de lettres cherchées : 4 x 3 = 12 sur la fiche. */
export const LETTER_TARGETS_PER_SCRIPT = 3;

const BY_ID = new Map(LECTURE_LETTERS.map((item) => [item.id, item]));

export function isLectureLetter(id: string): boolean {
  return BY_ID.has(id);
}

export function getLectureLetter(id: string): LectureLetter {
  const found = BY_ID.get(id);
  if (!found) {
    throw new FicheError("Cette lettre n'est pas encore dans « Reconnaître la lettre ».");
  }
  return found;
}

export function isCursiveScript(script: LetterScript): boolean {
  return script === "cursive-minuscule" || script === "cursive-majuscule";
}

export function isUpperScript(script: LetterScript): boolean {
  return script === "majuscule" || script === "cursive-majuscule";
}

/** Vrai pour une MAJUSCULE (A, É), faux pour une minuscule (a, é). */
export function isUpperText(value: string): boolean {
  return value !== value.toLowerCase();
}

export function letterText(character: string, script: LetterScript): string {
  return isUpperScript(script) ? character.toUpperCase() : character;
}

export function letterCell(character: string, script: LetterScript, target: boolean): LetterCell {
  return { text: letterText(character, script), script, target };
}

/**
 * Le « l » minuscule et le « I » majuscule s'écrivent presque pareil en script.
 * On ne les met jamais face à face, sinon la fiche aurait deux bonnes réponses.
 */
function lookalike(target: string, character: string, script: LetterScript): boolean {
  if (script === "minuscule" && character === "l" && target === "i") return true;
  if (script === "majuscule" && character === "i" && target === "l") return true;
  return false;
}

function pickDistractor(
  item: LectureLetter,
  script: LetterScript,
  rng: Rng,
  avoid: ReadonlySet<string>,
): string {
  const pool = item.confusables.filter((character) => !lookalike(item.id, character, script));
  const fresh = pool.filter((character) => !avoid.has(letterText(character, script)));
  const source = fresh.length > 0 ? fresh : pool;
  return source[Math.floor(rng() * source.length)] ?? pool[0] ?? item.confusables[0];
}

/** Vrai si la case est voisine (à droite, à gauche, au-dessus, en dessous) d'une case choisie. */
function nextToChosen(index: number, chosen: ReadonlySet<number>, columns: number): boolean {
  const column = index % columns;
  return (
    (column > 0 && chosen.has(index - 1)) ||
    (column < columns - 1 && chosen.has(index + 1)) ||
    chosen.has(index - columns) ||
    chosen.has(index + columns)
  );
}

/**
 * Choisit les places des lettres cherchées : jamais deux côte à côte ni l'une sous l'autre,
 * pour que l'élève ne les repère pas en bloc. Même graine, mêmes places.
 */
function placeTargets(total: number, columns: number, rng: Rng): boolean[] {
  const wanted = LETTER_TARGETS_PER_SCRIPT * LETTER_SCRIPTS.length;
  const indexes = Array.from({ length: total }, (_, index) => index);
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const chosen = new Set<number>();
    for (const index of shuffle(indexes, rng)) {
      if (chosen.size < wanted && !nextToChosen(index, chosen, columns)) chosen.add(index);
    }
    if (chosen.size === wanted) return indexes.map((index) => chosen.has(index));
  }
  // Repli sûr : un damier n'a aucune case voisine d'une autre.
  const checker = shuffle(
    indexes.filter((index) => (Math.floor(index / columns) + (index % columns)) % 2 === 0),
    rng,
  ).slice(0, wanted);
  return indexes.map((index) => checker.includes(index));
}

/**
 * Grille de reconnaissance : 8 colonnes sur 6 lignes. Chaque écriture a
 * 3 lettres cherchées et 9 lettres qui lui ressemblent. Même graine, même grille.
 */
export function generateLetterRecognition(letterId: string, seed: number): LetterRecognition {
  const item = getLectureLetter(letterId);
  const rng = createRng(seed);
  const columns = LETTER_GRID_COLUMNS;
  const total = columns * LETTER_GRID_ROWS;
  const perScript = total / LETTER_SCRIPTS.length;

  const targetFlags = placeTargets(total, columns, rng);
  // Une écriture est tirée pour chaque place, avec autant de cases cherchées par écriture.
  const targetScripts = shuffle(
    LETTER_SCRIPTS.flatMap((script) =>
      Array.from({ length: LETTER_TARGETS_PER_SCRIPT }, () => script),
    ),
    rng,
  );
  const distractorScripts = shuffle(
    LETTER_SCRIPTS.flatMap((script) =>
      Array.from({ length: perScript - LETTER_TARGETS_PER_SCRIPT }, () => script),
    ),
    rng,
  );

  const cells: LetterCell[] = [];
  for (let index = 0; index < total; index += 1) {
    if (targetFlags[index]) {
      const script = targetScripts.pop() ?? "minuscule";
      cells.push(letterCell(item.id, script, true));
      continue;
    }
    const script = distractorScripts.pop() ?? "minuscule";
    // Pas deux fois la même case côte à côte, ni juste au-dessus.
    const avoid = new Set<string>();
    const left = index % columns > 0 ? cells[index - 1] : undefined;
    const above = index >= columns ? cells[index - columns] : undefined;
    for (const near of [left, above]) {
      if (near && near.script === script) avoid.add(near.text);
    }
    cells.push(letterCell(pickDistractor(item, script, rng, avoid), script, false));
  }

  return {
    letter: item.id,
    upper: item.upper,
    models: LETTER_SCRIPTS.map((script) => letterCell(item.id, script, true)),
    columns,
    rows: LETTER_GRID_ROWS,
    cells,
    targetCount: cells.filter((cell) => cell.target).length,
  };
}

/** Les caractères à dessiner en cursive : modèles et grille, sans doublon. */
export function cursiveLetterWords(recognition: LetterRecognition): string[] {
  const words = new Set<string>();
  for (const cell of [...recognition.models, ...recognition.cells]) {
    if (isCursiveScript(cell.script)) words.add(cell.text);
  }
  return [...words];
}

export function letterInstruction(letterId: string, variant: "eleve" | "corrige"): string {
  const item = getLectureLetter(letterId);
  return variant === "corrige"
    ? `Les lettres « ${item.id} » sont entourées, dans toutes les écritures.`
    : `Entoure la lettre « ${item.id} » à chaque fois que tu la vois, même si elle est écrite différemment.`;
}
