/**
 * Lettres muettes des fiches de lecture CP.
 *
 * On grise seulement des CONSONNES qu'on n'entend pas (le t de « plat », le s de
 * « gris », le p de « drap », le h de « Théo »). Une voyelle n'est jamais grisée,
 * y compris le e final (« table », « livre »). Les consonnes d'une nasale (le n
 * de « dans ») restent noires.
 *
 * La détection est déterministe : des règles de fin de mot, plus des listes
 * explicites pour les cas où la règle serait fausse (« lac » et « club » se
 * prononcent en entier, « porc » et « blanc » non). Un mot qui n'est dans aucune
 * liste ne reçoit que la règle générale de sa terminaison.
 */
import { LECTURE_SOUNDS } from "@/lib/lecture/sounds";
import { markSound, type MarkedChunk } from "@/lib/lecture/mark-sound";

/** Gris clair lisible à l'écran et qui reste net à l'impression. */
export const SILENT_LETTER_COLOR = "#94a3b8";

/** Style commun à l'aperçu et à l'impression : les navigateurs gardent la couleur du gris. */
export const SILENT_LETTER_STYLE = {
  color: SILENT_LETTER_COLOR,
  WebkitPrintColorAdjust: "exact",
  printColorAdjust: "exact",
} as const;

export type SilentChunk = { text: string; silent: boolean };
export type RichChunk = { text: string; hit: boolean; silent: boolean };

const LETTER = /[A-Za-zÀ-ÖØ-öø-ÿŒœÆæ]+/g;

