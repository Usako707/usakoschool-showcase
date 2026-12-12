/**
 * Verifie qu'un texte de fiche de lecture se lit avec les sons simples deja vus
 * (voyelles a, e, i, o, u, y, e accent ; consonnes simples, ch et groupes de consonnes).
 * Il sert aux tests des groupes de consonnes : pas de son complexe (ou, eu, oi, nasales...).
 */

/** Graphies complexes refusees, ou qu'elles soient dans le mot. */
export const FORBIDDEN_GRAPHEMES: readonly string[] = [
  "ou",
  "eu",
  "oi",
  "ui",
  "au",
  "eau",
  "ai",
  "ei",
  "ez",
  "gn",
  "ill",
  "oin",
  "ph",
  "qu",
  "x",
  "z",
  "k",
  "œ",
  "æ",
  "w",
];

/**
 * Exceptions documentees. « une » contient « un », mais c'est un mot-outil tres
 * courant et court, accepte par la consigne.
 */
export const DECODABLE_WORD_EXCEPTIONS: readonly string[] = ["une"];

const VOWELS = "aeiouyàâäéèêëîïôöùûü";

export type DecodableProblem = { word: string; reasons: string[] };

/** Decoupe un texte en mots (apostrophes comprises, ponctuation retiree). */
export function splitWords(text: string): string[] {
  return text
    .replace(/’/g, "'")
    .split(/[^A-Za-zÀ-ÿŒœÆæ']+/)
    .map((word) => word.replace(/^'+|'+$/g, ""))
    .filter((word) => word.length > 0);
}

/**
 * Une nasale est une voyelle (a, e, i, o, u, y, sans accent) suivie de n ou m,
 * quand ce n ou m n'est pas suivi d'une voyelle ni double (plume, une, pomme).
 * Les lettres accentuees (creme avec accent, probleme) ne comptent pas.
 */
function nasalHits(word: string): string[] {
  const hits: string[] = [];
  for (let i = 0; i < word.length - 1; i += 1) {
    const vowel = word[i] ?? "";
    const nasal = word[i + 1] ?? "";
    if (!"aeiouy".includes(vowel) || (nasal !== "n" && nasal !== "m")) continue;
    const next = word[i + 2] ?? "";
    if (next && (VOWELS.includes(next) || next === nasal)) continue;
    hits.push(vowel + nasal);
  }
  return hits;
}

export function findDecodableProblems(text: string): DecodableProblem[] {
  const problems: DecodableProblem[] = [];
  for (const raw of splitWords(text)) {
    const word = raw.toLocaleLowerCase("fr-FR");
    if (DECODABLE_WORD_EXCEPTIONS.includes(word)) continue;
    const reasons = FORBIDDEN_GRAPHEMES.filter((grapheme) => word.includes(grapheme));
    reasons.push(...nasalHits(word));
    if (/ers?$/.test(word)) reasons.push("er en fin de mot");
    if (reasons.length > 0) problems.push({ word: raw, reasons });
  }
  return problems;
}
