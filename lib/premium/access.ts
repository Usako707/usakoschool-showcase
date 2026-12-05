// Accès Premium effectif, indépendamment du statut Stripe payé.
// Un compte admin a déjà tous les accès ; un autre compte a besoin
// d'un abonnement payé, d'un siège École, ou d'un Premium offert.

export function isEffectivelyPremium(input: {
  role?: string | null;
  stripePremium?: boolean;
  schoolPremium?: boolean;
  grantPremium?: boolean;
}): boolean {
  return (
    input.role === "admin" ||
    Boolean(input.stripePremium) ||
    Boolean(input.schoolPremium) ||
    Boolean(input.grantPremium)
  );
}
