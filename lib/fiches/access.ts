export type SheetAccess = "free" | "premium";

export type TeacherFicheEntitlements = {
  premium: boolean;
};

/**
 * Droits de l'espace fiches.
 * Sans argument, `premium` reste faux (compte non abonné).
 * Aucun paiement n'est appelé ici.
 */
export function teacherFicheEntitlements(premium = false): TeacherFicheEntitlements {
  return { premium };
}

/**
 * Droits utilisés par l'atelier, les packs générés par l'admin et les tests.
 * Le paramètre `premium` est obligatoire : aucun appel ne peut ouvrir Premium par oubli.
 * Les pages de l'atelier passent le vrai statut Premium de la personne connectée.
 *
 * ATTENTION : dans une route ou un service qui répond à une requête, passer le Premium
 * réel (`userHasEffectivePremium`). Sans droits, les générateurs retombent sur le gratuit
 * (tests/fiches/render.test.ts).
 */
export function atelierFicheEntitlements(premium: boolean): TeacherFicheEntitlements {
  return { premium };
}

export function isTemplateUnlocked(
  template: { access: SheetAccess },
  entitlements: TeacherFicheEntitlements = teacherFicheEntitlements(),
): boolean {
  if (template.access === "premium") {
    return entitlements.premium;
  }
  return true;
}

export class FicheError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FicheError";
  }
}

export function assertSingleFreeTemplate(
  templates: readonly { id: string; access: SheetAccess }[],
  label: string,
): void {
  const ids = new Set<string>();
  let free = 0;
  for (const template of templates) {
    if (ids.has(template.id)) {
      throw new FicheError(`${label}: modèle en double (${template.id}).`);
    }
    ids.add(template.id);
    if (template.access !== "free" && template.access !== "premium") {
      throw new FicheError(`${label}: accès invalide pour ${template.id}.`);
    }
    if (template.access === "free") {
      free += 1;
    }
  }
  if (templates.length === 0) {
    throw new FicheError(`${label}: aucun modèle.`);
  }
  if (free !== 1) {
    throw new FicheError(`${label}: il faut exactement un modèle gratuit.`);
  }
}
