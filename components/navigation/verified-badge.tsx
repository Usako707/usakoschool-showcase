import type { CSSProperties } from "react";

export const VERIFIED_BADGE_LABEL = "Enseignant vérifié";

// Petit badge « vérifié » (rosette avec une coche), dans les couleurs du site.
// Le sens du badge est expliqué sur la page Vérification et dans les mentions légales.
export function VerifiedBadge({ size = 20, style }: { size?: number; style?: CSSProperties }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label={VERIFIED_BADGE_LABEL}
      style={{ display: "inline-block", flexShrink: 0, verticalAlign: "middle", ...style }}
    >
      <title>{VERIFIED_BADGE_LABEL}</title>
      <path
        fill="#8662af"
        d="M12 1.6l2.3 1.9 3-.4 1.1 2.8 2.8 1.1-.4 3 1.9 2.3-1.9 2.3.4 3-2.8 1.1-1.1 2.8-3-.4L12 22.4l-2.3-1.9-3 .4-1.1-2.8-2.8-1.1.4-3L1.3 12l1.9-2.3-.4-3 2.8-1.1 1.1-2.8 3 .4z"
      />
      <path
        d="M7.8 12.3l2.8 2.8 5.6-5.8"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
