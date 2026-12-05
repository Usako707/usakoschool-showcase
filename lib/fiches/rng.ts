export type Rng = () => number;

/** Même générateur que les coloriages, pour des fiches reproductibles. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  if (state === 0) {
    state = 1;
  }

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const copy = items.slice();
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(rng() * (index + 1));
    const current = copy[index];
    copy[index] = copy[swapIndex];
    copy[swapIndex] = current;
  }
  return copy;
}

export function derange<T>(items: readonly T[], rng: Rng): T[] {
  if (items.length < 2) {
    return items.slice();
  }
  let next = shuffle(items, rng);
  for (let guard = 0; guard < 8; guard += 1) {
    if (next.some((item, index) => item !== items[index])) {
      return next;
    }
    next = shuffle(items, rng);
  }
  return [...items.slice(1), items[0]];
}
