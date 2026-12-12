// « Changer mon mot de passe » : exige le mot de passe actuel.
// Sans base ni reseau ici (tout passe par `store`) pour pouvoir le tester.

export const CURRENT_PASSWORD_WRONG_MESSAGE = "Ton mot de passe actuel n'est pas le bon.";
export const SAME_PASSWORD_MESSAGE = "Choisis un mot de passe différent de l'actuel.";

export interface ChangePasswordStore {
  getPasswordHash(userId: bigint): Promise<string | null>;
  /** Enregistre le nouveau hash, incremente session_version et renvoie la nouvelle valeur. */
  setPassword(userId: bigint, passwordHash: string): Promise<number>;
}

export type ChangePasswordResult =
  | { ok: true; sessionVersion: number }
  | { ok: false; reason: "no_account" | "wrong_current" | "same_password" };

export async function changePassword(
  deps: {
    store: ChangePasswordStore;
    compare: (password: string, hash: string) => Promise<boolean>;
    hashPassword: (password: string) => Promise<string>;
  },
  userId: bigint,
  currentPassword: string,
  newPassword: string,
): Promise<ChangePasswordResult> {
  const currentHash = await deps.store.getPasswordHash(userId);
  if (!currentHash) return { ok: false, reason: "no_account" };
  if (!(await deps.compare(currentPassword, currentHash))) {
    return { ok: false, reason: "wrong_current" };
  }
  if (currentPassword === newPassword) return { ok: false, reason: "same_password" };
  const sessionVersion = await deps.store.setPassword(userId, await deps.hashPassword(newPassword));
  return { ok: true, sessionVersion };
}
