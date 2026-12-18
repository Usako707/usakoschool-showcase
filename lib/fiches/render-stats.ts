import { prisma } from "@/lib/db";

/**
 * Compteurs des fiches exportées en PDF, pour les statistiques d'administration.
 *
 * Deux garanties tenues ici :
 *  - rien de personnel n'est écrit : ni compte, ni contenu de fiche, seulement
 *    un total par jour, outil, variante et rôle ;
 *  - un échec d'écriture ne fait jamais échouer l'export. Une statistique
 *    perdue ne doit pas coûter son PDF à la visiteuse ;
 *  - une base lente ne retarde pas l'export de plus d'une seconde : au-delà,
 *    le PDF part et l'écriture continue en arrière-plan.
 */

export type FicheRenderRecord = {
  tool: string;
  variant: string;
  role: string;
  now?: Date;
};

export type FicheRenderCounter = {
  day: Date;
  tool: string;
  variant: string;
  role: string;
};

/** Écrit un point de compteur. Séparé pour pouvoir être remplacé en test. */
export type FicheRenderWriter = (counter: FicheRenderCounter) => Promise<unknown>;

/** Minuit UTC du jour donné : la clé du compteur. */
export function renderStatsDay(now: Date) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/** Construit la clé du compteur. Fonction pure, sans accès à la base. */
export function ficheRenderCounter({ tool, variant, role, now }: FicheRenderRecord) {
  return {
    day: renderStatsDay(now ?? new Date()),
    tool,
    variant,
    role,
  };
}

const writeToDatabase: FicheRenderWriter = ({ day, tool, variant, role }) =>
  prisma.ficheRenderDaily.upsert({
    where: { day_tool_variant_role: { day, tool, variant, role } },
    create: { day, tool, variant, role, total: 1 },
    update: { total: { increment: 1 } },
  });

/**
 * Incrémente le compteur du jour. À appeler seulement après un export réussi.
 * Ne rejette jamais : voir l'en-tête du fichier.
 */
export async function recordFicheRender(
  record: FicheRenderRecord,
  write: FicheRenderWriter = writeToDatabase,
) {
  try {
    await write(ficheRenderCounter(record));
  } catch {
    // Volontairement silencieux. La statistique est secondaire, le PDF non.
  }
}

/** Temps maximal accordé au comptage avant de laisser partir le PDF. */
export const FICHE_RENDER_STATS_TIMEOUT_MS = 1000;

/**
 * Comme `recordFicheRender`, mais n'attend pas plus de `timeoutMs`.
 * Ne rejette jamais : `recordFicheRender` attrape déjà ses erreurs, même si
 * elles arrivent après le délai, donc aucun rejet non géré.
 */
export async function recordFicheRenderWithin(
  record: FicheRenderRecord,
  timeoutMs: number = FICHE_RENDER_STATS_TIMEOUT_MS,
  write: FicheRenderWriter = writeToDatabase,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      recordFicheRender(record, write),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } finally {
    // Pas de timer qui traîne quand l'écriture a fini avant le délai.
    clearTimeout(timer);
  }
}
