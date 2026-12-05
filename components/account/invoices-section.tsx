import Link from "next/link";

import { LegalSection } from "@/components/legal/legal-page";
import { prisma } from "@/lib/db";
import { isStripeConfigured, listCustomerInvoices } from "@/lib/payments/stripe";

const STATUS: Record<string, string> = {
  paid: "Payée",
  open: "À payer",
  void: "Annulée",
  uncollectible: "Impayée",
  draft: "En préparation",
};

function euros(cents: number, currency = "eur") {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}

function day(iso: string | Date) {
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" }).format(
    typeof iso === "string" ? new Date(iso) : iso,
  );
}

// Mes factures : factures Stripe de l'abonnement Premium (lien vers la facture
// hébergée par Stripe et son PDF), et achats de packs. Si la clé Stripe ne peut
// pas lire les factures, on renvoie vers le portail de facturation Stripe.
export async function InvoicesSection({ userId }: { userId: bigint }) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { stripeCustomerId: true },
  });
  const customerId = user?.stripeCustomerId ?? null;
  const invoices = customerId ? await listCustomerInvoices(customerId) : null;
  const purchases = await prisma.readyPdfPackPurchase.findMany({
    // Seulement les achats rattachés au compte (un achat sans compte est rattaché
    // dès que l'adresse est confirmée, depuis Mes achats).
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      createdAt: true,
      amountCents: true,
      pack: { select: { title: true, level: true } },
      bundleGroup: { select: { title: true } },
    },
  });
  const portal = Boolean(customerId) && isStripeConfigured();

  return (
    <LegalSection title="Mes factures">
      {customerId ? (
        invoices?.ok ? (
          invoices.data.length > 0 ? (
            <ul>
              {invoices.data.map((invoice) => (
                <li key={invoice.id}>
                  {day(invoice.createdAt)} : abonnement Premium,{" "}
                  {euros(invoice.amountCents, invoice.currency)}
                  {invoice.status ? ` (${STATUS[invoice.status] ?? invoice.status})` : ""}
                  {invoice.hostedUrl ? (
                    <>
                      {" "}
                      <a href={invoice.hostedUrl} target="_blank" rel="noopener noreferrer">
                        voir la facture
                      </a>
                    </>
                  ) : null}
                  {invoice.pdfUrl ? (
                    <>
                      {" "}
                      <a href={invoice.pdfUrl} target="_blank" rel="noopener noreferrer">
                        PDF
                      </a>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p>Pas encore de facture d&apos;abonnement.</p>
          )
        ) : (
          <p>
            Tes factures d&apos;abonnement sont disponibles dans ton espace de facturation sécurisé
            Stripe.
          </p>
        )
      ) : null}
      {portal ? (
        <form action="/api/premium/portal" method="post" style={{ margin: "8px 0 16px" }}>
          <button
            type="submit"
            style={{
              border: "none",
              borderRadius: 12,
              padding: "10px 16px",
              background: "#6b4d91",
              color: "#fff",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Ouvrir mon espace de facturation Stripe
          </button>
        </form>
      ) : null}
      {purchases.length > 0 ? (
        <>
          <p>Mes achats de packs :</p>
          <ul>
            {purchases.map((purchase) => (
              <li key={purchase.id.toString()}>
                {day(purchase.createdAt)} :{" "}
                {purchase.pack
                  ? `${purchase.pack.title} (${purchase.pack.level})`
                  : `Lot ${purchase.bundleGroup?.title ?? ""}`}
                , {euros(purchase.amountCents)}
              </li>
            ))}
          </ul>
          <p>
            Tes PDF sont dans <Link href="/mes-achats">Mes achats</Link>.
          </p>
        </>
      ) : !customerId ? (
        <p>Tu n&apos;as encore rien acheté.</p>
      ) : null}
    </LegalSection>
  );
}
