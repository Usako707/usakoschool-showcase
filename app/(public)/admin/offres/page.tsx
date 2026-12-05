import Link from "next/link";

import { RevokeGrantButton } from "@/components/admin/grant-actions";
import {
  adminCard,
  adminTable,
  AdminForbidden,
  AdminTitle,
  frDate,
  td,
  th,
} from "@/components/admin/admin-ui";
import { getAdminPageSession } from "@/lib/admin/admin-session";
import { listGrantsAndAudit, roleLabel } from "@/lib/admin/client-store";
import { grantStatusLabel } from "@/lib/admin/grants";

export const dynamic = "force-dynamic";

const h2: React.CSSProperties = {
  fontSize: "16px",
  fontWeight: 700,
  color: "#1c2857",
  margin: "0 0 10px",
};

const ACTIONS: Record<string, string> = {
  grant_premium: "Premium offert",
  grant_pack: "Pack offert",
  revoke_grant: "Accès retiré",
};

function detailText(details: unknown): string {
  if (!details || typeof details !== "object") return "";
  const d = details as Record<string, unknown>;
  return [
    typeof d.packTitle === "string" ? d.packTitle : "",
    typeof d.expiresAt === "string" ? `jusqu'au ${frDate(d.expiresAt)}` : "",
    typeof d.reason === "string" ? `raison : ${d.reason}` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

export default async function AdminOffersPage() {
  const session = await getAdminPageSession();
  if (!session) return <AdminForbidden />;
  const data = await listGrantsAndAudit();
  const now = new Date();

  return (
    <div>
      <AdminTitle
        title="Offres et cadeaux"
        intro="Premium et packs offerts sans paiement. Pour offrir, ouvre la fiche du compte dans Clients."
      />

      <div style={{ ...adminCard, marginBottom: "16px" }}>
        <h2 style={h2}>Accès offerts</h2>
        {data.grants.length === 0 ? (
          <p style={{ fontSize: "14px", margin: 0, color: "#64748b" }}>
            Aucun accès offert pour le moment.
          </p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={adminTable}>
              <thead>
                <tr>
                  <th style={th}>Offert le</th>
                  <th style={th}>Compte</th>
                  <th style={th}>Quoi</th>
                  <th style={th}>Jusqu&apos;au</th>
                  <th style={th}>Raison</th>
                  <th style={th}>Statut</th>
                  <th style={th}></th>
                </tr>
              </thead>
              <tbody>
                {data.grants.map((grant) => {
                  const user = data.users.get(grant.userId.toString());
                  const what =
                    grant.kind === "premium"
                      ? "Premium"
                      : `Pack ${data.packs.get(String(grant.packId)) ?? "(supprimé)"}`;
                  const status = grantStatusLabel(grant, now);
                  return (
                    <tr key={grant.id.toString()}>
                      <td style={td}>{frDate(grant.createdAt, true)}</td>
                      <td style={td}>
                        {user ? (
                          <Link
                            href={`/admin/clients/${user.id.toString()}`}
                            style={{ color: "#1c2857" }}
                          >
                            {user.email}
                          </Link>
                        ) : (
                          "Compte supprimé"
                        )}
                        {user ? (
                          <div style={{ color: "#64748b" }}>{roleLabel(user.role)}</div>
                        ) : null}
                      </td>
                      <td style={td}>{what}</td>
                      <td style={td}>
                        {grant.expiresAt ? frDate(grant.expiresAt) : "Sans limite"}
                      </td>
                      <td style={td}>{grant.reason}</td>
                      <td style={td}>{status}</td>
                      <td style={td}>
                        {status === "Actif" && user ? (
                          <RevokeGrantButton grantId={grant.id.toString()} label={what} />
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div style={adminCard}>
        <h2 style={h2}>Journal d&apos;audit</h2>
        <p style={{ fontSize: "12px", color: "#64748b", margin: "0 0 10px" }}>
          Qui a fait quoi, quand et pour qui. Les 100 dernières actions, jamais effacées par le
          site.
        </p>
        {data.audit.length === 0 ? (
          <p style={{ fontSize: "14px", margin: 0, color: "#64748b" }}>Rien pour le moment.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={adminTable}>
              <thead>
                <tr>
                  <th style={th}>Quand</th>
                  <th style={th}>Qui</th>
                  <th style={th}>Action</th>
                  <th style={th}>Pour qui</th>
                  <th style={th}>Détails</th>
                </tr>
              </thead>
              <tbody>
                {data.audit.map((entry) => (
                  <tr key={entry.id.toString()}>
                    <td style={td}>{frDate(entry.createdAt, true)}</td>
                    <td style={td}>{entry.actorEmail}</td>
                    <td style={td}>{ACTIONS[entry.action] ?? entry.action}</td>
                    <td style={td}>
                      {entry.targetUserId ? (
                        <Link
                          href={`/admin/clients/${entry.targetUserId.toString()}`}
                          style={{ color: "#1c2857" }}
                        >
                          {entry.targetEmail ?? entry.targetUserId.toString()}
                        </Link>
                      ) : (
                        (entry.targetEmail ?? "")
                      )}
                    </td>
                    <td style={td}>{detailText(entry.details)}</td>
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
