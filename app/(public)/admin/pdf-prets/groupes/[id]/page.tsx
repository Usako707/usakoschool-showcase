"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { AdminGate } from "@/components/admin/admin-gate";
import {
  adminHintStyle,
  adminInputStyle,
  adminLabelStyle,
  adminPrimaryButton,
  adminSmallButton,
} from "@/components/admin/admin-styles";
import {
  bundleIncludedPacks,
  bundleLabel,
  bundleSavingFor,
  groupPageHref,
  levelLongLabel,
  MAX_GROUP_PACKS,
  parseBundlePriceInput,
  sumPackPrices,
  type ReadyPdfPackGroup,
} from "@/lib/packs/ready-pdf-pack-groups";
import { formatPackPrice, packPreviewUrls, type ReadyPdfPack } from "@/lib/packs/ready-pdf-packs";

type Member = { pack: ReadyPdfPack; variantLabel: string; bundle: boolean };

function defaultLabel(member: Member, levelCount: number): string {
  if (member.bundle) return levelCount > 1 ? `Les ${levelCount} niveaux` : "Tous les niveaux";
  return levelLongLabel(member.pack.level);
}

function move<T>(items: T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

// Modification d'un groupe : nom, identifiant, packs du groupe, nom et ordre des vignettes.
function EditGroup({ id }: { id: string }) {
  const router = useRouter();
  const [group, setGroup] = useState<ReadyPdfPackGroup | null>(null);
  const [allPacks, setAllPacks] = useState<ReadyPdfPack[]>([]);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [bundlePrice, setBundlePrice] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [toAdd, setToAdd] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [groupRes, packsRes] = await Promise.all([
      fetch(`/api/admin/pdf-prets/groupes/${id}`, { cache: "no-store" }),
      fetch("/api/admin/pdf-prets", { cache: "no-store" }),
    ]);
    const groupData = await groupRes.json().catch(() => null);
    const packsData = await packsRes.json().catch(() => null);
    if (!groupRes.ok) {
      setError(groupData?.error ?? "Groupe introuvable.");
      return;
    }
    const loaded: ReadyPdfPackGroup = groupData.group;
    setGroup(loaded);
    setTitle(loaded.title);
    setSlug(loaded.slug);
    setBundlePrice(
      loaded.bundlePriceCents === null
        ? ""
        : (loaded.bundlePriceCents / 100).toFixed(2).replace(".", ","),
    );
    setMembers(
      loaded.packs.map((pack) => ({
        pack,
        variantLabel: pack.variantLabel ?? "",
        bundle: pack.groupBundle,
      })),
    );
    setAllPacks(packsRes.ok && Array.isArray(packsData?.packs) ? packsData.packs : []);
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error && !group) {
    return (
      <p role="alert" style={{ color: "#c0392b" }}>
        {error}
      </p>
    );
  }
  if (!group) return <p style={{ color: "#94a3b8" }}>Chargement…</p>;

  const memberIds = new Set(members.map((member) => member.pack.id));
  // Packs sans groupe (ou déjà dans celui-ci puis retirés) : on peut les ajouter.
  const available = allPacks.filter(
    (pack) => !memberIds.has(pack.id) && (!pack.group || pack.group.id === group.id),
  );
  const levelCount = members.filter((member) => !member.bundle).length;
  // Lot de tous les niveaux : packs compris (visibles, avec prix et PDF), somme et économie.
  const bundlePacks = bundleIncludedPacks(
    members.map((member) => ({
      ...member.pack,
      groupBundle: member.bundle,
    })),
  );
  const parsedBundle = parseBundlePriceInput(bundlePrice);
  const bundleCents = parsedBundle.ok ? parsedBundle.cents : null;
  const separateTotal = sumPackPrices(bundlePacks);
  const bundleSaving = bundleSavingFor(bundleCents, bundlePacks);
  const hasLegacyBundle = members.some((member) => member.bundle);

  function update(index: number, patch: Partial<Member>) {
    setSaved(false);
    setMembers(members.map((member, i) => (i === index ? { ...member, ...patch } : member)));
  }

  function addPack() {
    const pack = available.find((item) => item.id === toAdd);
    if (!pack) return;
    setSaved(false);
    setMembers([...members, { pack, variantLabel: "", bundle: false }]);
    setToAdd("");
  }

  async function save() {
    setError(null);
    setSaved(false);
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/pdf-prets/groupes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          slug,
          bundlePrice,
          packs: members.map((member) => ({
            id: member.pack.id,
            variantLabel: member.variantLabel,
            bundle: member.bundle,
          })),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? "Enregistrement impossible.");
        return;
      }
      await load();
      setSaved(true);
    } catch {
      setError("Enregistrement impossible.");
    } finally {
      setSaving(false);
    }
  }

  async function removeGroup() {
    if (
      !window.confirm(
        `Supprimer le groupe « ${group?.title} » ? Ses packs ne sont pas supprimés : ils redeviennent des packs seuls dans la boutique.`,
      )
    )
      return;
    const res = await fetch(`/api/admin/pdf-prets/groupes/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setError(data?.error ?? "Suppression impossible.");
      return;
    }
    router.push("/admin/pdf-prets/groupes");
  }

  const hasVisible = members.some((member) => member.pack.visible);
  const showBundleTile = bundleCents !== null && bundlePacks.length >= 2;
  const tilesPreview = [
    ...members.filter((member) => !member.bundle),
    ...(showBundleTile ? [] : members.filter((member) => member.bundle)),
  ]
    .filter((member) => member.pack.visible)
    .map((member) => member.variantLabel.trim() || defaultLabel(member, levelCount))
    .concat(showBundleTile ? [bundleLabel(bundlePacks.length)] : [])
    .join(" · ");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "760px" }}>
      <p style={{ margin: 0 }}>
        <Link href="/admin/pdf-prets/groupes" style={{ color: "#6b4d91", fontSize: "14px" }}>
          ‹ Groupes de niveaux
        </Link>
      </p>
      <h1 style={{ fontSize: "22px", fontWeight: 700, color: "#1c2857", margin: 0 }}>
        Groupe « {group.title} »
      </h1>

      <label style={adminLabelStyle}>
        Nom du groupe (titre de la fiche en boutique)
        <input
          value={title}
          maxLength={160}
          onChange={(event) => {
            setSaved(false);
            setTitle(event.target.value);
          }}
          style={adminInputStyle}
        />
      </label>
      <label style={adminLabelStyle}>
        Identifiant dans l&apos;adresse
        <span style={adminHintStyle}>
          Minuscules, chiffres et tirets. Adresse de la fiche : /packs/pdf/{slug || "…"}
        </span>
        <input
          value={slug}
          maxLength={120}
          onChange={(event) => {
            setSaved(false);
            setSlug(event.target.value);
          }}
          style={adminInputStyle}
        />
      </label>

      <fieldset
        style={{ border: "1px solid rgba(134,98,175,0.18)", borderRadius: "12px", padding: "14px" }}
      >
        <legend style={{ fontWeight: 700, color: "#1c2857", fontSize: "14px" }}>
          Packs du groupe, dans l&apos;ordre des vignettes
        </legend>
        {members.length === 0 ? (
          <p style={{ fontSize: "13px", color: "#64748b", margin: "0 0 10px" }}>
            Aucun pack. Ajouter un pack existant ci-dessous.
          </p>
        ) : null}
        <ol style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "10px" }}>
          {members.map((member, index) => {
            const cover = packPreviewUrls(member.pack)[0];
            return (
              <li
                key={member.pack.id}
                style={{
                  display: "flex",
                  gap: "12px",
                  alignItems: "flex-start",
                  flexWrap: "wrap",
                  padding: "10px",
                  borderRadius: "12px",
                  background: "#fff",
                  border: "1px solid rgba(134,98,175,0.12)",
                  opacity: member.pack.visible ? 1 : 0.65,
                }}
              >
                {cover ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={cover}
                    alt=""
                    style={{
                      width: "56px",
                      height: "56px",
                      objectFit: "contain",
                      background: "#f8f6fc",
                      borderRadius: "8px",
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: "56px",
                      height: "56px",
                      background: "#f8f6fc",
                      borderRadius: "8px",
                    }}
                  />
                )}
                <div style={{ flex: "1 1 260px", display: "grid", gap: "8px", minWidth: 0 }}>
                  <div style={{ fontWeight: 700, color: "#1c2857" }}>
                    {index + 1}. {member.pack.title}{" "}
                    <span style={{ color: "#8662af", fontSize: "13px" }}>
                      ({member.pack.level})
                    </span>
                    <div style={{ fontSize: "12px", fontWeight: 400, color: "#64748b" }}>
                      {formatPackPrice(member.pack.priceCents)} ·{" "}
                      {member.pack.visible ? "Visible" : "Masqué (pas de vignette en boutique)"}
                    </div>
                  </div>
                  <label style={{ ...adminLabelStyle, fontSize: "13px" }}>
                    Nom du niveau sur la vignette
                    <input
                      value={member.variantLabel}
                      maxLength={60}
                      placeholder={defaultLabel(member, levelCount)}
                      onChange={(event) => update(index, { variantLabel: event.target.value })}
                      style={adminInputStyle}
                    />
                    <span style={adminHintStyle}>
                      Vide : « {defaultLabel(member, levelCount)} ».
                    </span>
                  </label>
                  <label
                    style={{
                      ...adminLabelStyle,
                      fontSize: "13px",
                      flexDirection: "row",
                      alignItems: "center",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={member.bundle}
                      onChange={(event) => update(index, { bundle: event.target.checked })}
                    />
                    Ancien lot : pack séparé avec ses propres PDF (déconseillé, utiliser le prix du
                    lot plus bas)
                  </label>
                </div>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    style={adminSmallButton}
                    disabled={index === 0}
                    aria-label={`Monter ${member.pack.title} (${member.pack.level})`}
                    onClick={() => {
                      setSaved(false);
                      setMembers(move(members, index, -1));
                    }}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    style={adminSmallButton}
                    disabled={index === members.length - 1}
                    aria-label={`Descendre ${member.pack.title} (${member.pack.level})`}
                    onClick={() => {
                      setSaved(false);
                      setMembers(move(members, index, 1));
                    }}
                  >
                    ↓
                  </button>
                  <Link
                    href={`/admin/pdf-prets/${member.pack.id}`}
                    style={{ ...adminSmallButton, textDecoration: "none" }}
                  >
                    Modifier le pack
                  </Link>
                  <button
                    type="button"
                    style={{ ...adminSmallButton, color: "#c0392b" }}
                    onClick={() => {
                      setSaved(false);
                      setMembers(members.filter((_, i) => i !== index));
                    }}
                  >
                    Retirer du groupe
                  </button>
                </div>
              </li>
            );
          })}
        </ol>

        {members.length < MAX_GROUP_PACKS ? (
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "14px" }}>
            <label style={{ ...adminLabelStyle, flex: "1 1 280px" }}>
              Ajouter un pack existant
              <select
                value={toAdd}
                onChange={(event) => setToAdd(event.target.value)}
                style={adminInputStyle}
              >
                <option value="">Choisir un pack sans groupe…</option>
                {available.map((pack) => (
                  <option key={pack.id} value={pack.id}>
                    {pack.title} ({pack.level})
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              style={{ ...adminSmallButton, alignSelf: "flex-end", padding: "10px 14px" }}
              disabled={!toAdd}
              onClick={addPack}
            >
              Ajouter
            </button>
          </div>
        ) : null}
        <p style={{ ...adminHintStyle, marginBottom: 0 }}>
          Un pack retiré reste dans la boutique, comme pack seul. Pour un pack qui n&apos;existe pas
          encore :{" "}
          <Link href={`/admin/pdf-prets/nouveau?groupe=${group.id}`} style={{ color: "#6b4d91" }}>
            nouveau pack dans ce groupe
          </Link>
          .
        </p>
      </fieldset>

      <fieldset
        style={{ border: "1px solid rgba(134,98,175,0.18)", borderRadius: "12px", padding: "14px" }}
      >
        <legend style={{ fontWeight: 700, color: "#1c2857", fontSize: "14px" }}>
          Lot de tous les niveaux
        </legend>
        <label style={adminLabelStyle}>
          Prix du lot (en euros)
          <span style={adminHintStyle}>
            Vide : pas de lot. Avec un prix, la fiche affiche une dernière vignette «{" "}
            {bundleLabel(Math.max(bundlePacks.length, 2))} » et l&apos;achat débloque les PDF de
            chaque pack du groupe. Aucun PDF à préparer en plus.
          </span>
          <input
            value={bundlePrice}
            inputMode="decimal"
            placeholder="Exemple : 8,90"
            maxLength={12}
            onChange={(event) => {
              setSaved(false);
              setBundlePrice(event.target.value);
            }}
            style={adminInputStyle}
          />
        </label>
        <div
          style={{
            ...adminHintStyle,
            fontSize: "13px",
            marginTop: "8px",
            display: "grid",
            gap: "4px",
          }}
        >
          <span>
            Packs compris : {bundlePacks.length}
            {bundlePacks.length > 0 ? ` (${bundlePacks.map((pack) => pack.level).join(", ")})` : ""}
            . Un pack masqué, sans prix ou sans PDF n&apos;est pas compris.
          </span>
          <span>
            Prix des packs un par un :{" "}
            {separateTotal === null ? "à compléter" : formatPackPrice(separateTotal)}
          </span>
          {!parsedBundle.ok ? (
            <span style={{ color: "#c0392b" }}>{parsedBundle.error}</span>
          ) : bundleCents === null ? (
            <span>Pas de lot proposé.</span>
          ) : bundlePacks.length < 2 ? (
            <span style={{ color: "#c0392b" }}>
              Il faut au moins 2 packs achetables pour proposer le lot : il ne sera pas affiché.
            </span>
          ) : bundleSaving !== null ? (
            <span style={{ color: "#15803d", fontWeight: 700 }}>
              Économie pour la cliente : {formatPackPrice(bundleSaving)}
            </span>
          ) : (
            <span style={{ color: "#c0392b" }}>
              Le lot ne coûte pas moins cher que les packs un par un.
            </span>
          )}
          {hasLegacyBundle && bundleCents !== null ? (
            <span>
              Avec un prix de lot, l&apos;ancien lot (pack séparé) n&apos;apparaît plus sur la
              fiche.
            </span>
          ) : null}
        </div>
      </fieldset>

      <p style={{ ...adminHintStyle, fontSize: "13px", margin: 0 }}>
        Vignettes en boutique, dans l&apos;ordre : {tilesPreview || "aucune (aucun pack visible)"}
      </p>

      {error ? (
        <p role="alert" style={{ color: "#c0392b", fontSize: "14px", margin: 0 }}>
          {error}
        </p>
      ) : null}
      {saved ? (
        <p role="status" style={{ color: "#15803d", fontSize: "14px", margin: 0 }}>
          Groupe enregistré.
        </p>
      ) : null}

      <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" disabled={saving} onClick={save} style={adminPrimaryButton}>
          {saving ? "Enregistrement…" : "Enregistrer le groupe"}
        </button>
        {hasVisible ? (
          <a
            href={groupPageHref(group.slug)}
            target="_blank"
            rel="noreferrer"
            style={{ color: "#6b4d91", fontSize: "14px" }}
          >
            Voir la fiche en boutique
          </a>
        ) : null}
        <button
          type="button"
          onClick={removeGroup}
          style={{ ...adminSmallButton, color: "#c0392b", marginLeft: "auto" }}
        >
          Supprimer le groupe
        </button>
      </div>
    </div>
  );
}

export default function AdminReadyPdfPackGroupPage() {
  const params = useParams<{ id: string }>();
  return (
    <AdminGate>
      <EditGroup id={params.id} />
    </AdminGate>
  );
}
