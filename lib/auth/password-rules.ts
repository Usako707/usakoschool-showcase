import { z } from "zod";

// Regles du mot de passe : les memes a l'inscription, a la reinitialisation
// et dans « Changer mon mot de passe ».
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export const passwordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);

export const PASSWORD_RULES_MESSAGE = `Ton mot de passe doit contenir entre ${PASSWORD_MIN_LENGTH} et ${PASSWORD_MAX_LENGTH} caractères.`;
