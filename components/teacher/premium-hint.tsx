import type { ReactNode } from "react";
import Link from "next/link";

export const PREMIUM_OFFER_LABEL = "4,99 € par mois TTC, sans engagement, résiliable à tout moment";

export function PremiumHint({ children }: { children?: ReactNode }) {
  return (
    <p className="text-xs" style={{ color: "#64748b", margin: "10px 0 0" }}>
      {children ?? "Ce contenu est réservé à l'abonnement Premium."} {PREMIUM_OFFER_LABEL}.{" "}
      <Link href="/teacher/premium" style={{ color: "#6b4d91", fontWeight: 700 }}>
        Passer Premium
      </Link>
    </p>
  );
}
