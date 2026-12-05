"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe, type Appearance, type Stripe } from "@stripe/stripe-js";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { createPortal } from "react-dom";

import { DigitalWithdrawalConsent } from "@/components/legal/digital-withdrawal-consent";
import type { CartItemInput } from "@/lib/packs/ready-pdf-cart-items";
import { formatPackPrice } from "@/lib/packs/ready-pdf-packs";

// Formulaire de carte intégré (Stripe Payment Element) aux couleurs d'Usako School.
// Le prix affiché vient du serveur ; il est recalculé à nouveau au paiement.
// L'achat est débloqué par le webhook payment_intent.succeeded, puis visible
// dans /mes-achats et sur la page de remerciement.

export type PaymentRecap = {
  title: string;
  description: string;
  amountCents: number;
  fullPriceCents: number | null;
  levels: string[];
  bundle: boolean;
  // Panier : une ligne par article, et les articles retirés expliqués.
  lines?: PaymentRecapLine[];
  notes?: string[];
};

export type PaymentRecapLine = {
  key: string;
  title: string;
  levels: string[];
  amountCents: number;
  fullPriceCents: number | null;
};

export type PaymentTarget = { slug?: string; groupSlug?: string; panier?: CartItemInput[] };

const stripePromises = new Map<string, Promise<Stripe | null>>();
function stripeFor(publishableKey: string) {
  let promise = stripePromises.get(publishableKey);
  if (!promise) {
    promise = loadStripe(publishableKey, { locale: "fr" });
    stripePromises.set(publishableKey, promise);
  }
  return promise;
}

export const usakoAppearance: Appearance = {
  theme: "stripe",
  labels: "above",
  variables: {
    colorPrimary: "#8662af",
    colorBackground: "#ffffff",
    colorText: "#1c2857",
    colorTextSecondary: "#64748b",
    colorTextPlaceholder: "#a7a3bd",
    colorDanger: "#e0565b",
    colorIcon: "#8662af",
    fontFamily: "Nunito, system-ui, sans-serif",
    fontSizeBase: "15px",
    borderRadius: "14px",
    spacingUnit: "4px",
    focusBoxShadow: "0 0 0 3px rgba(134, 98, 175, 0.22)",
    focusOutline: "none",
  },
  rules: {
    ".Label": { fontWeight: "700", color: "#1c2857", marginBottom: "6px" },
    ".Input": {
      border: "1.5px solid rgba(134, 98, 175, 0.22)",
      boxShadow: "0 4px 14px rgba(29, 47, 106, 0.06)",
      padding: "12px 14px",
    },
    ".Input:hover": { border: "1.5px solid rgba(134, 98, 175, 0.4)" },
    ".Input:focus": {
      border: "1.5px solid #8662af",
      boxShadow: "0 0 0 3px rgba(134, 98, 175, 0.22)",
    },
    ".Input--invalid": {
      border: "1.5px solid #e0565b",
      boxShadow: "0 0 0 3px rgba(224, 86, 91, 0.15)",
    },
    ".Error": { fontWeight: "600" },
    ".Tab": {
      border: "1.5px solid rgba(134, 98, 175, 0.22)",
      boxShadow: "0 4px 14px rgba(29, 47, 106, 0.06)",
    },
    ".Tab--selected": { border: "1.5px solid #8662af", backgroundColor: "#f6f1fc" },
  },
};

const overlayStyle: CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 1000,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "16px",
  background: "rgba(28, 40, 87, 0.42)",
  backdropFilter: "blur(6px)",
  WebkitBackdropFilter: "blur(6px)",
};

const dialogStyle: CSSProperties = {
  position: "relative",
  width: "100%",
  maxWidth: "460px",
  maxHeight: "calc(100vh - 32px)",
  overflowY: "auto",
  borderRadius: "26px",
  background: "linear-gradient(180deg, #fdfaff 0%, #ffffff 40%)",
  boxShadow: "0 24px 60px rgba(29, 47, 106, 0.28)",
  border: "1px solid rgba(134, 98, 175, 0.18)",
  padding: "26px 24px 22px",
  color: "#1c2857",
  textAlign: "left",
};

