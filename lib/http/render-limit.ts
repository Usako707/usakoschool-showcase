// Plafond simple du nombre de PDF construits par le serveur, par personne.
// Mémoire du processus : sur un hébergement à plusieurs processus, chacun compte
// pour lui-même (le plafond réel est donc un peu plus large). Il sert à éviter
// qu'un compte monopolise le processeur, pas à facturer.

const WINDOW_MS = 60_000;
export const FICHE_RENDER_PER_MINUTE = 30;

const hits = new Map<string, number[]>();

export function takeFicheRenderSlot(key: string, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= FICHE_RENDER_PER_MINUTE) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) {
    for (const [other, times] of hits) {
      if (times.every((time) => now - time >= WINDOW_MS)) hits.delete(other);
    }
  }
  return true;
}

export function resetFicheRenderLimit() {
  hits.clear();
}
