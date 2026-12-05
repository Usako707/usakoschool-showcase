import type { Metadata } from "next";
import Link from "next/link";

import { SchoolJoinPanel } from "@/components/teacher/school-join-panel";
import { getServerSession } from "@/lib/auth/server-session";
import { getSchoolInvitationPreview } from "@/lib/school/store";
import { canUseSchoolSubscription } from "@/lib/school/subscription";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Rejoindre une école",
  robots: { index: false, follow: false },
};

type PageProps = { searchParams: Promise<{ token?: string; code?: string }> };

export default async function JoinSchoolPage({ searchParams }: PageProps) {
  const { token, code } = await searchParams;
  const cleanToken = token?.trim() || null;
  const cleanCode = code?.trim() || null;

  const [session, preview] = await Promise.all([
    getServerSession(),
    getSchoolInvitationPreview({ token: cleanToken, code: cleanCode }),
  ]);

  const query = cleanToken
    ? `token=${encodeURIComponent(cleanToken)}`
    : cleanCode
      ? `code=${encodeURIComponent(cleanCode)}`
      : "";
  const returnPath = query ? `/teacher/ecole/rejoindre?${query}` : "/teacher/ecole/rejoindre";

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
          gap: 16,
        }}
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#8662af" }}>
            Invitation École
          </p>
          <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857", marginTop: 4 }}>
            {preview ? `Rejoindre ${preview.schoolName}` : "Invitation introuvable"}
          </h1>
        </div>

        {!preview ? (
          <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
            Ce lien d&apos;invitation n&apos;est plus valable ou a déjà été utilisé. Demande un
            nouveau lien à la référente de ton école.
          </p>
        ) : !preview.schoolActive ? (
          <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
            L&apos;abonnement de {preview.schoolName} n&apos;est plus actif pour le moment.
          </p>
        ) : !preview.hasAvailableSeat ? (
          <p className="text-sm" style={{ color: "#b91c1c", margin: 0 }}>
            Tous les sièges de {preview.schoolName} ({preview.occupiedSeats}/{preview.seatCount})
            sont déjà occupés. Demande à {preview.ownerName} d&apos;ajouter un siège.
          </p>
        ) : !session ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <p className="text-sm" style={{ color: "#1c2857", margin: 0 }}>
              {preview.ownerName} t&apos;invite à rejoindre l&apos;abonnement École de{" "}
              <strong>{preview.schoolName}</strong> (accès Premium enseignant inclus).
              {preview.invitedEmail
                ? ` Connecte-toi ou crée ton compte enseignant avec l'adresse ${preview.invitedEmail}.`
                : " Connecte-toi ou crée un compte enseignant pour activer ton siège."}
            </p>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <Link
                href={`/teacher/login?retour=${encodeURIComponent(returnPath)}`}
                style={{
                  borderRadius: 14,
                  padding: "11px 18px",
                  background: "#6b4d91",
                  color: "#fff",
                  fontWeight: 700,
                  fontSize: 14,
                  textDecoration: "none",
                }}
              >
                Se connecter
              </Link>
              <Link
                href={
                  preview.invitedEmail
                    ? `/teacher/register?retour=${encodeURIComponent(returnPath)}&email=${encodeURIComponent(preview.invitedEmail)}`
                    : `/teacher/register?retour=${encodeURIComponent(returnPath)}`
                }
                style={{
                  borderRadius: 14,
                  padding: "11px 18px",
                  background: "#fff",
                  border: "1px solid rgba(107,77,145,0.3)",
                  color: "#6b4d91",
                  fontWeight: 700,
                  fontSize: 14,
                  textDecoration: "none",
                }}
              >
                Créer un compte enseignant
              </Link>
            </div>
          </div>
        ) : !canUseSchoolSubscription(session.role) ? (
          <p className="text-sm" style={{ color: "#b91c1c", margin: 0 }}>
            Tu es actuellement connecté avec un compte parent. L&apos;abonnement École est réservé
            aux comptes enseignants.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <p className="text-sm" style={{ color: "#1c2857", margin: 0 }}>
              {preview.ownerName} t&apos;invite à rejoindre <strong>{preview.schoolName}</strong>{" "}
              avec ton compte enseignant ({session.email}).
            </p>
            <SchoolJoinPanel
              schoolName={preview.schoolName}
              token={cleanToken}
              code={cleanCode}
            />
          </div>
        )}

        <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
          <Link href="/teacher" style={{ color: "#6b4d91", fontWeight: 700 }}>
            Retour à mon atelier
          </Link>
        </p>
      </div>
    </main>
  );
}
