import Link from "next/link";

import {
  adminCard,
  adminTable,
  AdminForbidden,
  AdminTitle,
  euros,
  StatCard,
  td,
  th,
} from "@/components/admin/admin-ui";
import { getAdminPageSession } from "@/lib/admin/admin-session";
import { loadAdminStats } from "@/lib/admin/stats";

export const dynamic = "force-dynamic";

const grid: React.CSSProperties = {
  display: "grid",
  gap: "12px",
  gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))",
  marginBottom: "24px",
};

const h2: React.CSSProperties = {
  fontSize: "16px",
  fontWeight: 700,
  color: "#1c2857",
  margin: "0 0 10px",
};

/** Noms lisibles des outils de l'atelier, pour le tableau des fiches. */
const TOOL_LABELS: Record<string, string> = {
  lecture: "Lecture CP",
  maths_cp: "Maths CP",
  vocabulaire: "Vocabulaire",
  gommettes: "Gommettes",
  progres: "Progrès",
  inconnu: "Non identifié",
};

function toolLabel(tool: string): string {
  return TOOL_LABELS[tool] ?? tool;
}

function percent(part: number, total: number): string {
  if (total === 0) return "0 %";
  return `${Math.round((part / total) * 100)} %`;
}

export default async function AdminDashboardPage() {
  const session = await getAdminPageSession();
  if (!session) return <AdminForbidden />;
  const stats = await loadAdminStats();
  const { users, premium, packs, fiches } = stats;
  const clients = users.teachers + users.parents;

  return (
    <div>
      <AdminTitle
        title="Tableau de bord"
        intro="Les chiffres du site, calculés à l'ouverture de la page."
      />

      <h2 style={h2}>Utilisateurs</h2>
      <div style={grid}>
        <StatCard
          label="Comptes"
          value={String(users.total)}
          hint={`${users.new30} nouveaux sur 30 jours`}
        />
        <StatCard
          label="Maîtresses"
          value={String(users.teachers)}
          hint={percent(users.teachers, clients)}
        />
        <StatCard
          label="Parents"
          value={String(users.parents)}
          hint={percent(users.parents, clients)}
        />
        <StatCard label="Admins" value={String(users.admins)} />
      </div>

      <h2 style={h2}>Premium</h2>
      <div style={grid}>
        <StatCard
          label="Abonnés payants"
          value={String(premium.paying)}
          hint={`${premium.payingTeachers} maîtresses, ${premium.payingParents} parents`}
        />
        <StatCard
          label="Revenu mensuel estimé"
          value={euros(premium.monthlyCents)}
          hint="TTC, abonnés payants x 4,99 €"
        />
        <StatCard label="Paiement en retard" value={String(premium.pastDue)} />
        <StatCard label="Résiliés (fin de période)" value={String(premium.cancelingAtPeriodEnd)} />
        <StatCard label="Premium offerts" value={String(premium.offered)} />
      </div>

      <h2 style={h2}>Packs</h2>
      <div style={grid}>
        <StatCard
          label="Packs en ligne"
          value={String(packs.online)}
          hint={`${packs.hidden} masqués`}
        />
        <StatCard
          label="Achats de packs"
          value={String(packs.purchases)}
          hint={`${packs.purchases30} sur 30 jours`}
        />
        <StatCard
          label="Chiffre d'affaires packs"
          value={euros(packs.revenueCents)}
          hint={`${euros(packs.revenue30Cents)} sur 30 jours`}
        />
        <StatCard label="Packs offerts" value={String(packs.gifted)} />
      </div>

      <div style={adminCard}>
        <h2 style={h2}>Ventes par pack</h2>
        <p style={{ fontSize: "12px", color: "#64748b", margin: "0 0 10px" }}>
          Classés du plus vendu au moins vendu. « Dans un lot » compte les achats du lot de tous les
          niveaux ; leur montant est compté sur le lot, pas sur le pack.
        </p>
        <div style={{ overflowX: "auto" }}>
          <table style={adminTable}>
            <thead>
              <tr>
                <th style={th}>Pack</th>
                <th style={th}>Statut</th>
                <th style={th}>Prix</th>
                <th style={th}>Vendu seul</th>
                <th style={th}>Dans un lot</th>
                <th style={th}>Montant (seul)</th>
                <th style={th}>Offert</th>
              </tr>
            </thead>
            <tbody>
              {stats.packStats.map((pack) => (
                <tr key={pack.id}>
                  <td style={td}>
                    <Link href={`/admin/pdf-prets/${pack.id}`} style={{ color: "#1c2857" }}>
                      {pack.title}
                    </Link>{" "}
                    <span style={{ color: "#64748b" }}>({pack.level})</span>
                  </td>
                  <td style={td}>{pack.visible ? "En ligne" : "Masqué"}</td>
                  <td style={td}>{pack.priceCents ? euros(pack.priceCents) : "Gratuit"}</td>
                  <td style={td}>{pack.soldAlone}</td>
                  <td style={td}>{pack.soldInBundle}</td>
                  <td style={td}>{euros(pack.revenueCents)}</td>
                  <td style={td}>{pack.gifted}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <h2 style={h2}>Fiches de l&apos;atelier</h2>
      <div style={grid}>
        <StatCard
          label="Fiches exportées"
          value={String(fiches.total)}
          hint={`${fiches.total30} sur 30 jours`}
        />
        <StatCard
          label="Par les maîtresses"
          value={String(fiches.byTeachers)}
          hint={percent(fiches.byTeachers, fiches.total)}
        />
        <StatCard
          label="Par les parents"
          value={String(fiches.byParents)}
          hint={percent(fiches.byParents, fiches.total)}
        />
        <StatCard
          label="Corrigés"
          value={String(fiches.corrige)}
          hint={`${fiches.eleve} versions élève`}
        />
      </div>

      <div style={adminCard}>
        <h2 style={h2}>Fiches par outil</h2>
        <p style={{ fontSize: "12px", color: "#64748b", margin: "0 0 10px" }}>
          Comptées à l&apos;export en PDF, du plus utilisé au moins utilisé. Le comptage a démarré
          le 15 décembre 2026 : les exports antérieurs ne sont pas dans ces chiffres.
        </p>
        {stats.ficheStats.length === 0 ? (
          <p style={{ fontSize: "13px", color: "#64748b", margin: 0 }}>
            Aucune fiche exportée pour le moment.
          </p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={adminTable}>
              <thead>
                <tr>
                  <th style={th}>Outil</th>
                  <th style={th}>Exports</th>
                  <th style={th}>Sur 30 jours</th>
                  <th style={th}>Part</th>
                </tr>
              </thead>
              <tbody>
                {stats.ficheStats.map((fiche) => (
                  <tr key={fiche.tool}>
                    <td style={td}>{toolLabel(fiche.tool)}</td>
                    <td style={td}>{fiche.total}</td>
                    <td style={td}>{fiche.total30}</td>
                    <td style={td}>{percent(fiche.total, fiches.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
