"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useRef, useState, type FormEvent } from "react";

import { ReadyPdfCartAddButton } from "@/components/packs/ready-pdf-cart";
import type { PaymentRecap } from "@/components/packs/ready-pdf-payment-modal";

// Stripe.js n'est chargé qu'à l'ouverture du formulaire de carte.
const ReadyPdfPaymentModal = dynamic(
  () =>
    import("@/components/packs/ready-pdf-payment-modal").then((mod) => mod.ReadyPdfPaymentModal),
  { ssr: false },
);

type Prepared = { publishableKey: string; recap: PaymentRecap; email: string | null };

// Bouton d'achat d'un pack PDF prêt à imprimer.
// Sans paiement actif (ou pack incomplet), le bouton reste désactivé ("Bientôt disponible").
// Avec groupSlug, le bouton achète le lot de tous les niveaux du groupe.
// Avec STRIPE_PUBLISHABLE_KEY, le clic ouvre le formulaire de carte intégré.
// Sinon (ou sans JavaScript), le formulaire part vers la page Stripe Checkout.
export function ReadyPdfBuyButton({
  slug,
  groupSlug,
  enabled,
  label = "Acheter",
  large = false,
  cartTitle,
  cartPriceCents = null,
}: {
  slug?: string;
  groupSlug?: string;
  enabled: boolean;
  label?: string;
  large?: boolean;
  // Avec un titre, un bouton « Ajouter au panier » s'affiche à côté.
  cartTitle?: string;
  cartPriceCents?: number | null;
}) {
  const size = large ? { padding: "12px 22px", fontSize: "16px" } : { padding: "8px 14px" };
  const formRef = useRef<HTMLFormElement>(null);
  const [loading, setLoading] = useState(false);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const close = useCallback(() => setPrepared(null), []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    const form = event.currentTarget;
    // Page Stripe Checkout : submit() natif, sans repasser par ce gestionnaire.
    const redirect = () => HTMLFormElement.prototype.submit.call(form);
    setLoading(true);
    try {
      const res = await fetch("/api/pdf-prets/paiement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ etape: "preparer", slug, groupe: groupSlug }),
      });
      const data = (await res.json().catch(() => null)) as {
        mode?: string;
        achat?: string;
        publishableKey?: string;
        recap?: PaymentRecap;
        email?: string | null;
      } | null;
      if (data?.mode === "integre" && data.publishableKey && data.recap) {
        setPrepared({
          publishableKey: data.publishableKey,
          recap: data.recap,
          email: data.email ?? null,
        });
      } else if (data?.mode === "erreur" && data.achat) {
        window.location.assign(`/packs?achat=${encodeURIComponent(data.achat)}`);
      } else {
        redirect();
      }
    } catch {
      redirect();
    } finally {
      setLoading(false);
    }
  }

  if (enabled) {
    const cartItem = cartTitle
      ? groupSlug
        ? { kind: "lot" as const, groupSlug, title: cartTitle, priceCents: cartPriceCents }
        : { kind: "pack" as const, slug: slug ?? "", title: cartTitle, priceCents: cartPriceCents }
      : null;
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
        <form ref={formRef} action="/api/pdf-prets/checkout" method="post" onSubmit={onSubmit}>
          {groupSlug ? (
            <input type="hidden" name="groupe" value={groupSlug} />
          ) : (
            <input type="hidden" name="slug" value={slug ?? ""} />
          )}
          <button
            type="submit"
            className="font-bold text-sm"
            aria-busy={loading}
            style={{
              ...size,
              borderRadius: "999px",
              border: "none",
              background: "#8662af",
              color: "white",
              cursor: loading ? "wait" : "pointer",
              opacity: loading ? 0.8 : 1,
            }}
          >
            {loading ? "Un instant..." : label}
          </button>
        </form>
        {prepared ? (
          <ReadyPdfPaymentModal
            target={{ slug, groupSlug }}
            publishableKey={prepared.publishableKey}
            recap={prepared.recap}
            accountEmail={prepared.email}
            onClose={close}
          />
        ) : null}
        {cartItem ? <ReadyPdfCartAddButton item={cartItem} large={large} /> : null}
      </span>
    );
  }
  return (
    <button
      type="button"
      disabled
      aria-disabled="true"
      title="Le paiement en ligne arrive bientôt"
      className="font-bold text-sm"
      style={{
        ...size,
        borderRadius: "999px",
        border: "1px solid rgba(134,98,175,0.22)",
        background: "rgba(134,98,175,0.10)",
        color: "#6b4d91",
        cursor: "not-allowed",
      }}
    >
      Bientôt disponible
    </button>
  );
}

// Pack déjà acheté par la personne connectée : pas de bouton d'achat,
// un lien vers Mes achats pour télécharger les PDF.
export function ReadyPdfOwnedActions({
  large = false,
  label = "Déjà acheté",
}: {
  large?: boolean;
  label?: string;
}) {
  const size = large ? { padding: "12px 22px", fontSize: "16px" } : { padding: "8px 14px" };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
      <span
        className="font-bold text-sm"
        style={{
          padding: "6px 12px",
          borderRadius: "999px",
          background: "rgba(21,128,61,0.10)",
          color: "#15803d",
        }}
      >
        ✓ {label}
      </span>
      <Link
        href="/mes-achats"
        className="font-bold text-sm"
        style={{
          ...size,
          borderRadius: "999px",
          background: "#8662af",
          color: "white",
          textDecoration: "none",
        }}
      >
        Télécharger
      </Link>
    </div>
  );
}
