import Link from "next/link";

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
import {
  listClients,
  parseClientFilter,
  parseRoleFilter,
  roleLabel,
} from "@/lib/admin/client-store";
import { stripeStatusLabel } from "@/lib/admin/stripe-links";

export const dynamic = "force-dynamic";

type PageProps = {
  searchParams: Promise<{ q?: string; role?: string; filtre?: string; page?: string }>;
};

const input: React.CSSProperties = {
  padding: "8px 10px",
  borderRadius: "10px",
  border: "1px solid #cbd5e1",
  fontSize: "14px",
};

export default async function AdminClientsPage({ searchParams }: PageProps) {
  const session = await getAdminPageSession();
  if (!session) return <AdminForbidden />;
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 120) : "";
  const role = parseRoleFilter(params.role);
  const filter = parseClientFilter(params.filtre);
  const page = Number.parseInt(params.page ?? "1", 10) || 1;
  const result = await listClients({ q, role, filter, page });

  const pageLink = (n: number) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (role) query.set("role", role);
    if (filter !== "tous") query.set("filtre", filter);
    query.set("page", String(n));
    return `/admin/clients?${query.toString()}`;
  };

  return (
    <div>
      <AdminTitle
        title="Clients"
        intro="Recherche par e-mail, nom, numéro de compte ou identifiant Stripe (cus_, sub_)."
      />
      <form
        method="get"
        style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "16px" }}
      >
        <input
          name="q"
          defaultValue={q}
          placeholder="Rechercher..."
          style={{ ...input, minWidth: 240 }}
        />
        <select name="role" defaultValue={role ?? ""} style={input}>
          <option value="">Tous les rôles</option>
          <option value="teacher">Maîtresses</option>
          <option value="parent">Parents</option>
          <option value="admin">Admins</option>
        </select>
        <select name="filtre" defaultValue={filter} style={input}>
          <option value="tous">Tous</option>
          <option value="abonnes">Abonnés Premium</option>
          <option value="acheteurs">Ont acheté un pack</option>
          <option value="offerts">Ont un accès offert</option>
        </select>
        <button
          type="submit"
          style={{
            ...input,
            background: "#6b4d91",
            color: "#fff",
            border: "none",
            fontWeight: 700,
          }}
        >
          Filtrer
        </button>
      </form>

      <div style={adminCard}>
        <p style={{ fontSize: "13px", color: "#64748b", margin: "0 0 10px" }}>
          {result.total} compte{result.total > 1 ? "s" : ""}
        </p>
        <div style={{ overflowX: "auto" }}>
          <table style={adminTable}>
            <thead>
              <tr>
                <th style={th}>Compte</th>
                <th style={th}>Rôle</th>
                <th style={th}>Créé le</th>
                <th style={th}>Premium</th>
                <th style={th}>Achats</th>
                <th style={th}>Offert</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => (
                <tr key={row.id.toString()}>
                  <td style={td}>
                    <Link
                      href={`/admin/clients/${row.id.toString()}`}
                      style={{ color: "#1c2857", fontWeight: 700 }}
                    >
                      {[row.firstName, row.lastName].filter(Boolean).join(" ") || "Sans nom"}
                    </Link>
                    <div style={{ color: "#64748b" }}>{row.email}</div>
                  </td>
                  <td style={td}>{roleLabel(row.role)}</td>
                  <td style={td}>{frDate(row.createdAt)}</td>
                  <td style={td}>
                    {row.premium ? "Oui" : "Non"}
                    {row.premiumStatus !== "inactive" ? (
                      <div style={{ color: "#64748b" }}>{stripeStatusLabel(row.premiumStatus)}</div>
                    ) : null}
                  </td>
                  <td style={td}>{row.purchases}</td>
                  <td style={td}>
                    {[
                      row.offeredPremium ? "Premium" : "",
                      row.offeredPacks ? `${row.offeredPacks} pack(s)` : "",
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {result.pages > 1 ? (
          <div style={{ display: "flex", gap: "12px", marginTop: "12px", fontSize: "14px" }}>
            {result.page > 1 ? <Link href={pageLink(result.page - 1)}>Page précédente</Link> : null}
            <span style={{ color: "#64748b" }}>
              Page {result.page} sur {result.pages}
            </span>
            {result.page < result.pages ? (
              <Link href={pageLink(result.page + 1)}>Page suivante</Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
