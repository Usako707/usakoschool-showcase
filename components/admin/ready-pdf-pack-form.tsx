"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { levelLongLabel, type ReadyPdfPackGroupRef } from "@/lib/packs/ready-pdf-pack-groups";

import {
  MAX_PDF_FILES,
  MAX_PREVIEWS,
  pdfDisplayName,
  previewUrl,
  priceInputValue,
  type ReadyPdfPack,
} from "@/lib/packs/ready-pdf-packs";

const inputStyle = {
  width: "100%",
  padding: "10px 12px",
  borderRadius: "10px",
  border: "1px solid rgba(134,98,175,0.25)",
  fontSize: "14px",
  background: "#fff",
};
const labelStyle = {
  display: "flex",
  flexDirection: "column" as const,
  gap: "6px",
  fontSize: "14px",
  fontWeight: 600,
  color: "#1c2857",
};
const hintStyle = { fontSize: "12px", fontWeight: 400, color: "#64748b" };

function moveItem<T>(items: T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

// Formulaire de création ou de modification d'un pack PDF prêt à imprimer.
// initialGroupId : groupe déjà choisi (lien « Ajouter un nouveau pack à ce groupe »).
export function ReadyPdfPackForm({
  pack,
  initialGroupId,
}: {
  pack?: ReadyPdfPack;
  initialGroupId?: string;
}) {
  const router = useRouter();
  const [groups, setGroups] = useState<ReadyPdfPackGroupRef[]>([]);
  const [groupId, setGroupId] = useState(pack ? (pack.group?.id ?? "") : (initialGroupId ?? ""));
  const [level, setLevel] = useState(pack?.level ?? "");

  useEffect(() => {
    fetch("/api/admin/pdf-prets/groupes", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.groups)) {
          setGroups(
            data.groups.map((group: ReadyPdfPackGroupRef) => ({
              id: group.id,
              slug: group.slug,
              title: group.title,
            })),
          );
        }
      })
      .catch(() => undefined);
  }, []);
  const [keptPreviews, setKeptPreviews] = useState<string[]>(pack?.previewKeys ?? []);
  const [keptFiles, setKeptFiles] = useState(
    (pack?.files ?? []).map((file) => ({ id: file.id, name: file.name })),
  );
  const [newPdfs, setNewPdfs] = useState<{ key: string; file: File; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const freeSlots = MAX_PREVIEWS - keptPreviews.length;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const newFiles = form
      .getAll("previews")
      .filter((file) => file instanceof File && file.size > 0);
    if (newFiles.length > freeSlots) {
      setError(`${MAX_PREVIEWS} aperçus au plus par pack.`);
      return;
    }
    for (const key of keptPreviews) form.append("keepPreview", key);
    form.delete("pdfPicker");
    for (const file of keptFiles) {
      form.append("keepFile", file.id);
      form.set(`fileName_${file.id}`, file.name);
    }
    for (const pdf of newPdfs) {
      form.append("pdfs", pdf.file);
      form.append("pdfNames", pdf.name);
    }

    setSaving(true);
    try {
      const res = await fetch(pack ? `/api/admin/pdf-prets/${pack.id}` : "/api/admin/pdf-prets", {
        method: pack ? "PATCH" : "POST",
        body: form,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? "Enregistrement impossible.");
        return;
      }
      router.push("/admin/pdf-prets");
      router.refresh();
    } catch {
      setError("Enregistrement impossible.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "680px" }}
    >
      <label style={labelStyle}>
        Titre
        <input
          name="title"
          required
          maxLength={160}
          defaultValue={pack?.title}
          style={inputStyle}
        />
      </label>
      <label style={labelStyle}>
        Niveau
        <input
          name="level"
          required
          maxLength={60}
          value={level}
          onChange={(event) => setLevel(event.target.value)}
          placeholder="MS-GS"
          style={inputStyle}
        />
      </label>
      <label style={labelStyle}>
        Description
        <textarea
          name="description"
          required
          maxLength={2000}
          rows={4}
          defaultValue={pack?.description}
          style={inputStyle}
        />
      </label>
      <label style={labelStyle}>
        Contenu (facultatif)
        <input
          name="pagesLabel"
          maxLength={120}
          defaultValue={pack?.pagesLabel ?? ""}
          placeholder="20 fiches + corrigés"
          style={inputStyle}
        />
      </label>
      <label style={labelStyle}>
        Prix en euros
        <span style={hintStyle}>
          Par exemple 3,90. Laisser vide pour afficher « Prix à venir ».
        </span>
        <input
          name="price"
          inputMode="decimal"
          defaultValue={priceInputValue(pack?.priceCents ?? null)}
          style={inputStyle}
        />
      </label>
      <label style={labelStyle}>
        Identifiant dans l&apos;adresse (facultatif)
        <span style={hintStyle}>
          Minuscules, chiffres et tirets. Rempli à partir du titre et du niveau si vide.
        </span>
        <input name="slug" maxLength={120} defaultValue={pack?.slug} style={inputStyle} />
      </label>
      <fieldset
        style={{ border: "1px solid rgba(134,98,175,0.18)", borderRadius: "12px", padding: "14px" }}
      >
        <legend style={{ fontWeight: 700, color: "#1c2857", fontSize: "14px" }}>
          Groupe de niveaux (facultatif)
        </legend>
        <p style={{ ...hintStyle, margin: "0 0 10px" }}>
          Pour le même thème en plusieurs niveaux (PS, MS, GS) : la boutique montre une seule fiche,
          avec une vignette par niveau.{" "}
          <Link href="/admin/pdf-prets/groupes" style={{ color: "#6b4d91" }}>
            Gérer les groupes de niveaux
          </Link>
        </p>
        <label style={labelStyle}>
          Groupe
          <select
            name="groupId"
            value={groupId}
            onChange={(event) => setGroupId(event.target.value)}
            style={inputStyle}
          >
            <option value="">Aucun groupe (pack seul)</option>
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.title}
              </option>
            ))}
            {groupId && !groups.some((group) => group.id === groupId) ? (
              <option value={groupId}>
                {pack?.group?.id === groupId ? pack.group.title : "Groupe choisi"}
              </option>
            ) : null}
          </select>
        </label>
        {groupId ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginTop: "12px" }}>
            <label style={labelStyle}>
              Nom du niveau sur la vignette (facultatif)
              <span style={hintStyle}>
                {level.trim()
                  ? `Laisser vide pour « ${levelLongLabel(level)} », déduit du niveau.`
                  : "Laisser vide pour utiliser le nom déduit du niveau (PS donne « Petite section »)."}{" "}
                Un nouveau pack se place en dernière vignette.
              </span>
              <input
                name="variantLabel"
                maxLength={60}
                defaultValue={pack?.variantLabel ?? ""}
                style={inputStyle}
              />
            </label>
            <label style={{ ...labelStyle, flexDirection: "row", alignItems: "center" }}>
              <input
                type="checkbox"
                name="groupBundle"
                value="1"
                defaultChecked={pack?.groupBundle ?? false}
              />
              Ce pack est le lot de tous les niveaux (vignette « Les 3 niveaux », à son propre prix)
            </label>
          </div>
        ) : null}
      </fieldset>
      <label style={{ ...labelStyle, flexDirection: "row", alignItems: "center" }}>
        <input type="checkbox" name="visible" value="1" defaultChecked={pack?.visible ?? false} />
        Visible sur la page Packs
      </label>

      <fieldset
        style={{ border: "1px solid rgba(134,98,175,0.18)", borderRadius: "12px", padding: "14px" }}
      >
        <legend style={{ fontWeight: 700, color: "#1c2857", fontSize: "14px" }}>
          PDF à télécharger (privés, {MAX_PDF_FILES} au plus)
        </legend>
        {keptFiles.length + newPdfs.length === 0 ? (
          <p style={{ fontSize: "13px", color: "#64748b", margin: "0 0 10px" }}>
            Aucun PDF enregistré. Sans PDF, le pack ne peut pas être acheté.
          </p>
        ) : null}
        <ol
          style={{ listStyle: "none", padding: 0, margin: "0 0 10px", display: "grid", gap: "8px" }}
        >
          {keptFiles.map((file, index) => (
            <li
              key={file.id}
              style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}
            >
              <input
                aria-label="Nom affiché du PDF"
                value={file.name}
                maxLength={160}
                onChange={(event) =>
                  setKeptFiles(
                    keptFiles.map((item) =>
                      item.id === file.id ? { ...item, name: event.target.value } : item,
                    ),
                  )
                }
                style={{ ...inputStyle, flex: "1 1 220px", width: "auto" }}
              />
              <button
                type="button"
                aria-label={`Monter ${file.name}`}
                disabled={index === 0}
                onClick={() => setKeptFiles(moveItem(keptFiles, index, -1))}
              >
                ↑
              </button>
              <button
                type="button"
                aria-label={`Descendre ${file.name}`}
                disabled={index === keptFiles.length - 1}
                onClick={() => setKeptFiles(moveItem(keptFiles, index, 1))}
              >
                ↓
              </button>
              {pack ? (
                <a href={`/api/admin/pdf-prets/${pack.id}/pdf/${file.id}`}>Télécharger</a>
              ) : null}
              <button
                type="button"
                onClick={() => setKeptFiles(keptFiles.filter((item) => item.id !== file.id))}
              >
                Retirer
              </button>
            </li>
          ))}
          {newPdfs.map((pdf, index) => (
            <li
              key={pdf.key}
              style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}
            >
              <input
                aria-label="Nom affiché du nouveau PDF"
                value={pdf.name}
                maxLength={160}
                onChange={(event) =>
                  setNewPdfs(
                    newPdfs.map((item) =>
                      item.key === pdf.key ? { ...item, name: event.target.value } : item,
                    ),
                  )
                }
                style={{ ...inputStyle, flex: "1 1 220px", width: "auto" }}
              />
              <button
                type="button"
                disabled={index === 0}
                aria-label={`Monter ${pdf.name}`}
                onClick={() => setNewPdfs(moveItem(newPdfs, index, -1))}
              >
                ↑
              </button>
              <button
                type="button"
                disabled={index === newPdfs.length - 1}
                aria-label={`Descendre ${pdf.name}`}
                onClick={() => setNewPdfs(moveItem(newPdfs, index, 1))}
              >
                ↓
              </button>
              <span style={hintStyle}>Nouveau</span>
              <button
                type="button"
                onClick={() => setNewPdfs(newPdfs.filter((item) => item.key !== pdf.key))}
              >
                Retirer
              </button>
            </li>
          ))}
        </ol>
        {keptFiles.length + newPdfs.length < MAX_PDF_FILES ? (
          <input
            type="file"
            name="pdfPicker"
            accept="application/pdf"
            multiple
            onChange={(event) => {
              const picked = Array.from(event.target.files ?? []).map((file) => ({
                key: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
                file,
                name: pdfDisplayName("", file.name) ?? "PDF",
              }));
              setNewPdfs([...newPdfs, ...picked].slice(0, MAX_PDF_FILES - keptFiles.length));
              event.target.value = "";
            }}
          />
        ) : null}
        <p style={hintStyle}>
          Chaque PDF a son nom affiché. Les nouveaux PDF s&apos;ajoutent à la fin. 80 Mo au plus par
          fichier.
        </p>
      </fieldset>

      <fieldset
        style={{ border: "1px solid rgba(134,98,175,0.18)", borderRadius: "12px", padding: "14px" }}
      >
        <legend style={{ fontWeight: 700, color: "#1c2857", fontSize: "14px" }}>
          Aperçus ({MAX_PREVIEWS} au plus, publics)
        </legend>
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginBottom: "10px" }}>
          {keptPreviews.map((key, i) => {
            const url = previewUrl(key);
            return (
              <div key={key} style={{ width: "110px", textAlign: "center" }}>
                {url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={url}
                    alt={`Aperçu ${i + 1}`}
                    style={{
                      width: "110px",
                      height: "110px",
                      objectFit: "contain",
                      background: "#f8f6fc",
                      borderRadius: "8px",
                    }}
                  />
                ) : null}
                <button
                  type="button"
                  onClick={() => setKeptPreviews(keptPreviews.filter((k) => k !== key))}
                  style={{ fontSize: "12px" }}
                >
                  Retirer
                </button>
              </div>
            );
          })}
        </div>
        {freeSlots > 0 ? (
          <input type="file" name="previews" accept="image/png,image/jpeg,image/webp" multiple />
        ) : (
          <p style={hintStyle}>Retirez un aperçu pour en ajouter un autre.</p>
        )}
        <p style={hintStyle}>
          PNG, JPG ou WebP, 5 Mo au plus chacun. Le premier sert de couverture.
        </p>
      </fieldset>

      {error ? (
        <p role="alert" style={{ color: "#c0392b", fontSize: "14px", margin: 0 }}>
          {error}
        </p>
      ) : null}

      <div style={{ display: "flex", gap: "12px" }}>
        <button
          type="submit"
          disabled={saving}
          style={{
            padding: "10px 18px",
            borderRadius: "999px",
            border: "none",
            background: "#8662af",
            color: "#fff",
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          {saving ? "Enregistrement…" : "Enregistrer"}
        </button>
        <Link
          href="/admin/pdf-prets"
          style={{ alignSelf: "center", color: "#6b4d91", fontSize: "14px" }}
        >
          Annuler
        </Link>
      </div>
    </form>
  );
}