function stripAccent(char: string): string {
  if (char === "œ" || char === "æ") return char;
  return char.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function set(words: string): ReadonlySet<string> {
  return new Set(words.split(/\s+/).filter((word) => word.length > 0));
}

/** Mots en s final qui se prononce. */
const PRONOUNCED_S = set(
  "ours mars bus lys maïs tennis express virus cactus bonus campus focus minus autobus iris cassis oasis anis jésus atlas hélas fils os as us plus tous sens",
);
/** Mots en « us » où le s ne se prononce pas. */
const SILENT_US = set(
  "jus refus abus dessus confus inclus exclus intrus reclus obtus diffus bleus",
);
/** Mots en t final qui se prononce. */
const PRONOUNCED_T = set("net sept huit but chut kit brut cet set mat fiat internet ouest test");
/** Mots en d final qui se prononce. */
const PRONOUNCED_D = set("sud stand raid lord record fjord bled");
/** Mots en p final qui ne se prononce pas (le reste, comme « stop » ou « clip », se prononce). */
const SILENT_P = set("drap loup trop sirop coup beaucoup champ camp galop sparadrap temp corp");
/** Mots en x final qui se prononce. */
const PRONOUNCED_X = set(
  "index lynx max six dix box fax mix relax flex onyx sphinx silex phénix cortex apex duplex",
);
/** Mots en g final qui ne se prononce pas. */
const SILENT_G = set("long sang rang étang hareng poing coing bourg joug seing");
/** Mots en c final qui ne se prononce pas. */
const SILENT_C = set("blanc banc franc tronc porc flanc estomac croc broc accroc tabac");
/** Mots en l final qui ne se prononce pas. */
const SILENT_L = set("fusil outil persil sourcil gentil nombril baril chenil");
/** Mots en « er » où le r se prononce. */
const PRONOUNCED_ER = set(
  "cher hier amer fier hiver enfer super cancer laser poker joker leader water",
);

/**
 * Cas où une règle générale serait fausse ou absente : la position des lettres
 * muettes (de 0) est donnée mot par mot.
 */
const EXPLICIT: Readonly<Record<string, readonly number[]>> = {
  et: [1],
  es: [1],
  est: [1, 2],
  fils: [2],
  clef: [3],
  plomb: [4],
  aplomb: [5],
  compte: [3],
  comptes: [3, 6],
  compter: [3, 6],
  sept: [2],
  vingt: [3, 4],
  doigt: [3, 4],
  doigts: [3, 4, 5],
  poids: [3, 4],
  corps: [3, 4],
  oeufs: [3, 4],
  œufs: [2, 3],
  bœufs: [3, 4],
  // Verbes à la 3e personne du pluriel : « ent » ne s'entend pas.
  dansent: [5, 6],
  nagent: [4, 5],
  gagnent: [5, 6],
  courent: [5, 6],
};

const PLURAL_DETERMINERS = set("les des ses mes tes ces nos vos leurs");

function plainOf(chars: readonly string[]): string {
  return chars.map(stripAccent).join("");
}

/** Positions (de 0) des consonnes muettes d'un mot, selon les règles et listes ci-dessus. */
export function silentPositions(
  word: string,
  options: { next?: string; hyphenAfter?: boolean } = {},
): number[] {
  const chars = Array.from(word.normalize("NFC")).map((char) => char.toLocaleLowerCase("fr-FR"));
  const plain = plainOf(chars);
  const n = chars.length;
  const found = new Set<number>();

  // h muet : « Théo », « herbe », « hiver ». Jamais dans « ch » (chat), « ph » (photo) ni « sh ».
  for (let i = 0; i < n; i += 1) {
    if (plain[i] === "h" && !(i > 0 && "cps".includes(plain[i - 1] ?? ""))) found.add(i);
  }

  // Devant un trait d'union (« dit-il », « est-ce »), la liaison fait entendre la lettre.
  if (options.hyphenAfter) return [...found].sort((a, b) => a - b);

  const explicit = EXPLICIT[plain] ?? EXPLICIT[chars.join("")];
  if (explicit) {
    for (const index of explicit) found.add(index);
    return [...found].sort((a, b) => a - b);
  }

  let end = n;
  let stem = plain;

  // s final : « les », « gris », « assis », « pas », « dans », « près », « très ».
  const pluralS =
    n >= 3 &&
    plain.endsWith("s") &&
    !plain.endsWith("ss") &&
    !PRONOUNCED_S.has(plain) &&
    !(plain.endsWith("us") && !plain.endsWith("ous") && !SILENT_US.has(plain));
  const tousBeforeDeterminer = plain === "tous" && PLURAL_DETERMINERS.has(options.next ?? "");
  if (pluralS || tousBeforeDeterminer) {
    found.add(n - 1);
    end = n - 1;
    stem = plain.slice(0, end);
  } else if (plain.endsWith("s")) {
    // s prononcé, « ss » final, « us » prononcé ou mot trop court : rien à griser.
    return [...found].sort((a, b) => a - b);
  }

  const last = stem[stem.length - 1] ?? "";
  const before = stem[stem.length - 2] ?? "";
  const mark = () => found.add(end - 1);

  if (stem.length >= 3) {
    switch (last) {
      case "t": {
        const blocked =
          PRONOUNCED_T.has(stem) ||
          before === "t" ||
          (before === "s" && stem !== "est") ||
          before === "c" ||
          before === "p" ||
          before === "f" ||
          before === "l";
        if (!blocked) mark();
        break;
      }
      case "d":
        if (!PRONOUNCED_D.has(stem)) mark();
        break;
      case "p":
        if (SILENT_P.has(stem)) mark();
        break;
      case "x":
        if (!PRONOUNCED_X.has(stem)) mark();
        break;
      case "z":
        if (stem.endsWith("ez") || stem === "riz") mark();
        break;
      case "g":
        if (SILENT_G.has(stem)) mark();
        break;
      case "c":
        if (SILENT_C.has(stem)) mark();
        break;
      case "l":
        if (SILENT_L.has(stem)) mark();
        break;
      case "r":
        if (stem.length >= 4 && stem.endsWith("er") && !PRONOUNCED_ER.has(stem)) mark();
        break;
      default:
        break;
    }
  }

  return [...found].sort((a, b) => a - b);
}

type Token = { text: string; word: boolean };

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let cursor = 0;
  for (const match of text.matchAll(LETTER)) {
    const start = match.index ?? 0;
    if (start > cursor) tokens.push({ text: text.slice(cursor, start), word: false });
    tokens.push({ text: match[0], word: true });
    cursor = start + match[0].length;
  }
  if (cursor < text.length) tokens.push({ text: text.slice(cursor), word: false });
  return tokens;
}

