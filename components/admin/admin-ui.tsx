import { stripeDashboardUrl, stripeIdKind, type StripeLinkMode } from "@/lib/admin/stripe-links";
import { stripeMode } from "@/lib/payments/stripe";

// Petits éléments d'affichage partagés par les pages serveur de l'administration.

export const adminCard: React.CSSProperties = {
  background: "#fff",
  borderRadius: "16px",
  padding: "18px 20px",
  boxShadow: "0 2px 12px rgba(134,98,175,0.08)",
  border: "1px solid rgba(134,98,175,0.12)",
};

export const adminTable: React.CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: "13px",
};

export const th: React.CSSProperties = {
  textAlign: "left",
  padding: "8px 10px",
  color: "#64748b",
  fontWeight: 700,
  borderBottom: "1px solid #e2e8f0",
  whiteSpace: "nowrap",
};

export const td: React.CSSProperties = {
  padding: "8px 10px",
  borderBottom: "1px solid #f1f5f9",
  color: "#1c2857",
  verticalAlign: "top",
};

export function AdminTitle({ title, intro }: { title: string; intro?: string }) {
  return (
    <div style={{ marginBottom: "20px" }}>
      <h1 style={{ fontSize: "22px", fontWeight: 700, color: "#1c2857", margin: "0 0 6px" }}>
        {title}
      </h1>
      {intro ? <p style={{ color: "#64748b", fontSize: "14px", margin: 0 }}>{intro}</p> : null}
    </div>
  );
}

export function AdminForbidden() {
  return (
    <p style={{ color: "#c0392b", fontSize: "15px", padding: "40px 0", textAlign: "center" }}>
      Accès réservé aux administrateurs.
    </p>
  );
}

export function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div style={adminCard}>
      <div style={{ fontSize: "12px", color: "#64748b", fontWeight: 700 }}>{label}</div>
      <div style={{ fontSize: "26px", fontWeight: 800, color: "#1c2857", margin: "4px 0" }}>
        {value}
      </div>
      {hint ? <div style={{ fontSize: "12px", color: "#64748b" }}>{hint}</div> : null}
    </div>
  );
}

export function linkMode(): StripeLinkMode {
  return stripeMode() === "test" ? "test" : "live";
}

// Identifiant Stripe copiable, avec un lien vers le tableau de bord Stripe.
export function StripeId({ id }: { id: string | null | undefined }) {
  if (!id) return <span style={{ color: "#94a3b8" }}>aucun</span>;
  const url = stripeDashboardUrl(id, linkMode());
  return (
    <span style={{ fontFamily: "monospace", fontSize: "12px", wordBreak: "break-all" }}>
      <span title={stripeIdKind(id)} style={{ userSelect: "all" }}>
        {id}
      </span>
      {url ? (
        <>
          {" "}
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: "#6b4d91", fontFamily: "inherit", fontWeight: 700 }}
          >
            Stripe ↗
          </a>
        </>
      ) : null}
    </span>
  );
}

export function euros(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "";
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(cents / 100);
}

export function frDate(date: Date | string | null | undefined, withTime = false): string {
  if (!date) return "";
  const value = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" } : {}),
    timeZone: "Europe/Paris",
  }).format(value);
}
