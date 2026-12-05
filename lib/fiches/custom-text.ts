import { FicheError } from "@/lib/fiches/access";

export const MAX_CUSTOM_INSTRUCTION = 140;

// Caractères que l'impression (police Helvetica du PDF) sait écrire.
const PRINTABLE = /^[\u0020-\u007E\u00A0-\u00FF\u0152\u0153\u20AC]*$/;

function straighten(value: string): string {
  return value
    .replace(/[\u2018\u2019\u201A\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u2033]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00A0|\u202F/g, " ");
}

/**
 * Nettoie un texte libre saisi par la personne (espaces, guillemets et tirets
 * "typographiques" des téléphones) et refuse ce que le PDF ne saurait pas écrire.
 * Renvoie une chaîne vide si rien n'est écrit.
 */
export function cleanCustomText(value: unknown, maxLength: number, tooLong: string): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") {
    throw new FicheError("Ce texte n'est pas valide.");
  }
  const text = straighten(value.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, " "))
    .replace(/\s+/g, " ")
    .trim();
  if (text.length > maxLength) {
    throw new FicheError(tooLong);
  }
  if (!PRINTABLE.test(text)) {
    throw new FicheError("Un caractère de ce texte ne peut pas être imprimé. Utilise des lettres.");
  }
  return text;
}

/** Consigne personnalisée facultative. Vide : on garde la consigne du modèle. */
export function cleanCustomInstruction(value: unknown): string {
  return cleanCustomText(
    value,
    MAX_CUSTOM_INSTRUCTION,
    `La consigne est trop longue (${MAX_CUSTOM_INSTRUCTION} caractères au maximum).`,
  );
}
