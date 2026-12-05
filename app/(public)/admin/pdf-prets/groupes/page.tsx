"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";

import { AdminGate } from "@/components/admin/admin-gate";
import {
  adminHintStyle,
  adminInputStyle,
  adminLabelStyle,
  adminPrimaryButton,
} from "@/components/admin/admin-styles";
import {
  buildVariants,
  variantsBadge,
  type ReadyPdfPackGroup,
} from "@/lib/packs/ready-pdf-pack-groups";

// Liste des groupes de niveaux et création d'un nouveau groupe.
function GroupsList() {
  const router = useRouter();
  const [groups, setGroups] = useState<ReadyPdfPackGroup[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/pdf-prets/groupes", { cache: "no-store" });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setError(data?.error ?? "Chargement impossible.");
      return;
    }
    setGroups(data.groups);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      const res = await fetch("/api/admin/pdf-prets/groupes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: form.get("title") ?? "", slug: form.get("slug") ?? "" }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? "Création impossible.");
        return;
      }
      router.push(`/admin/pdf-prets/groupes/${data.group.id}`);
    } catch {
      setError("Création impossible.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ maxWidth: "760px" }}>
      <p style={{ margin: "0 0 8px" }}>
        <Link href="/admin/pdf-prets" style={{ color: "#6b4d91", fontSize: "14px" }}>
          ‹ PDF prêts à imprimer
        </Link>
      </p>
      <h1 style={{ fontSize: "22px", fontWeight: 700, color: "#1c2857", margin: 0 }}>
        Groupes de niveaux
      </h1>
      <p style={{ color: "#64748b", fontSize: "14px", margin: "8px 0 24px" }}>
        Un groupe réunit le même thème à plusieurs niveaux (par exemple PS, MS et GS). Dans la
        boutique, le groupe a une seule carte et une seule fiche, avec une vignette par niveau.
        Supprimer un groupe ne supprime aucun pack.
      </p>

      {error ? (
        <p role="alert" style={{ color: "#c0392b", fontSize: "14px" }}>
          {error}
        </p>
      ) : null}

      <ul
        style={{ listStyle: "none", padding: 0, margin: "0 0 28px", display: "grid", gap: "10px" }}
      >
        {groups === null && !error ? <li style={{ color: "#94a3b8" }}>Chargement…</li> : null}
        {groups?.length === 0 ? (
          <li style={{ color: "#64748b" }}>Aucun groupe pour le moment.</li>
        ) : null}
        {groups?.map((group) => {
          const badge = variantsBadge(buildVariants(group.packs));
          return (
            <li
              key={group.id}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                flexWrap: "wrap",
                padding: "12px 14px",
                background: "#fff",
                borderRadius: "14px",
                border: "1px solid rgba(134,98,175,0.12)",
              }}
            >
              <div>
                <div style={{ fontWeight: 700, color: "#1c2857" }}>{group.title}</div>
                <div style={{ fontSize: "13px", color: "#64748b" }}>
                  {group.packs.length === 0
                    ? "Aucun pack dans ce groupe"
                    : `${group.packs.length} pack(s)${badge ? ` : ${badge}` : ""}`}
                </div>
              </div>
              <Link
                href={`/admin/pdf-prets/groupes/${group.id}`}
                style={{
                  padding: "6px 12px",
                  borderRadius: "8px",
                  border: "1px solid rgba(134,98,175,0.25)",
                  color: "#6b4d91",
                  fontSize: "13px",
                  textDecoration: "none",
                }}
              >
                Modifier
              </Link>
            </li>
          );
        })}
      </ul>

      <form
        onSubmit={onCreate}
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "14px",
          padding: "16px",
          background: "#fff",
          borderRadius: "14px",
          border: "1px solid rgba(134,98,175,0.18)",
        }}
      >
        <h2 style={{ fontSize: "17px", fontWeight: 700, color: "#1c2857", margin: 0 }}>
          Nouveau groupe
        </h2>
        <label style={adminLabelStyle}>
          Nom du groupe (titre de la fiche en boutique)
          <input
            name="title"
            required
            maxLength={160}
            placeholder="Flocons et bonhomme de neige"
            style={adminInputStyle}
          />
        </label>
        <label style={adminLabelStyle}>
          Identifiant dans l&apos;adresse (facultatif)
          <span style={adminHintStyle}>
            Minuscules, chiffres et tirets. Rempli à partir du nom si vide.
          </span>
          <input name="slug" maxLength={120} style={adminInputStyle} />
        </label>
        <div>
          <button type="submit" disabled={saving} style={adminPrimaryButton}>
            {saving ? "Création…" : "Créer le groupe"}
          </button>
        </div>
        <p style={{ ...adminHintStyle, margin: 0 }}>
          Étape suivante : choisir les packs du groupe et le nom de chaque niveau.
        </p>
      </form>
    </div>
  );
}

export default function AdminReadyPdfPackGroupsPage() {
  return (
    <AdminGate>
      <GroupsList />
    </AdminGate>
  );
}
