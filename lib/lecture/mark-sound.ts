export type MarkedChunk = {
  text: string;
  hit: boolean;
};

type GraphemeRule = {
  /**
   * Graphies du son, déjà normalisées (minuscules, sans accent). Le son « on »
   * s'écrit aussi « om » devant p ou b (« pompe »).
   */
  graphemes: readonly string[];
  /**
   * Graphies plus longues qui commencent par ce son mais ne se lisent pas comme
   * lui. Exemple : « ch » se lit [ch], pas [k], donc le son « c » ne le souligne pas.
   */
  exclude?: readonly string[];
  /** Lettres qui, juste avant, changent le son : « eau » n'est pas « au », « ain » n'est pas « in ». */
  notAfter?: readonly string[];
  /**
   * Son nasal (on, an, en, in) : le n ne compte que s'il n'est pas suivi d'une
   * voyelle ni d'un autre n (« bonbon » oui, « bonne » et « une » non). Le m ne
   * compte que devant p ou b (« lampe » oui, « Tom » non).
   */
  nasal?: boolean;
  /**
   * Son oral (ai, ei, oi) : on ne le souligne pas quand il est suivi d'un n ou
   * d'un m nasal, car le son change (« pain », « plein », « loin » ne sont pas « ai », « ei », « oi »).
   */
  notBeforeNasal?: boolean;
};

const CLUSTERS = [
  "bl",
  "cl",
  "fl",
  "gl",
  "pl",
  "br",
  "cr",
  "dr",
  "fr",
  "gr",
  "pr",
  "tr",
  "vr",
] as const;

const VOWELS = "aeiouy";

/**
 * Règles de soulignement par son. Un son de plusieurs lettres (groupe de
 * consonnes, ou, on, an, oi...) est souligné en entier, où qu'il soit dans le
 * mot : « bl » dans « table », « ou » dans « loup ». Un son sans règle propre
 * est simplement cherché tel quel. Pour ajouter un son de 2 ou 3 lettres, il
 * suffit d'ajouter sa règle ici si elle a des cas particuliers.
 */
const GRAPHEME_RULES: Readonly<Record<string, GraphemeRule>> = {
  c: { graphemes: ["c"], exclude: ["ch"] },
  ch: { graphemes: ["ch"] },
  ...Object.fromEntries(CLUSTERS.map((cluster) => [cluster, { graphemes: [cluster] }])),
  // Sons nasals : « on » dans « pont » et « pompe », pas dans « bonne » ni « Tom ».
  on: { graphemes: ["on", "om"], nasal: true },
  an: { graphemes: ["an", "am"], nasal: true },
  // « ien » (chien, bien) se lit [in], pas [an] : le son « en » ne le souligne pas.
  en: { graphemes: ["en", "em"], nasal: true, notAfter: ["i"] },
  // « ain », « ein » et « oin » ont leur propre son.
  in: { graphemes: ["in", "im"], nasal: true, notAfter: ["a", "e", "o"] },
  // « eau » se lit comme « au » mais s'écrit autrement : on le souligne avec le son « eau ».
  au: { graphemes: ["au"], notAfter: ["e"] },
  ai: { graphemes: ["ai"], notBeforeNasal: true },
  ei: { graphemes: ["ei"], notBeforeNasal: true },
  oi: { graphemes: ["oi"], notBeforeNasal: true },
};

function normalizeChar(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr-FR");
}

function ruleFor(soundId: string): GraphemeRule {
  const key = soundId.trim().toLocaleLowerCase("fr-FR");
  return GRAPHEME_RULES[key] ?? { graphemes: [key] };
}

function isVowel(char: string | undefined): boolean {
  return char !== undefined && char.length === 1 && VOWELS.includes(char);
}

/** Découpe la phrase pour souligner le son travaillé, sans casser les mots. */
export function markSound(sentence: string, soundId: string): MarkedChunk[] {
  const chunks: MarkedChunk[] = [];
  const rule = ruleFor(soundId);
  const chars = Array.from(sentence);
  const plain = chars.map((char) => normalizeChar(char));
  let index = 0;

  const push = (text: string, hit: boolean) => {
    if (!text) return;
    const last = chunks[chunks.length - 1];
    if (last && last.hit === hit) {
      last.text += text;
      return;
    }
    chunks.push({ text, hit });
  };

  const matchesAt = (pattern: string, at: number) =>
    plain.slice(at, at + pattern.length).join("") === pattern;

  const excludedAt = (at: number) =>
    (rule.exclude ?? []).filter((pattern) => matchesAt(pattern, at));

  /** Vrai si le n ou le m qui suit la position est une nasale (pas suivi d'une voyelle). */
  const nasalAfter = (at: number) => {
    const letter = plain[at];
    if (letter !== "n" && letter !== "m") return false;
    const next = plain[at + 1];
    return !isVowel(next) && next !== letter;
  };

  /** Longueur de la graphie qui compte en `at`, ou 0 si rien ne correspond. */
  const hitLengthAt = (at: number): number => {
    if (rule.notAfter && rule.notAfter.includes(plain[at - 1] ?? "")) return 0;
    for (const grapheme of rule.graphemes) {
      if (!matchesAt(grapheme, at)) continue;
      const end = at + grapheme.length;
      if (rule.nasal) {
        const last = grapheme[grapheme.length - 1];
        const next = plain[end];
        if (last === "n" && (isVowel(next) || next === "n")) continue;
        if (last === "m" && next !== "p" && next !== "b") continue;
      }
      if (rule.notBeforeNasal && nasalAfter(end)) continue;
      return grapheme.length;
    }
    return 0;
  };

  while (index < chars.length) {
    const excluded = excludedAt(index);
    if (excluded.length > 0) {
      const length = Math.max(...excluded.map((pattern) => pattern.length));
      push(chars.slice(index, index + length).join(""), false);
      index += length;
      continue;
    }
    const length = hitLengthAt(index);
    if (length > 0) {
      push(chars.slice(index, index + length).join(""), true);
      index += length;
      continue;
    }
    push(chars[index] ?? "", false);
    index += 1;
  }

  return chunks;
}

export function wordCount(sentence: string): number {
  return sentence
    .trim()
    .split(/\s+/)
    .filter((word) => word.replace(/[^0-9A-Za-zÀ-ÿŒœÆæ']/g, "").length > 0).length;
}
