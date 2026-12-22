"use client";

import { useState, type CSSProperties, type InputHTMLAttributes } from "react";

// Champ mot de passe avec un petit oeil pour l'afficher ou le masquer.
// Il reprend toutes les props d'un <input> classique (id, name, autoComplete,
// required, value, onChange, className, style...) pour remplacer un
// <input type="password"> sans rien changer d'autre.

export const PASSWORD_TOGGLE_LABELS = {
  show: "Afficher le mot de passe",
  hide: "Masquer le mot de passe",
} as const;

// Place a droite pour que le texte ne passe jamais sous l'oeil.
const RIGHT_SPACE = "44px";

const wrapperStyle: CSSProperties = {
  position: "relative",
  display: "block",
  width: "100%",
};

const toggleStyle: CSSProperties = {
  position: "absolute",
  top: "50%",
  right: "6px",
  transform: "translateY(-50%)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  width: "32px",
  height: "32px",
  padding: 0,
  border: "none",
  borderRadius: "8px",
  background: "transparent",
  color: "#6b4d91",
  cursor: "pointer",
};

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {off ? (
        <>
          <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
          <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
          <path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
          <line x1="2" y1="2" x2="22" y2="22" />
        </>
      ) : (
        <>
          <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
    </svg>
  );
}

export type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type">;

export function PasswordInput({ style, disabled, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <span style={wrapperStyle}>
      <input
        {...props}
        disabled={disabled}
        type={visible ? "text" : "password"}
        style={{ ...style, paddingRight: RIGHT_SPACE }}
      />
      <button
        type="button"
        onClick={() => setVisible((value) => !value)}
        // Garde le curseur dans le champ quand on clique sur l'oeil.
        onMouseDown={(event) => event.preventDefault()}
        aria-label={visible ? PASSWORD_TOGGLE_LABELS.hide : PASSWORD_TOGGLE_LABELS.show}
        aria-pressed={visible}
        disabled={disabled}
        style={{
          ...toggleStyle,
          cursor: disabled ? "not-allowed" : "pointer",
          opacity: disabled ? 0.5 : 1,
        }}
      >
        <EyeIcon off={visible} />
      </button>
    </span>
  );
}
