export type AppleSlot = {
  x: number;
  y: number;
  size: number;
};

/** Place jusqu'à 10 pommes dans une case, 5 par ligne, centrées. */
export function appleSlots(count: number, boxW: number, boxH: number, padding = 4): AppleSlot[] {
  const safe = Math.max(0, Math.min(10, Math.floor(count)));
  if (safe === 0) return [];
  const perRow = 5;
  const rows = Math.ceil(safe / perRow);
  const innerW = Math.max(8, boxW - padding * 2);
  const innerH = Math.max(8, boxH - padding * 2);
  const size = Math.min(innerW / Math.min(perRow, safe), innerH / rows) * 0.82;
  const gap = size * 0.12;
  const usedH = size * rows + gap * (rows - 1);
  const startY = padding + Math.max(0, (innerH - usedH) / 2);
  const slots: AppleSlot[] = [];
  for (let index = 0; index < safe; index += 1) {
    const row = Math.floor(index / perRow);
    const col = index % perRow;
    const inRow = row === rows - 1 && safe % perRow !== 0 ? safe % perRow : Math.min(perRow, safe);
    const usedW = size * inRow + gap * (inRow - 1);
    const startX = padding + Math.max(0, (innerW - usedW) / 2);
    slots.push({
      x: startX + col * (size + gap),
      y: startY + row * (size + gap),
      size,
    });
  }
  return slots;
}
