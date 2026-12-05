// Liens vers le tableau de bord Stripe, pour vérifier un paiement ou un
// abonnement en cas de litige. Aucun secret ici : seulement des identifiants.

export type StripeLinkMode = "test" | "live";

const ID = /^[a-z]+_[A-Za-z0-9_]+$/;

// Le mode se lit dans l'identifiant quand il le porte (cs_test_, cs_live_),
// sinon il suit le mode de la clé du serveur.
export function stripeIdMode(id: string, fallback: StripeLinkMode): StripeLinkMode {
  if (/^[a-z]+_test_/.test(id)) return "test";
  if (/^[a-z]+_live_/.test(id)) return "live";
  return fallback;
}

export function stripeDashboardUrl(
  id: string | null | undefined,
  fallback: StripeLinkMode,
): string | null {
  if (!id || !ID.test(id) || id.length > 255) return null;
  const mode = stripeIdMode(id, fallback);
  const base =
    mode === "test" ? "https://dashboard.stripe.com/test" : "https://dashboard.stripe.com";
  const safe = encodeURIComponent(id);
  if (id.startsWith("cus_")) return `${base}/customers/${safe}`;
  if (id.startsWith("sub_")) return `${base}/subscriptions/${safe}`;
  if (id.startsWith("pi_")) return `${base}/payments/${safe}`;
  if (id.startsWith("in_")) return `${base}/invoices/${safe}`;
  // Session Checkout : pas de page dédiée stable, la recherche la retrouve.
  return `${base}/search?query=${safe}`;
}

export function stripeIdKind(id: string): string {
  if (id.startsWith("cs_")) return "Session Checkout";
  if (id.startsWith("pi_")) return "Paiement (PaymentIntent)";
  if (id.startsWith("cus_")) return "Client";
  if (id.startsWith("sub_")) return "Abonnement";
  if (id.startsWith("in_")) return "Facture";
  return "Identifiant";
}

const STATUS_LABELS: Record<string, string> = {
  inactive: "Non abonné",
  active: "Actif",
  trialing: "Essai",
  past_due: "Paiement en retard",
  canceled: "Annulé",
  unpaid: "Impayé",
  incomplete: "Incomplet",
  incomplete_expired: "Incomplet expiré",
  paused: "En pause",
  paid: "Payée",
  open: "À payer",
  draft: "Brouillon",
  void: "Annulée",
  uncollectible: "Irrécouvrable",
  succeeded: "Réussi",
  complete: "Terminée",
  expired: "Expirée",
  requires_payment_method: "Moyen de paiement requis",
  processing: "En cours",
};

export function stripeStatusLabel(status: string | null | undefined): string {
  if (!status) return "Inconnu";
  return STATUS_LABELS[status] ?? status;
}
