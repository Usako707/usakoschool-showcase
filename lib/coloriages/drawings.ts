import chatUsako from "@/lib/coloriages/dessins/chat-usako.json";
import cheval from "@/lib/coloriages/dessins/cheval.json";
import cochonUsako from "@/lib/coloriages/dessins/cochon-usako.json";
import poule from "@/lib/coloriages/dessins/poule.json";
import renardUsako from "@/lib/coloriages/dessins/renard-usako.json";
import vacheUsako from "@/lib/coloriages/dessins/vache-usako.json";

import { drawingFromPixelSecret } from "@/lib/coloriages/pixel-secret";
import { ColoriageError, type MysteryDrawing } from "@/lib/coloriages/types";

/**
 * Dessins intégrés, stockés au format JSON du simulateur PixelSecret
 * (`rows`, `cols`, `grid`, `palette`). Pour en ajouter un, dépose un fichier
 * dans `lib/coloriages/dessins` puis importe-le ici.
 * `access` reste "free", ou passe à "premium" le jour où un dessin sera réservé.
 */
const DRAWING_FILES = [cheval, poule, vacheUsako, chatUsako, cochonUsako, renardUsako];

export const DRAWINGS: readonly MysteryDrawing[] = DRAWING_FILES.map((file) =>
  drawingFromPixelSecret(file),
);

const DRAWING_BY_ID = new Map(DRAWINGS.map((item) => [item.id, item]));

export function findDrawing(id: string): MysteryDrawing | undefined {
  return DRAWING_BY_ID.get(id);
}

/** Dessin affiché quand l'identifiant demandé n'est plus au catalogue. */
export function fallbackDrawing(requestedId?: string): MysteryDrawing | undefined {
  if (requestedId) {
    const found = findDrawing(requestedId);
    if (found) return found;
  }
  return findDrawing("vache") ?? DRAWINGS[0];
}

export function getDrawing(id: string): MysteryDrawing {
  const found = findDrawing(id);
  if (!found) {
    throw new ColoriageError("Ce dessin est introuvable.");
  }
  return found;
}

export function drawingEdge(drawing: MysteryDrawing): number {
  return Math.max(drawing.rows.length, drawing.rows[0]?.length ?? 0);
}

export function assertDrawingCatalog(drawings: readonly MysteryDrawing[] = DRAWINGS): void {
  const ids = new Set<string>();
  for (const item of drawings) {
    if (ids.has(item.id)) {
      throw new ColoriageError(`Dessin en double: ${item.id}`);
    }
    ids.add(item.id);

    const edge = drawingEdge(item);
    if (item.rows.length < 8 || item.rows.length > 40 || edge < 8 || edge > 40) {
      throw new ColoriageError(`${item.id}: la grille doit faire entre 8 et 40 cases.`);
    }
    const width = item.rows[0]?.length ?? 0;
    if (width < 8 || width > 40) {
      throw new ColoriageError(`${item.id}: la grille doit faire entre 8 et 40 colonnes.`);
    }
    if (item.palette.length < 2) {
      throw new ColoriageError(`${item.id}: il faut au moins deux couleurs.`);
    }

    const keys = new Set<string>();
    for (const color of item.palette) {
      if (color.key.length !== 1 || keys.has(color.key)) {
        throw new ColoriageError(`${item.id}: clé de couleur invalide (${color.key}).`);
      }
      if (!color.name.trim() || !/^#[0-9A-Fa-f]{6}$/.test(color.hex)) {
        throw new ColoriageError(`${item.id}: couleur incomplète (${color.name}).`);
      }
      keys.add(color.key);
    }

    const used = new Set<string>();
    for (const row of item.rows) {
      if (row.length !== width) {
        throw new ColoriageError(`${item.id}: les lignes n'ont pas la même longueur.`);
      }
      for (const key of row) {
        if (!keys.has(key)) {
          throw new ColoriageError(`${item.id}: la lettre ${key} n'est pas dans la palette.`);
        }
        used.add(key);
      }
    }

    for (const key of keys) {
      if (!used.has(key)) {
        throw new ColoriageError(`${item.id}: la couleur ${key} n'est pas utilisée.`);
      }
    }
  }
}

assertDrawingCatalog();