const recapStyle: CSSProperties = {
  borderRadius: "18px",
  padding: "14px 16px",
  background: "rgba(134, 98, 175, 0.08)",
  border: "1px solid rgba(134, 98, 175, 0.16)",
  display: "flex",
  flexDirection: "column",
  gap: "8px",
};

const chipStyle: CSSProperties = {
  display: "inline-block",
  padding: "2px 10px",
  borderRadius: "999px",
  background: "#ffffff",
  border: "1px solid rgba(134, 98, 175, 0.25)",
  color: "#6b4d91",
  fontSize: "12px",
  fontWeight: 700,
};

const inputStyle: CSSProperties = {
  width: "100%",
  padding: "12px 14px",
  borderRadius: "14px",
  border: "1.5px solid rgba(134, 98, 175, 0.22)",
  boxShadow: "0 4px 14px rgba(29, 47, 106, 0.06)",
  fontSize: "15px",
  color: "#1c2857",
  background: "#ffffff",
  outline: "none",
};

function payButtonStyle(disabled: boolean): CSSProperties {
  return {
    width: "100%",
    padding: "14px 22px",
    borderRadius: "999px",
    border: "none",
    background: disabled ? "#b9a6d3" : "linear-gradient(135deg, #a47fcc 0%, #8662af 60%)",
    color: "#ffffff",
    fontSize: "16px",
    fontWeight: 800,
    cursor: disabled ? "wait" : "pointer",
    boxShadow: disabled ? "none" : "0 8px 20px rgba(134, 98, 175, 0.35)",
    transition: "transform 120ms ease, box-shadow 120ms ease",
  };
}

export function ReadyPdfPaymentModal({
  target,
  publishableKey,
  recap,
  accountEmail,
  onClose,
  onPaid,
}: {
  target: PaymentTarget;
  publishableKey: string;
  recap: PaymentRecap;
  accountEmail: string | null;
  onClose: () => void;
  // Paiement accepté, juste avant d'aller sur la page de remerciement.
  onPaid?: () => void;
}) {
  const stripePromise = useMemo(() => stripeFor(publishableKey), [publishableKey]);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  if (typeof document === "undefined") return null;
  // Portail sur <body> : la fenêtre reste centrée même dans une carte animée.
  return createPortal(
    <div
      style={overlayStyle}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="usako-paiement-titre"
        style={dialogStyle}
      >
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Fermer le paiement"
          style={{
            position: "absolute",
            top: "14px",
            right: "14px",
            width: "34px",
            height: "34px",
            borderRadius: "999px",
            border: "none",
            background: "rgba(134, 98, 175, 0.12)",
            color: "#6b4d91",
            fontSize: "18px",
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          ×
        </button>

        <p
          className="font-bold text-xs uppercase tracking-widest"
          style={{ margin: 0, color: "#8662af" }}
        >
          🔒 Paiement sécurisé
        </p>
        <h2
          id="usako-paiement-titre"
          className="font-title text-2xl font-bold"
          style={{ margin: "6px 0 16px", color: "#1c2857" }}
        >
          Plus qu&apos;une petite étape ✨
        </h2>

        {recap.lines && recap.lines.length > 0 ? (
          <CartRecap recap={recap} lines={recap.lines} />
        ) : (
          <div style={recapStyle}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: "12px",
              }}
            >
              <strong style={{ fontSize: "15px", lineHeight: 1.35 }}>{recap.title}</strong>
              <span style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                {recap.fullPriceCents !== null ? (
                  <s style={{ display: "block", color: "#94a3b8", fontSize: "13px" }}>
                    {formatPackPrice(recap.fullPriceCents)}
                  </s>
                ) : null}
                <strong style={{ fontSize: "18px", color: "#1c2857" }}>
                  {formatPackPrice(recap.amountCents)}
                </strong>
              </span>
            </div>
            {recap.levels.length > 0 ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                {recap.levels.map((level) => (
                  <span key={level} style={chipStyle}>
                    {level}
                  </span>
                ))}
              </div>
            ) : null}
            <p style={{ margin: 0, color: "#64748b", fontSize: "13px", lineHeight: 1.45 }}>
              {recap.description}
            </p>
          </div>
        )}

        <Elements
          stripe={stripePromise}
          options={{
            mode: "payment",
            amount: recap.amountCents,
            currency: "eur",
            allowedPaymentMethodTypes: ["card"],
            appearance: usakoAppearance,
            locale: "fr",
            fonts: [
              {
                cssSrc:
                  "https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700&display=swap",
              },
            ],
          }}
        >
          <PaymentForm target={target} recap={recap} accountEmail={accountEmail} onPaid={onPaid} />
        </Elements>
      </div>
    </div>,
    document.body,
  );
}

