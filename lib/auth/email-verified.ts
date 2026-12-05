// Adresse de connexion confirmée ? Pur, sans base, pour être testé seul.
// Confirmée par le code « Confirme ton adresse », ou déjà prouvée par la
// vérification académique quand l'adresse académique est la même.

export type EmailVerificationFields = {
  email: string;
  emailVerifiedAt: Date | null;
  verifiedAt?: Date | null;
  verificationMethod?: string | null;
  verificationEmail?: string | null;
};

function same(left: string | null | undefined, right: string | null | undefined): boolean {
  if (!left || !right) return false;
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

export function accountEmailIsVerified(user: EmailVerificationFields): boolean {
  if (user.emailVerifiedAt) return true;
  return (
    user.verificationMethod === "academic_email" &&
    user.verifiedAt != null &&
    same(user.verificationEmail, user.email)
  );
}

// E-mail utilisable pour retrouver les achats faits sans compte : seulement si
// c'est bien l'adresse du compte et qu'elle est confirmée.
export function claimableEmail(
  user: EmailVerificationFields | null,
  sessionEmail: string | null | undefined,
): string | null {
  if (!user || !sessionEmail) return null;
  if (!same(user.email, sessionEmail)) return null;
  return accountEmailIsVerified(user) ? user.email.trim().toLowerCase() : null;
}

// Lien de retour après connexion ou inscription : un chemin du site, jamais une autre adresse.
export function safeReturnPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim();
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  if (value.length > 300) return null;
  return value;
}
