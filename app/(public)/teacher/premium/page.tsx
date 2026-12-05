import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";

import { getServerSession } from "@/lib/auth/server-session";
import { prisma } from "@/lib/db";
import { isStripeCheckoutEnabled, isStripeConfigured } from "@/lib/payments/stripe";
import { isEffectivelyPremium } from "@/lib/premium/access";
import { isPremium } from "@/lib/premium/subscription";
import { findActiveSchoolMembershipForUser, findOwnedSchoolSubscription } from "@/lib/school/store";
import { canUseSchoolSubscription, isSchoolSubscriptionActive } from "@/lib/school/subscription";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Abonnement Premium",
  robots: { index: false, follow: false },
};

type PageProps = { searchParams: Promise<{ abonnement?: string }> };

const MESSAGES: Record<string, string> = {
  merci:
    "Merci ! Ton abonnement Premium est en cours d'activation. Tu peux déjà en profiter, et cette page se mettra à jour dans un instant.",
  annule: "Le paiement a été annulé. Tu peux réessayer quand tu veux, sans engagement.",
  erreur: "L'abonnement n'a pas pu démarrer. Réessaie dans un instant.",
  indisponible: "L'abonnement n'est pas disponible pour le moment.",
  "deja-ecole": "Tu as déjà accès au Premium grâce à ton abonnement École.",
};

function formatPeriodEnd(date: Date | null): string | null {
  if (!date) return null;
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "long",
    timeZone: "Europe/Paris",
  }).format(date);
}

