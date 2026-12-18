import Link from "next/link";

import { GrantForm, RevokeGrantButton, StripeLiveCheck } from "@/components/admin/grant-actions";
import { TeacherBadgeActions } from "@/components/admin/teacher-badge-actions";
import {
  adminCard,
  adminTable,
  AdminForbidden,
  AdminTitle,
  euros,
  frDate,
  StripeId,
  td,
  th,
} from "@/components/admin/admin-ui";
import { getAdminPageSession } from "@/lib/admin/admin-session";
import { getClientDetail, roleLabel } from "@/lib/admin/client-store";
import { parseUserId } from "@/lib/admin/grant-store";
import { grantStatusLabel } from "@/lib/admin/grants";
import { stripeStatusLabel } from "@/lib/admin/stripe-links";
import { listCustomerInvoices } from "@/lib/payments/stripe";
import { formatByteSize, resolveUploadQuotaBytes } from "@/lib/upload-quota";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ userId: string }> };

const h2: React.CSSProperties = {
  fontSize: "16px",
  fontWeight: 700,
  color: "#1c2857",
  margin: "0 0 10px",
};
const section: React.CSSProperties = { ...adminCard, marginBottom: "16px" };
const dl: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(150px, max-content) 1fr",
  gap: "6px 16px",
  fontSize: "14px",
  margin: 0,
};
const dt: React.CSSProperties = { color: "#64748b", fontWeight: 700 };

function methodLabel(method: string) {
  if (method === "academic_email") return "e-mail académique";
  if (method === "school_proof") return "justificatif d'école";
  if (method === "sponsorship") return "parrainage";
  return method;
}

const ACTIONS: Record<string, string> = {
  grant_premium: "Premium offert",
  grant_pack: "Pack offert",
  revoke_grant: "Accès retiré",
};

