export const AVATAR_CODES = ["usako", "lumi"] as const;

export type AvatarCode = (typeof AVATAR_CODES)[number];

export function normalizeAvatarCode(value: string | null | undefined): AvatarCode {
  return value === "lumi" ? "lumi" : "usako";
}

export function avatarLabel(value: string | null | undefined): string {
  const code = normalizeAvatarCode(value);
  return code === "lumi" ? "Lumi" : "Usako";
}

export function avatarImagePath(value: string | null | undefined): string {
  const code = normalizeAvatarCode(value);
  return code === "lumi" ? "/assets/avatars/base/lumi.png" : "/assets/avatars/base/usako.png";
}
