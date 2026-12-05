export type MarkedChunk = {
  text: string;
  hit: boolean;
};

function normalizeChar(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr-FR");
}

/** Découpe la phrase pour souligner le son travaillé, sans casser les mots. */
export function markSound(sentence: string, soundId: string): MarkedChunk[] {
  const chunks: MarkedChunk[] = [];
  const target = normalizeChar(soundId);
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

  while (index < sentence.length) {
    const rest = sentence.slice(index);
    if (target === "ch") {
      const pair = rest.slice(0, 2);
      if (normalizeChar(pair) === "ch") {
        push(pair, true);
        index += 2;
        continue;
      }
      push(rest[0] ?? "", false);
      index += 1;
      continue;
    }

    if (target === "c") {
      const pair = rest.slice(0, 2);
      if (normalizeChar(pair) === "ch") {
        push(pair, false);
        index += 2;
        continue;
      }
    }

    const letter = rest[0] ?? "";
    push(letter, normalizeChar(letter) === target);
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