export default async function AdminClientPage({ params }: PageProps) {
  const session = await getAdminPageSession();
  if (!session) return <AdminForbidden />;
  const { userId: raw } = await params;
  const userId = parseUserId(raw);
  const detail = userId ? await getClientDetail(userId) : null;
  if (!detail) {
    return (
      <div>
        <AdminTitle title="Compte introuvable" />
        <Link href="/admin/clients">Retour aux clients</Link>
      </div>
    );
  }
  const { user } = detail;
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || "Sans nom";
  const invoices = user.stripeCustomerId ? await listCustomerInvoices(user.stripeCustomerId) : null;
  const now = new Date();
  const totalSpent = detail.purchases.reduce((sum, row) => sum + row.amountCents, 0);

  return (
    <div>
      <p style={{ margin: "0 0 8px", fontSize: "13px" }}>
        <Link href="/admin/clients" style={{ color: "#6b4d91" }}>
          Clients
        </Link>{" "}
        / {name}
      </p>
      <AdminTitle title={name} intro={`${roleLabel(user.role)}, compte n° ${user.id.toString()}`} />

      <div style={section}>
        <h2 style={h2}>Informations</h2>
        <dl style={dl}>
          <dt style={dt}>E-mail</dt>
          <dd style={{ margin: 0 }}>
            {user.email} {user.emailVerifiedAt ? "(confirmée)" : "(non confirmée)"}
          </dd>
          <dt style={dt}>Rôle</dt>
          <dd style={{ margin: 0 }}>{roleLabel(user.role)}</dd>
          <dt style={dt}>Créé le</dt>
          <dd style={{ margin: 0 }}>{frDate(user.createdAt, true)}</dd>
          <dt style={dt}>Dernière modification</dt>
          <dd style={{ margin: 0 }}>{frDate(user.updatedAt, true)}</dd>
          {user.role === "teacher" ? (
            <>
              <dt style={dt}>Maîtresse vérifiée</dt>
              <dd style={{ margin: 0 }}>
                {user.verifiedAt
                  ? `Oui, le ${frDate(user.verifiedAt)}${user.verificationMethod ? ` (${user.verificationMethod})` : ""}`
                  : "Non"}
              </dd>
            </>
          ) : null}
          <dt style={dt}>Espace de fichiers</dt>
          <dd style={{ margin: 0 }}>
            {formatByteSize(resolveUploadQuotaBytes(user.uploadQuotaBytes))} de base
          </dd>
          <dt style={dt}>Activité</dt>
          <dd style={{ margin: 0 }}>
            {user._count.classrooms} classe(s), {user._count.studentProfiles} profil(s)
            d&apos;élève, {user._count.lexiconPacks} pack(s) créé(s), {user._count.ficheCreations}{" "}
            fiche(s), {user._count.forumTopics + user._count.forumComments} message(s) au forum
            {user.forumBanned ? ", bannie du forum" : ""}
          </dd>
          {user.adminNote ? (
            <>
              <dt style={dt}>Note admin</dt>
              <dd style={{ margin: 0, whiteSpace: "pre-wrap" }}>{user.adminNote}</dd>
            </>
          ) : null}
        </dl>
      </div>

      {user.role === "teacher" ? (
        <div style={section}>
          <h2 style={h2}>Badge Enseignant vérifié</h2>
          <p style={{ fontSize: "14px", margin: "0 0 12px", color: "#64748b" }}>
            {user.verifiedAt
              ? `Ce compte a le badge depuis le ${frDate(user.verifiedAt)}${
                  user.verificationMethod
                    ? ` (${methodLabel(user.verificationMethod)})`
                    : " (validé par l'administration)"
                }.`
              : "Ce compte n'a pas le badge."}
          </p>
          <TeacherBadgeActions userId={user.id.toString()} verified={Boolean(user.verifiedAt)} />
        </div>
      ) : null}

      <div style={section}>
        <h2 style={h2}>Abonnement Premium et identifiants Stripe</h2>
        <dl style={dl}>
          <dt style={dt}>Premium</dt>
          <dd style={{ margin: 0 }}>
            {detail.premium ? "Oui (payé)" : "Non"}, statut Stripe :{" "}
            {stripeStatusLabel(user.premiumStatus)}
            {user.premiumCurrentPeriodEnd
              ? `, période jusqu'au ${frDate(user.premiumCurrentPeriodEnd)}`
              : ""}
          </dd>
          <dt style={dt}>Client Stripe</dt>
          <dd style={{ margin: 0 }}>
            <StripeId id={user.stripeCustomerId} />{" "}
            {user.stripeCustomerId ? <StripeLiveCheck id={user.stripeCustomerId} /> : null}
          </dd>
          <dt style={dt}>Abonnement Stripe</dt>
          <dd style={{ margin: 0 }}>
            <StripeId id={user.stripeSubscriptionId} />{" "}
            {user.stripeSubscriptionId ? <StripeLiveCheck id={user.stripeSubscriptionId} /> : null}
          </dd>
        </dl>
      </div>

      <div style={section}>
        <h2 style={h2}>Factures Stripe</h2>
        {!user.stripeCustomerId ? (
          <p style={{ fontSize: "14px", margin: 0, color: "#64748b" }}>
            Pas de client Stripe : aucune facture d&apos;abonnement.
          </p>
        ) : invoices && invoices.ok ? (
          invoices.data.length === 0 ? (
            <p style={{ fontSize: "14px", margin: 0, color: "#64748b" }}>Aucune facture.</p>
          ) : (
            <table style={adminTable}>
              <thead>
                <tr>
                  <th style={th}>Date</th>
                  <th style={th}>Numéro</th>
                  <th style={th}>Montant</th>
                  <th style={th}>Statut</th>
                  <th style={th}>Identifiant</th>
                  <th style={th}>Facture</th>
                </tr>
              </thead>
              <tbody>
                {invoices.data.map((invoice) => (
                  <tr key={invoice.id}>
                    <td style={td}>{frDate(invoice.createdAt)}</td>
                    <td style={td}>{invoice.number ?? ""}</td>
                    <td style={td}>{euros(invoice.amountCents)}</td>
                    <td style={td}>{stripeStatusLabel(invoice.status)}</td>
                    <td style={td}>
                      <StripeId id={invoice.id} />
                    </td>
                    <td style={td}>
                      {invoice.hostedUrl ? (
                        <a href={invoice.hostedUrl} target="_blank" rel="noopener noreferrer">
                          Voir
                        </a>
                      ) : null}{" "}
                      {invoice.pdfUrl ? (
                        <a href={invoice.pdfUrl} target="_blank" rel="noopener noreferrer">
                          PDF
                        </a>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : (
          <p style={{ fontSize: "14px", margin: 0, color: "#64748b" }}>
            {invoices?.ok === false && invoices.reason === "permission"
              ? "La clé Stripe n'a pas la permission de lire les factures (Invoices : lecture). Les factures restent visibles avec le lien Stripe du client ci-dessus."
              : "Les factures ne peuvent pas être lues pour le moment. Elles restent visibles avec le lien Stripe du client ci-dessus."}
          </p>
        )}
      </div>

      <div style={section}>
        <h2 style={h2}>
          Packs achetés ({detail.purchases.length}, {euros(totalSpent)})
        </h2>
        {detail.purchases.length === 0 ? (
          <p style={{ fontSize: "14px", margin: 0, color: "#64748b" }}>Aucun achat.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={adminTable}>
              <thead>
                <tr>
                  <th style={th}>Date</th>
                  <th style={th}>Achat</th>
                  <th style={th}>Montant</th>
                  <th style={th}>Paiement Stripe</th>
                  <th style={th}>Rattachement</th>
                </tr>
              </thead>
              <tbody>
                {detail.purchases.map((purchase) => (
                  <tr key={purchase.id.toString()}>
                    <td style={td}>{frDate(purchase.createdAt, true)}</td>
                    <td style={td}>
                      {purchase.pack
                        ? `${purchase.pack.title} (${purchase.pack.level})`
                        : `Lot ${purchase.bundleGroup?.title ?? ""} : ${purchase.items
                            .map((item) => `${item.pack.title} (${item.pack.level})`)
                            .join(", ")}`}
                    </td>
                    <td style={td}>{euros(purchase.amountCents)}</td>
                    <td style={td}>
                      <StripeId id={purchase.stripeSessionId} />
                      <div>
                        <StripeLiveCheck id={purchase.stripeSessionId} />
                      </div>
                    </td>
                    <td style={td}>
                      {purchase.userId ? "Compte" : `Sans compte (${purchase.email})`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div style={section}>
        <h2 style={h2}>Accès offerts</h2>
        {detail.grants.length === 0 ? (
          <p style={{ fontSize: "14px", margin: "0 0 12px", color: "#64748b" }}>
            Aucun accès offert.
          </p>
        ) : (
          <div style={{ overflowX: "auto", marginBottom: "16px" }}>
            <table style={adminTable}>
              <thead>
                <tr>
                  <th style={th}>Offert le</th>
                  <th style={th}>Quoi</th>
                  <th style={th}>Jusqu&apos;au</th>
                  <th style={th}>Raison</th>
                  <th style={th}>Statut</th>
                  <th style={th}></th>
                </tr>
              </thead>
              <tbody>
                {detail.grants.map((grant) => {
                  const what =
                    grant.kind === "premium"
                      ? "Premium"
                      : `Pack ${detail.grantPackNames.get(String(grant.packId)) ?? "(supprimé)"}`;
                  const status = grantStatusLabel(grant, now);
                  return (
                    <tr key={grant.id.toString()}>
                      <td style={td}>{frDate(grant.createdAt, true)}</td>
                      <td style={td}>{what}</td>
                      <td style={td}>
                        {grant.expiresAt ? frDate(grant.expiresAt) : "Sans limite"}
                      </td>
                      <td style={td}>
                        {grant.reason}
                        {grant.revokeReason ? (
                          <div style={{ color: "#64748b" }}>Retrait : {grant.revokeReason}</div>
                        ) : null}
                      </td>
                      <td style={td}>{status}</td>
                      <td style={td}>
                        {status === "Actif" ? (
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
        {user.role === "admin" ? (
          <p style={{ fontSize: "14px", margin: 0, color: "#64748b" }}>
            Un compte admin a déjà tous les accès.
          </p>
        ) : (
          <GrantForm
            userId={user.id.toString()}
            email={user.email}
            packs={detail.packs.map((pack) => ({
              id: pack.id.toString(),
              label: `${pack.title} (${pack.level})${pack.visible ? "" : ", masqué"}`,
            }))}
          />
        )}
      </div>

      <div style={section}>
        <h2 style={h2}>Journal admin pour ce compte</h2>
        {detail.audit.length === 0 ? (
          <p style={{ fontSize: "14px", margin: 0, color: "#64748b" }}>Rien pour le moment.</p>
        ) : (
          <table style={adminTable}>
            <thead>
              <tr>
                <th style={th}>Quand</th>
                <th style={th}>Qui</th>
                <th style={th}>Quoi</th>
              </tr>
            </thead>
            <tbody>
              {detail.audit.map((entry) => (
                <tr key={entry.id.toString()}>
                  <td style={td}>{frDate(entry.createdAt, true)}</td>
                  <td style={td}>{entry.actorEmail}</td>
                  <td style={td}>{ACTIONS[entry.action] ?? entry.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
