"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { AdminGate } from "@/components/admin/admin-gate";
import { formatPackPrice, packPreviewUrls, type ReadyPdfPack } from "@/lib/packs/ready-pdf-packs";

const smallButton = {
  padding: "6px 10px",
  borderRadius: "8px",
  border: "1px solid rgba(134,98,175,0.25)",
  background: "#fff",
  color: "#6b4d91",
  fontSize: "13px",
  cursor: "pointer",
};

function PacksList() {
  const [packs, setPacks] = useState<ReadyPdfPack[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/pdf-prets", { cache: "no-store" });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setError(data?.error ?? "Chargement impossible.");
      return;
    }
    setPacks(data.packs);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<Response>) {
    setBusy(true);
    setError(null);
    try {
      const res = await action();
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? "Action impossible.");
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  const toggle = (pack: ReadyPdfPack) =>
    run(() =>
      fetch(`/api/admin/pdf-prets/${pack.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visible: !pack.visible }),
      }),
    );
  const move = (pack: ReadyPdfPack, direction: "haut" | "bas") =>
    run(() =>
      fetch(`/api/admin/pdf-prets/${pack.id}/deplacer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ direction }),
      }),
    );
  const remove = (pack: ReadyPdfPack) => {
    if (
      !window.confirm(
        `Supprimer définitivement « ${pack.title} (${pack.level}) » et ses fichiers ?`,
      )
    )
      return;
    void run(() => fetch(`/api/admin/pdf-prets/${pack.id}`, { method: "DELETE" }));
  };

  return (
    <div>
      <p style={{ margin: "0 0 8px" }}>
        <Link href="/admin" style={{ color: "#6b4d91", fontSize: "14px" }}>
          ‹ Administration
        </Link>
      </p>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <h1 style={{ fontSize: "22px", fontWeight: 700, color: "#1c2857", margin: 0 }}>
          PDF prêts à imprimer
        </h1>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <Link
            href="/admin/pdf-prets/groupes"
            style={{
              padding: "10px 16px",
              borderRadius: "999px",
              border: "1px solid rgba(134,98,175,0.35)",
              background: "#fff",
              color: "#6b4d91",
              fontWeight: 700,
              fontSize: "14px",
              textDecoration: "none",
            }}
          >
            Groupes de niveaux
          </Link>
          <Link
            href="/admin/pdf-prets/nouveau"
            style={{
              padding: "10px 16px",
              borderRadius: "999px",
              background: "#8662af",
              color: "#fff",
              fontWeight: 700,
              fontSize: "14px",
              textDecoration: "none",
            }}
          >
            Nouveau pack
          </Link>
        </div>
      </div>
      <p style={{ color: "#64748b", fontSize: "14px", margin: "8px 0 24px" }}>
        L&apos;ordre ci-dessous est celui de la page Packs. Les packs masqués n&apos;y apparaissent
        pas. Les packs d&apos;un même groupe de niveaux forment une seule carte, à la place du
        premier d&apos;entre eux.
      </p>

      {error ? (
        <p role="alert" style={{ color: "#c0392b", fontSize: "14px" }}>
          {error}
        </p>
      ) : null}
      {packs === null && !error ? <p style={{ color: "#94a3b8" }}>Chargement…</p> : null}
      {packs?.length === 0 ? <p style={{ color: "#64748b" }}>Aucun pack pour le moment.</p> : null}

      <ul
        style={{
          listStyle: "none",
          padding: 0,
          margin: 0,
          display: "flex",
          flexDirection: "column",
          gap: "10px",
        }}
      >
        {packs?.map((pack, index) => {
          const cover = packPreviewUrls(pack)[0];
          return (
            <li
              key={pack.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "14px",
                flexWrap: "wrap",
                padding: "12px",
                background: "#fff",
                borderRadius: "14px",
                border: "1px solid rgba(134,98,175,0.12)",
                opacity: pack.visible ? 1 : 0.6,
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
              <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                <div style={{ fontWeight: 700, color: "#1c2857" }}>
                  {pack.title}{" "}
                  <span style={{ color: "#8662af", fontSize: "13px" }}>({pack.level})</span>
                </div>
                <div style={{ fontSize: "13px", color: "#64748b" }}>
                  {formatPackPrice(pack.priceCents)} · {pack.visible ? "Visible" : "Masqué"} ·{" "}
                  {pack.files.length > 0 ? `${pack.files.length} PDF` : "PDF manquant"} ·{" "}
                  {pack.previewKeys.length} aperçu(s)
                </div>
                {pack.group ? (
                  <div style={{ fontSize: "13px", color: "#6b4d91", marginTop: "2px" }}>
                    Groupe :{" "}
                    <Link
                      href={`/admin/pdf-prets/groupes/${pack.group.id}`}
                      style={{ color: "#6b4d91" }}
                    >
                      {pack.group.title}
                    </Link>
                    {pack.groupBundle ? " · lot de tous les niveaux" : ""}
                  </div>
                ) : null}
              </div>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  style={smallButton}
                  disabled={busy || index === 0}
                  onClick={() => move(pack, "haut")}
                  aria-label={`Monter ${pack.title}`}
                >
                  ↑
                </button>
                <button
                  type="button"
                  style={smallButton}
                  disabled={busy || index === packs.length - 1}
                  onClick={() => move(pack, "bas")}
                  aria-label={`Descendre ${pack.title}`}
                >
                  ↓
                </button>
                <button
                  type="button"
                  style={smallButton}
                  disabled={busy}
                  onClick={() => toggle(pack)}
                >
                  {pack.visible ? "Masquer" : "Afficher"}
                </button>
                <Link
                  href={`/admin/pdf-prets/${pack.id}`}
                  style={{ ...smallButton, textDecoration: "none" }}
                >
                  Modifier
                </Link>
                <button
                  type="button"
                  style={{ ...smallButton, color: "#c0392b" }}
                  disabled={busy}
                  onClick={() => remove(pack)}
                >
                  Supprimer
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function AdminReadyPdfPacksPage() {
  return (
    <AdminGate>
      <PacksList />
    </AdminGate>
  );
}
