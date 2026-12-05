export type AccountRole = "teacher" | "parent" | "admin";

export const EXPOSURE_MESSAGE =
  "Ton compte n'est pas encore vérifié. Vérifie-le pour partager, publier pour tout le monde, ou écrire sur le forum.";

export const PARENT_EXPOSURE_MESSAGE =
  "Le partage et le forum sont réservés aux enseignants vérifiés.";

export const PUBLISH_MESSAGE =
  "La bibliothèque Tout le monde est réservée aux enseignants vérifiés.";

export type ExposureUser = {
  role: AccountRole;
  verifiedAt: Date | null;
};

// Outils personnels de l'atelier : packs, trombinoscope, coloriages, coffre privé, etc.
export function canAccessTeacherArea(role: AccountRole) {
  return role === "teacher" || role === "parent" || role === "admin";
}

// Échanges entre enseignants : partage, annuaire, groupes, vérification, notifications.
export function canUseTeacherNetwork(role: AccountRole) {
  return role === "teacher" || role === "admin";
}

export function canManageOwnedResource(role: AccountRole, ownerId: bigint, currentUserId: bigint) {
  return role === "admin" || ownerId === currentUserId;
}

export function canCreateForumTopic(role: AccountRole) {
  return role === "teacher" || role === "admin";
}

export function canPostForumInteraction(role: AccountRole) {
  return role === "teacher" || role === "admin";
}

export function canDownloadForumAttachment(role: AccountRole) {
  return role === "teacher" || role === "parent" || role === "admin";
}

export function accountIsVerified(user: ExposureUser) {
  return user.role === "admin" || (user.role === "teacher" && user.verifiedAt != null);
}

// Message d'interdiction pour un échange enseignant, ou null si c'est autorisé.
export function teacherExposureError(role: AccountRole, verifiedAt: Date | null): string | null {
  if (role === "admin") return null;
  if (role !== "teacher") return PARENT_EXPOSURE_MESSAGE;
  if (verifiedAt == null) return EXPOSURE_MESSAGE;
  return null;
}
