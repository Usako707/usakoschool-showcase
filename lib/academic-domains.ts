/**
 * French public-education mail domains.
 * A subdomain of an academy domain is accepted (mail.ac-grenoble.fr).
 * The login email can be different: this list is only for the verification address.
 */

const ACADEMIC_DOMAINS = [
  "education.gouv.fr",
  "ac-aix-marseille.fr",
  "ac-amiens.fr",
  "ac-besancon.fr",
  "ac-bordeaux.fr",
  "ac-caen.fr",
  "ac-clermont.fr",
  "ac-corse.fr",
  "ac-creteil.fr",
  "ac-dijon.fr",
  "ac-grenoble.fr",
  "ac-guadeloupe.fr",
  "ac-guyane.fr",
  "ac-lille.fr",
  "ac-limoges.fr",
  "ac-lyon.fr",
  "ac-martinique.fr",
  "ac-mayotte.fr",
  "ac-montpellier.fr",
  "ac-nancy-metz.fr",
  "ac-nantes.fr",
  "ac-nice.fr",
  "ac-normandie.fr",
  "ac-orleans-tours.fr",
  "ac-paris.fr",
  "ac-poitiers.fr",
  "ac-reims.fr",
  "ac-rennes.fr",
  "ac-reunion.fr",
  "ac-rouen.fr",
  "ac-strasbourg.fr",
  "ac-toulouse.fr",
  "ac-versailles.fr",
] as const;

export function emailDomain(email: string) {
  return email.toLowerCase().trim().split("@")[1] ?? "";
}

export function isAcademicEmail(email: string) {
  const domain = emailDomain(email);

  if (!domain || domain.includes("..") || domain.startsWith(".") || domain.endsWith(".")) {
    return false;
  }

  return ACADEMIC_DOMAINS.some((allowed) => domain === allowed || domain.endsWith(`.${allowed}`));
}

export const ACADEMIC_DOMAIN_HINT = "ac-grenoble.fr, ac-lyon.fr, ac-versailles.fr, education.gouv.fr, ou une autre académie.";
