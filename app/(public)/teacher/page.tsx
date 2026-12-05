import Link from "next/link";
import { redirect } from "next/navigation";

import { AtelierBlocks } from "@/components/atelier/atelier-blocks";
import { getServerSession } from "@/lib/auth/server-session";

export const dynamic = "force-dynamic";

// Porte d'entrée de Mon atelier : connexion si besoin, sinon les 3 blocs de l'accueil.
export default async function TeacherHomePage() {
  const session = await getServerSession().catch(() => null);
  if (!session) redirect("/teacher/login");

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
          gap: 28,
        }}
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#8662af" }}>
            Mon atelier
          </p>
          <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857", marginTop: 4 }}>
            Que veux-tu préparer aujourd&apos;hui ?
          </h1>
          <p className="text-sm" style={{ color: "#64748b", marginTop: 6 }}>
            Tes fiches, tes jeux et les documents de ta classe, au même endroit. Tes fichiers et tes
            envois sont dans{" "}
            <Link href="/teacher/resources" className="font-bold" style={{ color: "#6b4d91" }}>
              Mes documents
            </Link>
            .
          </p>
        </div>

        <AtelierBlocks />
      </div>
    </main>
  );
}
