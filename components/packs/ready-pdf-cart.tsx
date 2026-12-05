"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

import { DigitalWithdrawalConsent } from "@/components/legal/digital-withdrawal-consent";
import type { PaymentRecap } from "@/components/packs/ready-pdf-payment-modal";
import { cartItemKey, type CartItemInput } from "@/lib/packs/ready-pdf-cart-items";
import {
  addToCart,
  CART_ADDED_EVENT,
  clearCart,
  markCartPaymentStarted,
  removeFromCart,
  removeManyFromCart,
  useCart,
  type StoredCartItem,
} from "@/lib/packs/ready-pdf-cart-client";
import { formatPackPrice } from "@/lib/packs/ready-pdf-packs";

// Panier des PDF prêts à imprimer : bouton « Ajouter au panier », icône avec
// compteur dans l'en-tête et tiroir avec les articles, le total et le paiement.
// Les prix du tiroir viennent toujours du serveur (/api/pdf-prets/panier).

const ReadyPdfPaymentModal = dynamic(
  () =>
    import("@/components/packs/ready-pdf-payment-modal").then((mod) => mod.ReadyPdfPaymentModal),
  { ssr: false },
);

type ServerLine = {
  key: string;
  kind: "pack" | "lot";
  title: string;
  levels: string[];
  amountCents: number;
  fullPriceCents: number | null;
};
type ServerNote = { key: string; reason: string; message: string };
type ServerCart = {
  lines: ServerLine[];
  notes: ServerNote[];
  totalCents: number;
  paiement: "integre" | "redirection" | "indisponible";
};

const violet = "#8662af";
const ink = "#1c2857";

function refsOf(items: readonly StoredCartItem[]): CartItemInput[] {
  return items.map((item) =>
    item.kind === "pack"
      ? { kind: "pack", slug: item.slug }
      : { kind: "lot", groupSlug: item.groupSlug },
  );
}

export function ReadyPdfCartAddButton({
  item,
  large = false,
}: {
  item: StoredCartItem;
  large?: boolean;
}) {
  const items = useCart();
  const inCart = items.some((entry) => cartItemKey(entry) === cartItemKey(item));
  const size = large ? { padding: "12px 20px", fontSize: "15px" } : { padding: "8px 12px" };
  return (
    <button
      type="button"
      className="font-bold text-sm"
      onClick={() => {
        if (!inCart) addToCart(item);
      }}
      aria-disabled={inCart}
      aria-label={inCart ? `${item.title} est déjà dans le panier` : undefined}
      style={{
        ...size,
        borderRadius: "999px",
        border: `1.5px solid ${inCart ? "rgba(21,128,61,0.35)" : "rgba(134,98,175,0.45)"}`,
        background: inCart ? "rgba(21,128,61,0.08)" : "#ffffff",
        color: inCart ? "#15803d" : "#6b4d91",
        cursor: inCart ? "default" : "pointer",
        whiteSpace: "nowrap",
      }}
    >
      {inCart ? "✓ Dans le panier" : "🛒 Ajouter au panier"}
    </button>
  );
}

