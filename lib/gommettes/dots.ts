export const GOMMETTE_COLORS = [
  "#e23d3d",
  "#3b82f6",
  "#3cb371",
  "#e6b830",
  "#f28b82",
  "#8662af",
] as const;

const DICE: Record<number, Array<[number, number]>> = {
  1: [[0.5, 0.5]],
  2: [
    [0.28, 0.28],
    [0.72, 0.72],
  ],
  3: [
    [0.28, 0.28],
    [0.5, 0.5],
    [0.72, 0.72],
  ],
  4: [
    [0.28, 0.28],
    [0.72, 0.28],
    [0.28, 0.72],
    [0.72, 0.72],
  ],
  5: [
    [0.28, 0.28],
    [0.72, 0.28],
    [0.5, 0.5],
    [0.28, 0.72],
    [0.72, 0.72],
  ],
  6: [
    [0.28, 0.24],
    [0.72, 0.24],
    [0.28, 0.5],
    [0.72, 0.5],
    [0.28, 0.76],
    [0.72, 0.76],
  ],
};

export function gommetteColor(index: number): string {
  return GOMMETTE_COLORS[index % GOMMETTE_COLORS.length];
}

/** Positions de 0 à 1 dans la case. Le nombre 0 ne dessine aucun point. */
export function dotPositions(count: number): Array<{ x: number; y: number }> {
  if (count <= 0) {
    return [];
  }
  if (count <= 6) {
    return DICE[count].map(([x, y]) => ({ x, y }));
  }
  const cols = count === 10 ? 5 : 4;
  const rows = Math.ceil(count / cols);
  const points: Array<{ x: number; y: number }> = [];
  let remaining = count;
  for (let row = 0; row < rows; row += 1) {
    const inRow = Math.min(cols, remaining);
    remaining -= inRow;
    for (let col = 0; col < inRow; col += 1) {
      points.push({
        x: (col + 1) / (inRow + 1),
        y: (row + 1) / (rows + 1),
      });
    }
  }
  return points;
}
