import type { CellRole } from "@/lib/coloriages/types";

export type GridNeighbor = {
  role: CellRole;
  zoneId: number;
};

/**
 * La grille fine n'est tracée que sur les cases à colorier,
 * pas sur le fond ni sur les contours déjà noirs.
 * Si enabled est faux, on ne la trace pas du tout.
 */
export function shouldDrawLightGrid(role: CellRole, enabled = true): boolean {
  return enabled && role === "paint";
}

/**
 * Trait de séparation d'une case à colorier : bord de la zone,
 * ou bord avec une case qui n'est pas à colorier.
 * Les pavés noirs pré-coloriés n'ont pas de bordure propre.
 */
export function shouldDrawZoneEdge(
  current: GridNeighbor | undefined,
  neighbor: GridNeighbor | undefined,
): boolean {
  if (!current || current.role !== "paint") return false;
  if (!neighbor || neighbor.role !== "paint") return true;
  return current.zoneId !== neighbor.zoneId;
}
