import type { SymbolId } from "@/lib/coloriages/types";

export type ColoriageSymbol = {
  id: SymbolId;
  label: string;
};

export const COLORIAGE_SYMBOLS: readonly ColoriageSymbol[] = [
  { id: "circle", label: "rond" },
  { id: "square", label: "carré" },
  { id: "triangle", label: "triangle" },
  { id: "diamond", label: "losange" },
  { id: "star", label: "étoile" },
  { id: "heart", label: "cœur" },
  { id: "plus", label: "croix" },
  { id: "drop", label: "goutte" },
];

const SYMBOL_BY_ID = new Map(COLORIAGE_SYMBOLS.map((symbol) => [symbol.id, symbol]));

export function symbolLabel(id: SymbolId): string {
  return SYMBOL_BY_ID.get(id)?.label ?? id;
}
