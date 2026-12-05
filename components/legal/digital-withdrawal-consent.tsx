"use client";

import Link from "next/link";

import { DIGITAL_WITHDRAWAL_CONSENT_TEXT } from "@/lib/legal/withdrawal-consent";

// Case obligatoire, cochée juste avant le paiement (formulaire intégré ou panier).
export function DigitalWithdrawalConsent({
  id,
  checked,
  onChange,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label
      htmlFor={id}
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: "10px",
        margin: 0,
        padding: "10px 12px",
        borderRadius: "14px",
        background: "rgba(134, 98, 175, 0.08)",
        color: "#1c2857",
        fontSize: "13px",
        lineHeight: 1.45,
        cursor: "pointer",
      }}
    >
      <input
        id={id}
        type="checkbox"
        required
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        style={{ marginTop: "3px", flex: "0 0 auto" }}
      />
      <span>
        {DIGITAL_WITHDRAWAL_CONSENT_TEXT}{" "}
        <Link href="/cgv" target="_blank" rel="noopener noreferrer" style={{ color: "#6b4d91" }}>
          Lire les CGV
        </Link>
        .
      </span>
    </label>
  );
}