export function ReadyPdfCartHeaderButton() {
  const items = useCart();
  const [open, setOpen] = useState(false);
  // Ajout : petit rebond du compteur et message « Ajouté au panier ✓ » (2 s).
  // Chaque ajout relance l'animation (bump change la clé du compteur).
  const [bump, setBump] = useState(0);
  const [toast, setToast] = useState(false);
  const count = items.length;

  useEffect(() => {
    let timer: number | undefined;
    const onAdded = () => {
      setBump((value) => value + 1);
      setToast(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setToast(false), 2000);
    };
    window.addEventListener(CART_ADDED_EVENT, onAdded);
    return () => {
      window.removeEventListener(CART_ADDED_EVENT, onAdded);
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={count > 0 ? `Panier, ${count} article(s)` : "Panier vide"}
        style={{
          position: "relative",
          flexShrink: 0,
          alignSelf: "center",
          width: "40px",
          height: "40px",
          borderRadius: "999px",
          border: "none",
          background: "rgba(134,98,175,0.1)",
          cursor: "pointer",
          fontSize: "19px",
          lineHeight: 1,
        }}
      >
        <span
          key={`icone-${bump}`}
          aria-hidden="true"
          className={bump > 0 ? "usako-panier-rebond" : undefined}
          style={{ display: "inline-block" }}
        >
          🛒
        </span>
        {count > 0 ? (
          <span
            key={`compteur-${bump}`}
            aria-hidden="true"
            className={bump > 0 ? "usako-panier-rebond" : undefined}
            style={{
              position: "absolute",
              top: "-4px",
              right: "-4px",
              minWidth: "20px",
              height: "20px",
              padding: "0 5px",
              borderRadius: "999px",
              background: violet,
              color: "#ffffff",
              fontSize: "11px",
              fontWeight: 800,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 0 0 2px #ffffff",
            }}
          >
            {count}
          </span>
        ) : null}
      </button>
      {open ? <CartDrawer items={items} onClose={() => setOpen(false)} /> : null}
      {toast ? <CartToast /> : null}
    </>
  );
}

// Petit message en bas au centre, au-dessus de la zone de sécurité du téléphone :
// il ne cache ni l'en-tête ni les boutons d'achat, et ne bloque aucun clic.
function CartToast() {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="usako-panier-toast"
      style={{
        position: "fixed",
        left: "50%",
        bottom: "calc(20px + env(safe-area-inset-bottom, 0px))",
        zIndex: 950,
        pointerEvents: "none",
        display: "flex",
        alignItems: "center",
        gap: "8px",
        padding: "10px 18px",
        borderRadius: "999px",
        background: "#ffffff",
        border: "1.5px solid rgba(134, 98, 175, 0.3)",
        boxShadow: "0 10px 28px rgba(29, 47, 106, 0.2)",
        color: "#6b4d91",
        fontWeight: 800,
        fontSize: "14px",
        whiteSpace: "nowrap",
        fontFamily: "var(--font-body), Nunito, sans-serif",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: "22px",
          height: "22px",
          borderRadius: "999px",
          background: violet,
          color: "#ffffff",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "12px",
        }}
      >
        🛒
      </span>
      Ajouté au panier ✓
    </div>,
    document.body,
  );
}

const drawerStyle: CSSProperties = {
  position: "fixed",
  top: 0,
  right: 0,
  bottom: 0,
  zIndex: 900,
  width: "min(420px, 100vw)",
  display: "flex",
  flexDirection: "column",
  background: "linear-gradient(180deg, #fdfaff 0%, #ffffff 35%)",
  boxShadow: "-18px 0 50px rgba(29, 47, 106, 0.22)",
  borderTopLeftRadius: "26px",
  borderBottomLeftRadius: "26px",
  color: ink,
  fontFamily: "var(--font-body), Nunito, sans-serif",
};

function CartDrawer({ items, onClose }: { items: StoredCartItem[]; onClose: () => void }) {
  const [cart, setCart] = useState<ServerCart | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Articles retirés pendant cette ouverture (déjà achetés, compris dans un lot...).
  const [notes, setNotes] = useState<ServerNote[]>([]);
  const [paying, setPaying] = useState(false);
  const [consent, setConsent] = useState(false);
  const [prepared, setPrepared] = useState<{
    publishableKey: string;
    recap: PaymentRecap;
    email: string | null;
  } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const itemsKey = items.map(cartItemKey).join("|");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !prepared) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, prepared]);

  useEffect(() => {
    let stopped = false;
    const refs = refsOf(items);
    if (refs.length === 0) {
      setCart(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    fetch("/api/pdf-prets/panier", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ panier: refs }),
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | (ServerCart & { error?: string })
          | null;
        if (stopped) return;
        if (!res.ok || !data || !Array.isArray(data.lines)) {
          setError(data?.error ?? "Le panier n'a pas pu être vérifié. Réessaie dans un instant.");
          return;
        }
        setCart(data);
        if (data.notes.length > 0) {
          setNotes((previous) => [
            ...previous.filter((note) => !data.notes.some((next) => next.key === note.key)),
            ...data.notes,
          ]);
          removeManyFromCart(data.notes.map((note) => note.key));
        }
      })
      .catch(() => {
        if (!stopped) setError("Le panier n'a pas pu être vérifié. Réessaie dans un instant.");
      })
      .finally(() => {
        if (!stopped) setLoading(false);
      });
    return () => {
      stopped = true;
    };
    // itemsKey résume items : on ne recharge que si le contenu change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsKey]);

  const lines = items.length > 0 ? (cart?.lines ?? []) : [];
  const total = items.length > 0 ? (cart?.totalCents ?? 0) : 0;
  const canPay = !loading && !error && lines.length > 0 && cart?.paiement !== "indisponible";

  const pay = useCallback(async () => {
    if (!canPay || paying || !consent) return;
    setPaying(true);
    setError(null);
    const refs = refsOf(items);
    try {
      const res = await fetch("/api/pdf-prets/paiement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ etape: "preparer", panier: refs }),
      });
      const data = (await res.json().catch(() => null)) as {
        mode?: string;
        achat?: string;
        error?: string;
        publishableKey?: string;
        recap?: PaymentRecap;
        email?: string | null;
        notes?: ServerNote[];
      } | null;
      if (data?.mode === "integre" && data.publishableKey && data.recap) {
        setPrepared({
          publishableKey: data.publishableKey,
          recap: data.recap,
          email: data.email ?? null,
        });
      } else if (data?.mode === "redirection" && formRef.current) {
        // Sans formulaire intégré : tout le panier part sur la page Stripe Checkout.
        markCartPaymentStarted();
        formRef.current.submit();
        return;
      } else if (data?.mode === "vide") {
        setNotes((previous) => [...previous, ...(data.notes ?? [])]);
        removeManyFromCart((data.notes ?? []).map((note) => note.key));
      } else {
        setError(data?.error ?? "Le paiement n'a pas pu démarrer. Réessaie dans un instant.");
      }
    } catch {
      setError("Le paiement n'a pas pu démarrer. Réessaie dans un instant.");
    }
    setPaying(false);
  }, [canPay, consent, items, paying]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <>
      <div
        role="presentation"
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 899,
          background: "rgba(28, 40, 87, 0.32)",
          backdropFilter: "blur(3px)",
        }}
      />
      <aside role="dialog" aria-modal="true" aria-label="Ton panier" style={drawerStyle}>
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "22px 22px 12px",
          }}
        >
          <div>
            <p
              className="font-bold text-xs uppercase tracking-widest"
              style={{ margin: 0, color: violet }}
            >
              🛒 Panier
            </p>
            <h2 className="font-title text-2xl font-bold" style={{ margin: "4px 0 0" }}>
              Ton panier
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le panier"
            style={{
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
        </header>

        <div style={{ flex: 1, overflowY: "auto", padding: "4px 22px 12px" }}>
          {items.length === 0 ? (
            <div
              style={{
                marginTop: "24px",
                padding: "26px 18px",
                borderRadius: "20px",
                background: "rgba(134, 98, 175, 0.07)",
                textAlign: "center",
              }}
            >
              <p style={{ fontSize: "34px", margin: 0 }} aria-hidden="true">
                🧺
              </p>
              <p style={{ margin: "8px 0 4px", fontWeight: 700 }}>Ton panier est vide</p>
              <p style={{ margin: 0, color: "#64748b", fontSize: "14px" }}>
                Ajoute des packs ou des lots, tu paieras tout en une seule fois.
              </p>
              <Link
                href="/packs"
                onClick={onClose}
                style={{
                  display: "inline-block",
                  marginTop: "14px",
                  padding: "10px 18px",
                  borderRadius: "999px",
                  background: violet,
                  color: "#ffffff",
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                Voir le catalogue
              </Link>
            </div>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: "10px" }}>
              {items.map((item) => {
                const key = cartItemKey(item);
                const line = lines.find((entry) => entry.key === key);
                return (
                  <li
                    key={key}
                    style={{
                      display: "flex",
                      gap: "12px",
                      alignItems: "flex-start",
                      padding: "12px 14px",
                      borderRadius: "18px",
                      background: "#ffffff",
                      border: "1px solid rgba(134, 98, 175, 0.16)",
                      boxShadow: "0 6px 18px rgba(29, 47, 106, 0.07)",
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        flexShrink: 0,
                        width: "38px",
                        height: "38px",
                        borderRadius: "12px",
                        background: item.kind === "lot" ? "rgba(247, 201, 72, 0.25)" : "#f3ecfb",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "18px",
                      }}
                    >
                      {item.kind === "lot" ? "📚" : "📄"}
                    </span>
                    <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: "4px" }}>
                      <span style={{ fontWeight: 700, fontSize: "14px", lineHeight: 1.3 }}>
                        {line?.title ?? item.title}
                      </span>
                      {item.kind === "lot" ? (
                        <span style={{ fontSize: "12px", color: "#64748b" }}>
                          Lot{line && line.levels.length > 0 ? ` : ${line.levels.join(", ")}` : ""}
                        </span>
                      ) : null}
                      <span style={{ fontSize: "14px" }}>
                        {line?.fullPriceCents != null ? (
                          <s style={{ color: "#94a3b8", fontSize: "12px", marginRight: "6px" }}>
                            {formatPackPrice(line.fullPriceCents)}
                          </s>
                        ) : null}
                        <strong>
                          {line
                            ? formatPackPrice(line.amountCents)
                            : loading
                              ? "..."
                              : formatPackPrice(item.priceCents)}
                        </strong>
                      </span>
                      {line?.fullPriceCents != null ? (
                        <span style={{ fontSize: "12px", color: "#15803d", fontWeight: 700 }}>
                          Packs déjà achetés déduits
                        </span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeFromCart(key)}
                      aria-label={`Retirer ${line?.title ?? item.title} du panier`}
                      style={{
                        flexShrink: 0,
                        width: "30px",
                        height: "30px",
                        borderRadius: "999px",
                        border: "none",
                        background: "rgba(224, 86, 91, 0.1)",
                        color: "#b4363b",
                        fontSize: "16px",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {notes.length > 0 ? (
            <ul
              style={{
                margin: "14px 0 0",
                padding: "10px 14px 10px 30px",
                borderRadius: "16px",
                background: "rgba(99, 198, 168, 0.14)",
                color: "#166b55",
                fontSize: "13px",
                lineHeight: 1.45,
              }}
            >
              {notes.map((note) => (
                <li key={note.key}>{note.message}</li>
              ))}
            </ul>
          ) : null}
          {error ? (
            <p
              role="alert"
              style={{
                margin: "14px 0 0",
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
        </div>

        {items.length > 0 ? (
          <footer
            style={{
              padding: "14px 22px 22px",
              borderTop: "1px dashed rgba(134, 98, 175, 0.3)",
              display: "grid",
              gap: "10px",
            }}
          >
            <div
              style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}
            >
              <span style={{ fontWeight: 700 }}>Total</span>
              <strong style={{ fontSize: "22px" }}>
                {loading ? "..." : formatPackPrice(total)}
              </strong>
            </div>
            <DigitalWithdrawalConsent
              id="usako-panier-consentement"
              checked={consent}
              onChange={setConsent}
            />
            <button
              type="button"
              onClick={() => void pay()}
              disabled={!canPay || paying || !consent}
              style={{
                width: "100%",
                padding: "14px 22px",
                borderRadius: "999px",
                border: "none",
                background:
                  !canPay || paying || !consent
                    ? "#b9a6d3"
                    : "linear-gradient(135deg, #a47fcc 0%, #8662af 60%)",
                color: "#ffffff",
                fontSize: "16px",
                fontWeight: 800,
                cursor: !canPay || paying || !consent ? "not-allowed" : "pointer",
                boxShadow:
                  !canPay || paying || !consent ? "none" : "0 8px 20px rgba(134, 98, 175, 0.35)",
              }}
            >
              {cart?.paiement === "indisponible"
                ? "Paiement bientôt disponible"
                : paying
                  ? "Un instant..."
                  : `Payer ${loading ? "" : formatPackPrice(total)}`.trim()}
            </button>
            <button
              type="button"
              onClick={() => {
                clearCart();
                setNotes([]);
              }}
              style={{
                border: "none",
                background: "none",
                color: "#64748b",
                fontSize: "13px",
                textDecoration: "underline",
                cursor: "pointer",
              }}
            >
              Vider le panier
            </button>
            <form ref={formRef} action="/api/pdf-prets/checkout" method="post" hidden>
              <input type="hidden" name="panier" value={JSON.stringify(refsOf(items))} />
            </form>
          </footer>
        ) : null}
      </aside>
      {prepared ? (
        <ReadyPdfPaymentModal
          target={{ panier: refsOf(items) }}
          publishableKey={prepared.publishableKey}
          recap={prepared.recap}
          accountEmail={prepared.email}
          onClose={() => setPrepared(null)}
          onPaid={() => {
            markCartPaymentStarted();
            clearCart();
          }}
        />
      ) : null}
    </>,
    document.body,
  );
}
