import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SchoolSubscriptionPanel } from "@/components/teacher/school-subscription-panel";
import { getServerSession } from "@/lib/auth/server-session";
import { canUseSchoolSubscription } from "@/lib/school/subscription";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Abonnement École",
  robots: { index: false, follow: false },
};

const MESSAGES: Record<string, string> = {
  merci:
    "Merci ! Ton abonnement École est en cours d'activation. Dès confirmation par Stripe (quelques secondes), tu pourras inviter tes collègues ci-dessous.",
  annule: "Le paiement a été annulé. Tu peux reprendre la création de ton groupe École quand tu veux.",
  erreur: "Impossible d'ouvrir la page de facturation pour le moment.",
  indisponible: "Le paiement Stripe n'est pas encore disponible.",
  "reserve-enseignants":
    "L'offre École est réservée aux comptes enseignants.",
};

type PageProps = { searchParams: Promise<{ abonnement?: string }> };

export default async function TeacherSchoolPage({ searchParams }: PageProps) {
  const session = await getServerSession();
  if (!session || !/^\d{1,19}$/.test(session.sub)) {
    redirect("/teacher/login?retour=/teacher/ecole");
  }

  if (!canUseSchoolSubscription(session.role)) {
    return (
      <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
        <div
          className="rounded-[24px] border border-white/60 shadow-card"
          style={{
            background:
              "radial-gradient(circle at 14% 10%,rgba(255,255,255,.55),transparent 32%),linear-gradient(150deg,rgba(249,253,255,.97),rgba(235,245,255,.97))",
            padding: "32px 28px",
            maxWidth: 640,
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857", margin: 0 }}>
            Offre École réservée aux enseignants
          </h1>
          <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
            L&apos;abonnement de groupe École est réservé aux comptes maîtresses et enseignants.
            Pour un compte parent, l&apos;abonnement individuel à 4,99 € TTC / mois reste
            disponible.
          </p>
          <p className="text-sm" style={{ margin: 0 }}>
            <Link href="/teacher/premium" style={{ color: "#6b4d91", fontWeight: 700 }}>
              Aller à mon abonnement Premium
            </Link>
          </p>
        </div>
      </main>
    );
  }

  const { abonnement } = await searchParams;
  const notice = (abonnement && MESSAGES[abonnement]) || undefined;

  return (
    <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
      <SchoolSubscriptionPanel initialNotice={notice} />
    </main>
  );
}
