import type { MysteryDrawing } from "@/lib/coloriages/types";

/**
 * Droits de l'espace coloriages.
 * Sans argument, `premium` reste faux (compte non abonné).
 * Aucun paiement n'est appelé ici.
 */
export type TeacherColoriageEntitlements = {
  premium: boolean;
};

export function teacherColoriageEntitlements(premium = false): TeacherColoriageEntitlements {
  return { premium };
}

export function isDrawingUnlocked(
  drawing: Pick<MysteryDrawing, "access">,
  entitlements: TeacherColoriageEntitlements = teacherColoriageEntitlements(),
): boolean {
  if (drawing.access === "premium") {
    return entitlements.premium;
  }
  return true;
}