export default async function PremiumPage({ searchParams }: PageProps) {
  const session = await getServerSession();
  if (!session || !/^\d{1,19}$/.test(session.sub)) {
    redirect("/teacher/login?retour=/teacher/premium");
  }

  const { abonnement } = await searchParams;
  const userId = BigInt(session.sub);
  const [user, schoolMembership, ownedSchool] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        firstName: true,
        role: true,
        stripeCustomerId: true,
        stripeSubscriptionId: true,
        premiumStatus: true,
        premiumCurrentPeriodEnd: true,
      },
    }),
    findActiveSchoolMembershipForUser(userId),
    findOwnedSchoolSubscription(userId),
  ]);
  if (!user) redirect("/teacher/login?retour=/teacher/premium");

  const individualPremium = isPremium(user);
  const schoolPremium = schoolMembership !== null;
  const offeredGrant = individualPremium
    ? null
    : await prisma.adminGrant.findFirst({
        where: {
          userId,
          kind: "premium",
          revokedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        orderBy: { expiresAt: "desc" },
        select: { expiresAt: true },
      });
  const grantPremium = offeredGrant !== null;
  const premium = isEffectivelyPremium({
    role: user.role,
    stripePremium: individualPremium,
    schoolPremium,
    grantPremium,
  });
  const adminPremium =
    user.role === "admin" && !individualPremium && !schoolPremium && !grantPremium;
  const ownsActiveSchool = Boolean(ownedSchool && isSchoolSubscriptionActive(ownedSchool));
  const periodLabel = formatPeriodEnd(
    individualPremium ? user.premiumCurrentPeriodEnd : (offeredGrant?.expiresAt ?? null),
  );
  const schoolPeriodLabel = formatPeriodEnd(
    schoolMembership?.school.currentPeriodEnd ?? ownedSchool?.currentPeriodEnd ?? null,
  );
  const notice = (abonnement && MESSAGES[abonnement]) || "";
  const stripeReady = isStripeCheckoutEnabled();
  const canManage = Boolean(user.stripeCustomerId) && isStripeConfigured() && individualPremium;
  const showSchoolOffer = canUseSchoolSubscription(user.role) && !ownsActiveSchool;

  return (
    <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
      <div
        className="rounded-[24px] border border-white/60 shadow-card"
        style={{
          background:
            "radial-gradient(circle at 14% 10%,rgba(255,255,255,.55),transparent 32%),linear-gradient(150deg,rgba(249,253,255,.97),rgba(235,245,255,.97))",
          backdropFilter: "blur(8px)",
          padding: "32px 28px",
          display: "flex",
          flexDirection: "column",
          gap: 20,
          maxWidth: 720,
        }}
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#8662af" }}>
            Mon atelier
          </p>
          <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857", marginTop: 4 }}>
            {premium ? "Ton abonnement Premium" : "Passer Premium"}
          </h1>
          <p className="text-sm" style={{ color: "#64748b", marginTop: 6 }}>
            4,99 € par mois TTC, sans engagement, résiliable à tout moment.
          </p>
        </div>

        {notice ? (
          <p
            className="text-sm"
            style={{
              margin: 0,
              padding: "12px 14px",
              borderRadius: 14,
              background: "rgba(99,198,168,0.22)",
              color: "#1c2857",
            }}
          >
            {notice}
          </p>
        ) : null}

        {premium ? (
          <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {schoolPremium && schoolMembership ? (
              <div
                style={{
                  padding: "14px 16px",
                  borderRadius: 14,
                  background: "rgba(255,255,255,0.8)",
                  border: "1px solid rgba(134,98,175,0.2)",
                }}
              >
                <p className="text-sm" style={{ color: "#1c2857", margin: "0 0 8px" }}>
                  {user.firstName ? `${user.firstName}, tu` : "Tu"} bénéficies du Premium via
                  l&apos;abonnement École <strong>{schoolMembership.school.schoolName}</strong>
                  {schoolPeriodLabel ? ` (période jusqu'au ${schoolPeriodLabel})` : ""}.
                </p>
                <Link
                  href="/teacher/ecole"
                  className="text-sm font-bold"
                  style={{ color: "#6b4d91" }}
                >
                  {schoolMembership.role === "owner"
                    ? "Gérer mon abonnement École et les sièges"
                    : "Voir les détails de mon école"}
                </Link>
              </div>
            ) : null}

            {ownsActiveSchool && ownedSchool && !schoolPremium ? (
              <div
                style={{
                  padding: "14px 16px",
                  borderRadius: 14,
                  background: "rgba(255,255,255,0.8)",
                  border: "1px solid rgba(134,98,175,0.2)",
                }}
              >
                <p className="text-sm" style={{ color: "#1c2857", margin: "0 0 8px" }}>
                  Tu gères l&apos;abonnement École <strong>{ownedSchool.schoolName}</strong> sans
                  utiliser de place Premium
                  {schoolPeriodLabel ? ` (période jusqu'au ${schoolPeriodLabel})` : ""}. Tu peux
                  prendre une place plus tard depuis l&apos;espace École, si un siège est libre.
                </p>
                <Link
                  href="/teacher/ecole"
                  className="text-sm font-bold"
                  style={{ color: "#6b4d91" }}
                >
                  Gérer mon abonnement École et les sièges
                </Link>
              </div>
            ) : null}

            {individualPremium ? (
              <div>
                <p className="text-sm" style={{ color: "#1c2857", margin: "0 0 10px" }}>
                  {user.firstName ? `${user.firstName}, tu` : "Tu"} es Premium
                  {periodLabel ? `, jusqu'au ${periodLabel}` : ""}. Tu as accès aux modèles Premium
                  des ateliers, à Mes mots et Mes choix, et à 1 Go d&apos;espace de fichiers.
                </p>
                {canManage ? (
                  <form action="/api/premium/portal" method="post">
                    <button
                      type="submit"
                      className="text-sm font-bold"
                      style={{
                        border: "none",
                        borderRadius: 14,
                        padding: "12px 18px",
                        background: "#6b4d91",
                        color: "#fff",
                        cursor: "pointer",
                      }}
                    >
                      Gérer mon abonnement
                    </button>
                  </form>
                ) : (
                  <p className="text-sm" style={{ color: "#64748b" }}>
                    Pour modifier ou résilier, le portail de facturation n&apos;est pas encore
                    disponible.
                  </p>
                )}
                <p className="text-xs" style={{ color: "#64748b", marginTop: 12 }}>
                  La résiliation prend effet à la fin de la période déjà payée : tu gardes Premium
                  jusqu&apos;à cette date.
                </p>
              </div>
            ) : null}

            {grantPremium && !individualPremium && !schoolPremium ? (
              <div>
                <p className="text-sm" style={{ color: "#1c2857", margin: "0 0 10px" }}>
                  {user.firstName ? `${user.firstName}, tu` : "Tu"} es Premium
                  {periodLabel ? `, jusqu'au ${periodLabel}` : ""}. Tu as accès aux modèles Premium
                  des ateliers, à Mes mots et Mes choix, et à 1 Go d&apos;espace de fichiers.
                </p>
                <p className="text-sm" style={{ color: "#64748b" }}>
                  Ton accès Premium t&apos;est offert par UsakoSchool : aucun paiement ne te sera
                  demandé.
                </p>
              </div>
            ) : null}

            {adminPremium ? (
              <p className="text-sm" style={{ color: "#1c2857", margin: 0 }}>
                Un compte admin a déjà tous les accès.
              </p>
            ) : null}
          </section>
        ) : (
          <section>
            <p className="text-sm" style={{ color: "#1c2857", margin: "0 0 12px" }}>
              L&apos;abonnement Premium débloque les modèles déjà marqués Premium dans les ateliers
              (gommettes, vocabulaire, progrès), Mes mots et Mes choix, et passe ton espace de
              fichiers à 1 Go. Le même tarif s&apos;applique aux comptes enseignants et parents.
            </p>
            <ul
              className="text-sm"
              style={{ color: "#1c2857", margin: "0 0 16px", paddingLeft: 18 }}
            >
              <li>4,99 € par mois TTC</li>
              <li>sans engagement</li>
              <li>résiliable à tout moment, depuis cette page</li>
            </ul>
            {stripeReady ? (
              <form action="/api/premium/checkout" method="post">
                <button
                  type="submit"
                  className="text-sm font-bold"
                  style={{
                    border: "none",
                    borderRadius: 14,
                    padding: "12px 18px",
                    background: "#6b4d91",
                    color: "#fff",
                    cursor: "pointer",
                  }}
                >
                  Passer Premium
                </button>
              </form>
            ) : (
              <p className="text-sm" style={{ color: "#64748b" }}>
                L&apos;abonnement n&apos;est pas encore ouvert. Reviens un peu plus tard.
              </p>
            )}
          </section>
        )}

        {showSchoolOffer && !schoolPremium ? (
          <section
            style={{
              padding: "16px 18px",
              borderRadius: 16,
              background: "rgba(255,255,255,0.75)",
              border: "1px solid rgba(134,98,175,0.2)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <p className="text-sm font-bold" style={{ color: "#1c2857", margin: 0 }}>
              Vous êtes plusieurs maîtresses dans la même école ?
            </p>
            <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
              L&apos;offre École permet de gérer les sièges de toute l&apos;équipe sur une seule
              facture et d&apos;inviter tes collègues par e-mail ou par lien.
            </p>
            <div>
              <Link
                href="/teacher/ecole"
                className="text-sm font-bold"
                style={{ color: "#6b4d91" }}
              >
                Découvrir et gérer l&apos;offre École
              </Link>
            </div>
          </section>
        ) : null}

        <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
          <Link href="/teacher" style={{ color: "#6b4d91", fontWeight: 700 }}>
            Retour à mon atelier
          </Link>
        </p>
      </div>
    </main>
  );
}