/** Une case par lettre du texte (par caractère, comme markSound) : vrai si la lettre est muette. */
export function silentMask(text: string): boolean[] {
  const mask: boolean[] = [];
  const tokens = tokenize(text);
  for (let t = 0; t < tokens.length; t += 1) {
    const token = tokens[t];
    if (!token) continue;
    const length = Array.from(token.text).length;
    if (!token.word) {
      mask.push(...Array.from({ length }, () => false));
      continue;
    }
    const nextWord = tokens.slice(t + 1).find((item) => item.word);
    const following = tokens[t + 1];
    const silent = new Set(
      silentPositions(token.text, {
        ...(nextWord ? { next: nextWord.text.toLocaleLowerCase("fr-FR") } : {}),
        hyphenAfter: following !== undefined && !following.word && following.text.startsWith("-"),
      }),
    );
    for (let i = 0; i < length; i += 1) mask.push(silent.has(i));
  }
  return mask;
}

function mergeSilent<T extends { text: string }>(
  items: readonly T[],
  flag: (item: T) => boolean,
  mask: readonly boolean[],
): RichChunk[] {
  const out: RichChunk[] = [];
  let position = 0;
  for (const item of items) {
    for (const char of Array.from(item.text)) {
      const hit = flag(item);
      const silent = mask[position] ?? false;
      position += 1;
      const last = out[out.length - 1];
      if (last && last.hit === hit && last.silent === silent) {
        last.text += char;
      } else {
        out.push({ text: char, hit, silent });
      }
    }
  }
  return out;
}

/** Découpe un texte en morceaux (lettres muettes ou non). */
export function markSilentLetters(text: string): SilentChunk[] {
  return mergeSilent([{ text }], () => false, silentMask(text)).map(({ text: part, silent }) => ({
    text: part,
    silent,
  }));
}

/**
 * Mots de la grille qui ont le droit au grisé : les vrais mots de la ligne 4 des
 * groupes de consonnes et des sons complexes (« lou[p] », « pon[t] », « ron[d] »),
 * et des mots usuels.
 */
const COMMON_GRID_WORDS = set(
  "plat chat lit drap gris prêt près écrit éclat petit loup trop pied grand nez deux sans dans tapis souris riz toit mot pot lait fruit nuit tort fort port mort court vert froid nid doigt temps champ blanc porc parc croc Théo thé herbe hibou homme heure hiver",
);

const GRID_WORDS: ReadonlySet<string> = new Set([
  ...LECTURE_SOUNDS.filter((sound) => sound.group !== "consonnes").flatMap((sound) =>
    (sound.complexGrid[3] ?? []).map((word) => word.toLocaleLowerCase("fr-FR")),
  ),
  ...[...COMMON_GRID_WORDS].map((word) => word.toLocaleLowerCase("fr-FR")),
]);

/** Vrai si la case de la grille est un vrai mot (jamais une syllabe d'entrainement comme « vra »). */
export function isGridWord(cell: string): boolean {
  return GRID_WORDS.has(cell.trim().toLocaleLowerCase("fr-FR"));
}

/** Case de la grille : seuls les vrais mots sont grisés, les syllabes restent noires. */
export function markGridCell(cell: string, enabled = true): SilentChunk[] {
  if (!enabled || !isGridWord(cell)) return [{ text: cell, silent: false }];
  return markSilentLetters(cell);
}

/**
 * Phrase de la fiche : son souligné (corrigé) et lettres muettes grisées, en un
 * seul découpage que l'aperçu et le PDF dessinent pareil.
 */
export function markSentence(
  sentence: string,
  soundId: string,
  options: { underline: boolean; silent: boolean },
): RichChunk[] {
  const marked: MarkedChunk[] = options.underline
    ? markSound(sentence, soundId)
    : [{ text: sentence, hit: false }];
  const mask = options.silent ? silentMask(sentence) : [];
  return mergeSilent(marked, (item) => item.hit, mask);
}
