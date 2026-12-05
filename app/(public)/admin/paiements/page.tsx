import Link from "next/link";

import {
  adminCard,
  adminTable,
  AdminForbidden,
  AdminTitle,
  euros,
  frDate,
  StripeId,
  td,
  th,
} from "@/components/admin/admin-ui";
import { getAdminPageSession } from "@/lib/admin/admin-session";
import { listPayments, roleLabel } from "@/lib/admin/client-store";
import { stripeStatusLabel } from "@/lib/admin/stripe-links";
import { isPremium } from "@/lib/premium/subscription";

export const dynamic = "force-dynamic";

type PageProps = { searchParams: Promise<{ page?: string }> };

const h2: React.CSSProperties = {
  fontSize: "16px",
  fontWeight: 700,
  color: "#1c2857",
  margin: "0 0 10px",
};

export default async function AdminPaymentsPage({ searchParams }: PageProps) {
  const session = await getAdminPageSession();
  if (!session) return <AdminForbidden />;
  const { page } = await searchParams;
  const data = await listPayments(Number.parseInt(page ?? "1", 10) || 1);

  return (
    <div>
      <AdminTitle
        title="Paiements"
        intro="Chaque ligne porte l'identifiant Stripe : en cas de litige, ouvre-le dans Stripe pour vérifier ce qui a vraiment été payé."
      />

      <div style={{ ...adminCard, marginBottom: "16px" }}>
        <h2 style={h2}>Abonnements Premium ({data.subscribers.length})</h2>
        <div style={{ overflowX: "auto" }}>
          <table style={adminTable}>
            <thead>
              <tr>
                <th style={th}>Compte</th>
                <th style={th}>Statut</th>
                <th style={th}>Fin de période</th>
                <th style={th}>Client Stripe</th>
                <th style={th}>Abonnement Stripe</th>
              </tr>
            </thead>
            <tbody>
              {data.subscribers.map((user) => (
                <tr key={user.id.toString()}>
                  <td style={td}>
                    <Link
                      href={`/admin/clients/${user.id.toString()}`}
                      style={{ color: "#1c2857" }}
                    >
                      {user.email}
                    </Link>
                    <div style={{ color: "#64748b" }}>{roleLabel(user.role)}</div>
                  </td>
                  <td style={td}>
                    {stripeStatusLabel(user.premiumStatus)}
                    {isPremium(user) ? "" : " (sans accès)"}
                  </td>
                  <td style={td}>{frDate(user.premiumCurrentPeriodEnd)}</td>
                  <td style={td}>
                    <StripeId id={user.stripeCustomerId} />
                  </td>
                  <td style={td}>
                    <StripeId id={user.stripeSubscriptionId} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div style={adminCard}>
        <h2 style={h2}>Achats de packs ({data.total})</h2>
        <p style={{ fontSize: "12px", color: "#64748b", margin: "0 0 10px" }}>
          Un achat n&apos;est enregistré qu&apos;après la confirmation du paiement par Stripe
          (webhook). Un identifiant cs_ est une session Checkout, un identifiant pi_ un paiement
          intégré.
        </p>
        <div style={{ overflowX: "auto" }}>
          <table style={adminTable}>
            <thead>
              <tr>
                <th style={th}>Date</th>
                <th style={th}>Achat</th>
                <th style={th}>Montant</th>
                <th style={th}>Acheteur</th>
                <th style={th}>Identifiant Stripe</th>
              </tr>
            </thead>
            <tbody>
              {data.purchases.map((purchase) => (
                <tr key={purchase.id.toString()}>
                  <td style={td}>{frDate(purchase.createdAt, true)}</td>
                  <td style={td}>
                    {purchase.pack
                      ? `${purchase.pack.title} (${purchase.pack.level})`
                      : `Lot ${purchase.bundleGroup?.title ?? ""}`}
                  </td>
                  <td style={td}>{euros(purchase.amountCents)}</td>
                  <td style={td}>
                    {purchase.user ? (
                      <Link
                        href={`/admin/clients/${purchase.user.id.toString()}`}
                        style={{ color: "#1c2857" }}
                      >
                        {purchase.user.email}
                      </Link>
                    ) : (
                      <span>{purchase.email} (sans compte)</span>
                    )}
                  </td>
                  <td style={td}>
                    <StripeId id={purchase.stripeSessionId} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data.pages > 1 ? (
          <div style={{ display: "flex", gap: "12px", marginTop: "12px", fontSize: "14px" }}>
            {data.page > 1 ? (
              <Link href={`/admin/paiements?page=${data.page - 1}`}>Page précédente</Link>
            ) : null}
            <span style={{ color: "#64748b" }}>
              Page {data.page} sur {data.pages}
            </span>
            {data.page < data.pages ? (
              <Link href={`/admin/paiements?page=${data.page + 1}`}>Page suivante</Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
