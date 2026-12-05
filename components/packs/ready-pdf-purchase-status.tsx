"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { clearCartAfterPayment } from "@/lib/packs/ready-pdf-cart-client";

type PurchaseFile = { id: string; name: string; url: string };
type Purchase = {
  email?: string;
  title: string;
  bundle: boolean;
  packs: { id: string; title: string; level: string; files: PurchaseFile[] }[];
};

const boxStyle = {
  marginTop: "20px",
  padding: "16px 18px",
  borderRadius: "16px",
  background: "rgba(255,255,255,0.88)",
  border: "1px solid rgba(134,98,175,0.22)",
};

export function ReadyPdfPurchaseStatus({
  achat,
  sessionId,
  loggedIn = true,
}: {
  achat?: string;
  sessionId?: string;
  loggedIn?: boolean;
}) {
  // Un achat seul, ou un achat par article quand on a payé un panier.
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [pending, setPending] = useState(achat === "merci");

  useEffect(() => {
    if (achat === "merci") clearCartAfterPayment();
  }, [achat]);

  useEffect(() => {
    if (achat !== "merci" || !sessionId) return;
    let stopped = false;
    let attempts = 0;
    const load = async () => {
      attempts += 1;
      try {
        const res = await fetch(
          `/api/pdf-prets/achats/session?id=${encodeURIComponent(sessionId)}`,
          { cache: "no-store" },
        );
        const data = (await res.json().catch(() => null)) as {
          status?: string;
          purchase?: Purchase;
          purchases?: Purchase[];
        } | null;
        if (stopped) return;
        if (data?.status === "ready" && data.purchase) {
          setPurchases(
            data.purchases && data.purchases.length > 0 ? data.purchases : [data.purchase],
          );
          setPending(false);
          return;
        }
      } catch {
        /* nouvel essai */
      }
      if (!stopped && attempts < 15) window.setTimeout(load, 2000);
      else if (!stopped) setPending(false);
    };
    void load();
    return () => {
      stopped = true;
    };
  }, [achat, sessionId]);

  if (!achat) return null;

  if (achat === "annule") {
    return (
      <div role="status" style={boxStyle}>
        <p style={{ margin: 0, color: "#1c2857", fontWeight: 700 }}>Paiement annulé</p>
        <p style={{ margin: "8px 0 0", color: "#64748b" }}>
          Le paiement a été annulé. Tes packs sont toujours là si tu veux réessayer.
        </p>
      </div>
    );
  }
  if (achat === "erreur") {
    return (
      <div role="alert" style={boxStyle}>
        <p style={{ margin: 0, color: "#1c2857", fontWeight: 700 }}>Paiement impossible</p>
        <p style={{ margin: "8px 0 0", color: "#64748b" }}>
          Le paiement n&apos;a pas pu être lancé. Réessaie dans un instant.
        </p>
      </div>
    );
  }
  if (achat === "indisponible") {
    return (
      <div role="status" style={boxStyle}>
        <p style={{ margin: 0, color: "#1c2857", fontWeight: 700 }}>Paiement pas encore ouvert</p>
        <p style={{ margin: "8px 0 0", color: "#64748b" }}>
          Le paiement en ligne n&apos;est pas encore disponible. Reviens un peu plus tard.
        </p>
      </div>
    );
  }
  if (achat === "deja") {
    return (
      <div role="status" style={boxStyle}>
        <p style={{ margin: 0, color: "#1c2857", fontWeight: 700 }}>Déjà acheté</p>
        <p style={{ margin: "8px 0 0", color: "#64748b" }}>
          Tu as déjà ce pack, pas besoin de le payer une deuxième fois. Tu peux le télécharger
          depuis{" "}
          <Link href="/mes-achats" style={{ color: "#6b4d91", fontWeight: 700 }}>
            Mes achats
          </Link>
          .
        </p>
      </div>
    );
  }
  if (achat !== "merci") return null;

  return (
    <div role="status" style={boxStyle}>
      <p style={{ margin: 0, color: "#1c2857", fontWeight: 700 }}>Merci pour ton achat</p>
      {purchases.length > 0 ? (
        <>
          <p style={{ margin: "8px 0 12px", color: "#64748b" }}>
            {purchases.length > 1
              ? `Tes ${purchases.length} achats sont prêts à télécharger.`
              : `${purchases[0].title} est prêt à télécharger.`}{" "}
            Un e-mail avec les mêmes liens t&apos;a été envoyé.
          </p>
          {purchases.map((purchase, index) => (
            <div key={`${purchase.title}-${index}`}>
              {purchases.length > 1 ? (
                <p style={{ margin: "0 0 6px", color: "#8662af", fontWeight: 800 }}>
                  {purchase.title}
                </p>
              ) : null}
              {purchase.packs.map((pack) => (
                <div key={pack.id} style={{ marginBottom: "10px" }}>
                  {purchase.bundle ? (
                    <p style={{ margin: "0 0 6px", color: "#1c2857", fontWeight: 700 }}>
                      {pack.title} ({pack.level})
                    </p>
                  ) : null}
                  <ul style={{ margin: 0, padding: "0 0 0 18px", color: "#1c2857" }}>
                    {pack.files.map((file) => (
                      <li key={file.id} style={{ marginBottom: "6px" }}>
                        <a href={file.url} style={{ color: "#6b4d91", fontWeight: 700 }}>
                          Télécharger {file.name}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ))}
        </>
      ) : pending ? (
        <p style={{ margin: "8px 0 0", color: "#64748b" }}>
          Confirmation du paiement en cours. Cette page se met à jour toute seule, tu peux aussi la
          rafraîchir.
        </p>
      ) : (
        <p style={{ margin: "8px 0 0", color: "#64748b" }}>
          Le paiement est bien parti, mais la confirmation prend un peu plus de temps. Tes liens
          arriveront par e-mail. Tu peux aussi{" "}
          <Link href="/retrouver-achat" style={{ color: "#6b4d91", fontWeight: 700 }}>
            demander un nouvel envoi
          </Link>
          .
        </p>
      )}
      <p style={{ margin: "12px 0 0", fontSize: "14px" }}>
        <Link href="/mes-achats" style={{ color: "#6b4d91" }}>
          Voir mes achats
        </Link>
        {" · "}
        <Link href="/retrouver-achat" style={{ color: "#6b4d91" }}>
          Retrouver un achat par e-mail
        </Link>
      </p>
      {!loggedIn ? <GuestAccountCard email={purchases[0]?.email ?? null} /> : null}
    </div>
  );
}

// Achat sans compte : proposer un compte gratuit avec la même adresse, pour
// retrouver les PDF dans Mes achats (les liens de l'e-mail expirent).
function GuestAccountCard({ email }: { email: string | null }) {
  const params = new URLSearchParams({ retour: "/mes-achats" });
  if (email) params.set("email", email);
  return (
    <div
      style={{
        marginTop: "16px",
        padding: "16px 18px",
        borderRadius: "16px",
        background: "linear-gradient(135deg, rgba(134,98,175,0.12), rgba(247,201,72,0.14))",
        border: "1px solid rgba(134,98,175,0.25)",
      }}
    >
      <p style={{ margin: 0, color: "#1c2857", fontWeight: 800 }}>
        Garde tes PDF à portée de main ✨
      </p>
      <p style={{ margin: "6px 0 12px", color: "#64748b", fontSize: "14px", lineHeight: 1.5 }}>
        Les liens de l&apos;e-mail expirent après 48 h. Crée ton compte gratuit
        {email ? (
          <>
            {" "}
            avec la même adresse (<strong style={{ color: "#1c2857" }}>{email}</strong>)
          </>
        ) : (
          " avec la même adresse"
        )}{" "}
        pour retrouver tes PDF quand tu veux dans Mes achats.
      </p>
      <Link
        href={`/teacher/register?${params.toString()}`}
        style={{
          display: "inline-block",
          background: "linear-gradient(135deg, #8662af, #6b4d91)",
          color: "#ffffff",
          padding: "11px 18px",
          borderRadius: "12px",
          fontWeight: 700,
          fontSize: "14px",
          textDecoration: "none",
          boxShadow: "0 6px 16px rgba(134,98,175,0.3)",
        }}
      >
        Créer mon compte gratuit
      </Link>
    </div>
  );
}