function PaymentForm({
  target,
  recap,
  accountEmail,
  onPaid,
}: {
  target: PaymentTarget;
  recap: PaymentRecap;
  accountEmail: string | null;
  onPaid?: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [email, setEmail] = useState(accountEmail ?? "");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stripe || !elements || busy) return;
    if (!consent) {
      setError("Merci de cocher la case d'acceptation des CGV avant de payer.");
      return;
    }
    setBusy(true);
    setError(null);

    const submitted = await elements.submit();
    if (submitted.error) {
      setError(submitted.error.message ?? "Vérifie les informations de ta carte.");
      setBusy(false);
      return;
    }

    type IntentResponse = {
      clientSecret?: string;
      paymentIntentId?: string;
      error?: string;
      mode?: string;
      achat?: string;
    };
    let intent: IntentResponse | null = null;
    try {
      const res = await fetch("/api/pdf-prets/paiement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          etape: "payer",
          slug: target.slug,
          groupe: target.groupSlug,
          panier: target.panier,
          totalAttenduCents: target.panier ? recap.amountCents : undefined,
          email,
        }),
      });
      intent = (await res.json().catch(() => null)) as IntentResponse | null;
      if (intent?.mode === "erreur" && intent.achat) {
        window.location.assign(`/packs?achat=${encodeURIComponent(intent.achat)}`);
        return;
      }
    } catch {
      intent = null;
    }
    if (!intent?.clientSecret || !intent.paymentIntentId) {
      setError(intent?.error ?? "Le paiement n'a pas pu démarrer. Réessaie dans un instant.");
      setBusy(false);
      return;
    }

    const returnUrl = `${window.location.origin}/packs?achat=merci`;
    const result = await stripe.confirmPayment({
      elements,
      clientSecret: intent.clientSecret,
      redirect: "if_required",
      confirmParams: {
        return_url: returnUrl,
        receipt_email: email || undefined,
        payment_method_data: { billing_details: { email: email || undefined } },
      },
    });
    if (result.error) {
      setError(result.error.message ?? "Le paiement a été refusé. Essaie une autre carte.");
      setBusy(false);
      return;
    }
    const id = result.paymentIntent?.id ?? intent.paymentIntentId;
    onPaid?.();
    window.location.assign(`${returnUrl}&session_id=${encodeURIComponent(id)}`);
  }

  const disabled = !stripe || !ready || busy || !consent;
  return (
    <form onSubmit={onSubmit} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      {accountEmail === null ? <GuestAccountHint /> : null}
      <div style={{ marginTop: accountEmail === null ? 0 : "18px" }}>
        <label
          htmlFor="usako-paiement-email"
          style={{ display: "block", fontWeight: 700, fontSize: "15px", marginBottom: "6px" }}
        >
          Ton e-mail pour recevoir tes PDF
        </label>
        <input
          id="usako-paiement-email"
          type="email"
          required
          autoComplete="email"
          placeholder="prenom@exemple.fr"
          value={email}
          readOnly={accountEmail !== null}
          onChange={(event) => setEmail(event.target.value)}
          style={{
            ...inputStyle,
            background: accountEmail !== null ? "#f6f1fc" : "#ffffff",
          }}
        />
      </div>

      <PaymentElement
        onReady={() => setReady(true)}
        options={{
          layout: "tabs",
          // France par défaut : pas de code postal demandé, formulaire plus court.
          defaultValues: { billingDetails: { address: { country: "FR" } } },
          wallets: { applePay: "never", googlePay: "never", link: "never" },
          terms: { card: "never" },
        }}
      />

      <DigitalWithdrawalConsent
        id="usako-paiement-consentement"
        checked={consent}
        onChange={setConsent}
      />

      {error ? (
        <p
          role="alert"
          style={{
            margin: 0,
            padding: "10px 14px",
            borderRadius: "14px",
            background: "rgba(224, 86, 91, 0.1)",
            color: "#b4363b",
            fontWeight: 700,
            fontSize: "14px",
          }}
        >
          {error}
        </p>
      ) : null}

      <button type="submit" disabled={disabled} style={payButtonStyle(disabled)}>
        {busy ? "Paiement en cours..." : `Payer ${formatPackPrice(recap.amountCents)}`}
      </button>

      <p style={{ margin: 0, textAlign: "center", color: "#64748b", fontSize: "12.5px" }}>
        Paiement chiffré par Stripe. Tes PDF t&apos;attendent dans Mes achats juste après 💜
      </p>
      <p
        style={{
          margin: 0,
          textAlign: "center",
          color: "#8662af",
          fontSize: "12px",
          fontWeight: 700,
        }}
      >
        Mode test : carte 4242 4242 4242 4242, date future, CVC au choix
      </p>
    </form>
  );
}

// Récapitulatif d'un panier : une ligne par article, total, articles retirés.
function CartRecap({ recap, lines }: { recap: PaymentRecap; lines: PaymentRecapLine[] }) {
  return (
    <div style={recapStyle}>
      <strong style={{ fontSize: "15px" }}>{recap.title}</strong>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: "8px" }}>
        {lines.map((line) => (
          <li
            key={line.key}
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: "12px",
              padding: "8px 10px",
              borderRadius: "14px",
              background: "rgba(255, 255, 255, 0.75)",
            }}
          >
            <span style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <span style={{ fontWeight: 700, fontSize: "14px", lineHeight: 1.3 }}>
                {line.title}
              </span>
              {line.levels.length > 0 ? (
                <span style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
                  {line.levels.map((level) => (
                    <span key={level} style={chipStyle}>
                      {level}
                    </span>
                  ))}
                </span>
              ) : null}
            </span>
            <span style={{ textAlign: "right", whiteSpace: "nowrap", fontSize: "14px" }}>
              {line.fullPriceCents !== null ? (
                <s style={{ display: "block", color: "#94a3b8", fontSize: "12px" }}>
                  {formatPackPrice(line.fullPriceCents)}
                </s>
              ) : null}
              <strong>{formatPackPrice(line.amountCents)}</strong>
            </span>
          </li>
        ))}
      </ul>
      {recap.notes && recap.notes.length > 0 ? (
        <ul
          style={{
            margin: 0,
            padding: "8px 12px 8px 28px",
            borderRadius: "14px",
            background: "rgba(99, 198, 168, 0.14)",
            color: "#166b55",
            fontSize: "12.5px",
            lineHeight: 1.45,
          }}
        >
          {recap.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          borderTop: "1px dashed rgba(134, 98, 175, 0.3)",
          paddingTop: "8px",
        }}
      >
        <span style={{ fontWeight: 700 }}>Total</span>
        <strong style={{ fontSize: "18px" }}>{formatPackPrice(recap.amountCents)}</strong>
      </div>
    </div>
  );
}

// Personne non connectée : une proposition douce, sans bloquer le paiement.
// Le panier reste dans le navigateur, on revient sur la même page après.
function GuestAccountHint() {
  // La fenêtre de paiement ne s'ouvre que dans le navigateur.
  const [returnPath] = useState(() =>
    typeof window === "undefined"
      ? "/packs"
      : `${window.location.pathname}${window.location.search}`,
  );
  const retour = encodeURIComponent(returnPath);
  const linkStyle: CSSProperties = { color: "#6b4d91", fontWeight: 800 };
  return (
    <p
      style={{
        margin: "18px 0 0",
        padding: "10px 14px",
        borderRadius: "14px",
        background: "#f6f1fc",
        color: "#1c2857",
        fontSize: "14px",
        lineHeight: 1.5,
      }}
    >
      Tu as un compte ? Connecte-toi pour retrouver tes PDF dans Mes achats.
      <br />
      <a href={`/teacher/login?retour=${retour}`} style={linkStyle}>
        Me connecter
      </a>
      <span style={{ color: "#a7a3bd" }}> · </span>
      <a href={`/teacher/register?retour=${retour}`} style={linkStyle}>
        Créer un compte (gratuit)
      </a>
    </p>
  );
}
