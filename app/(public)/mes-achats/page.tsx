"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { EmailConfirmCard } from "@/components/packs/email-confirm-card";
import { PackCover } from "@/components/packs/pack-cover";
import { CatalogueShell } from "@/components/packs/public-catalogue-ui";
import { PackSearchFilters } from "@/components/packs/pack-search-filters";
import { filterPurchases, type PackLevelFilter } from "@/lib/packs/ready-pdf-pack-filter";
import { formatPackPrice } from "@/lib/packs/ready-pdf-packs";

type Purchase = {
  id: string;
  createdAt: string;
  amountCents: number;
  title: string;
  bundle: boolean;
  gift?: boolean;
  packs: {
    id: string;
    title: string;
    level: string;
    coverUrl: string | null;
    files: { id: string; name: string; url: string }[];
  }[];
};

function PackDownloads({ pack }: { pack: Purchase["packs"][number] }) {
  if (pack.files.length === 0) {
    return (
      <p style={{ margin: 0, color: "#64748b", fontSize: "14px" }}>
        Les fichiers de ce pack ne sont plus disponibles. Écris-nous si besoin.
      </p>
    );
  }
  return (
    <ul style={{ margin: 0, padding: "0 0 0 18px" }}>
      {pack.files.map((file) => (
        <li key={file.id}>
          <a href={file.url} style={{ color: "#6b4d91", fontWeight: 700 }}>
            Télécharger {file.name}
          </a>
        </li>
      ))}
    </ul>
  );
}

export default function MesAchatsPage() {
  const [state, setState] = useState<"loading" | "guest" | "ready">("loading");
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState<PackLevelFilter>("");
  // Adresse non confirmée : on propose de la confirmer pour les achats faits sans compte.
  const [account, setAccount] = useState<{ email: string; verified: boolean } | null>(null);
  // Après une inscription, ?codeEnvoye=1 ouvre directement le champ du code.
  const [codeAlreadySent, setCodeAlreadySent] = useState(false);

  const load = useCallback(() => {
    fetch("/api/pdf-prets/achats", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          setState("guest");
          return;
        }
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setError(data?.error ?? "Chargement impossible.");
          setState("ready");
          return;
        }
        setPurchases(data.purchases ?? []);
        if (typeof data.email === "string") {
          setAccount({ email: data.email, verified: data.emailVerified === true });
        }
        setState("ready");
      })
      .catch(() => {
        setError("Chargement impossible.");
        setState("ready");
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("codeEnvoye") === "1") {
      setCodeAlreadySent(true);
    }
  }, []);

  const visible = useMemo(
    () => filterPurchases(purchases, query, level),
    [purchases, query, level],
  );
  const filtering = query.trim().length > 0 || level !== "";

  return (
    <CatalogueShell>
      <p style={{ margin: 0 }}>
        <Link href="/packs" style={{ color: "#6b4d91", fontSize: "14px" }}>
          ‹ PDF prêts à imprimer
        </Link>
      </p>
      <h1
        className="font-title text-4xl font-bold"
        style={{ color: "#1c2857", margin: "12px 0 8px" }}
      >
        Mes achats
      </h1>
      <p style={{ color: "#64748b", margin: "0 0 24px" }}>
        Tes PDF restent disponibles ici. Les achats faits sans compte avec la même adresse
        apparaissent aussi, une fois ton adresse confirmée.
      </p>

      {state === "loading" ? <p style={{ color: "#94a3b8" }}>Chargement…</p> : null}
      {state === "guest" ? (
        <p style={{ color: "#1c2857" }}>
          <Link href="/teacher/login" style={{ color: "#6b4d91", fontWeight: 700 }}>
            Connecte-toi
          </Link>{" "}
          pour voir tes achats. Si tu as payé sans compte,{" "}
          <Link href="/retrouver-achat" style={{ color: "#6b4d91", fontWeight: 700 }}>
            demande tes liens par e-mail
          </Link>
          .
        </p>
      ) : null}
      {error ? (
        <p role="alert" style={{ color: "#c0392b" }}>
          {error}
        </p>
      ) : null}
      {state === "ready" && account && !account.verified ? (
        <EmailConfirmCard email={account.email} onConfirmed={load} initialSent={codeAlreadySent} />
      ) : null}
      {state === "ready" && !error && purchases.length === 0 ? (
        <p style={{ color: "#64748b" }}>Aucun achat pour le moment.</p>
      ) : null}
      {state === "ready" && !error && purchases.length > 0 ? (
        <>
          <div style={{ marginBottom: "20px" }}>
            <PackSearchFilters
              query={query}
              onQueryChange={setQuery}
              level={level}
              onLevelChange={setLevel}
            />
          </div>
          {visible.length === 0 && filtering ? (
            <p role="status" style={{ color: "#64748b", margin: "0 0 12px" }}>
              Aucun pack trouvé
            </p>
          ) : null}
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "12px" }}>
            {visible.map((purchase) => (
              <li
                key={purchase.id}
                style={{
                  padding: "16px",
                  borderRadius: "16px",
                  background: "rgba(255,255,255,0.88)",
                  border: "1px solid rgba(134,98,175,0.16)",
                }}
              >
                <div style={{ fontWeight: 700, color: "#1c2857" }}>{purchase.title}</div>
                <div style={{ fontSize: "13px", color: "#64748b", margin: "4px 0 12px" }}>
                  {new Date(purchase.createdAt).toLocaleDateString("fr-FR")} ·{" "}
                  {purchase.gift ? "Offert par UsakoSchool" : formatPackPrice(purchase.amountCents)}
                </div>
                {purchase.bundle ? (
                  <div style={{ display: "grid", gap: "12px" }}>
                    {purchase.packs.map((pack) => (
                      <div
                        key={pack.id}
                        style={{ display: "flex", gap: "14px", alignItems: "flex-start" }}
                      >
                        <PackCover src={pack.coverUrl} label={`${pack.title} ${pack.level}`} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 700, color: "#1c2857", fontSize: "14px" }}>
                            {pack.title}{" "}
                            <span style={{ color: "#8662af", fontSize: "13px" }}>
                              ({pack.level})
                            </span>
                          </div>
                          <div style={{ marginTop: "6px" }}>
                            <PackDownloads pack={pack} />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  purchase.packs.map((pack) => (
                    <div
                      key={pack.id}
                      style={{ display: "flex", gap: "14px", alignItems: "flex-start" }}
                    >
                      <PackCover src={pack.coverUrl} label={`${pack.title} ${pack.level}`} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <PackDownloads pack={pack} />
                      </div>
                    </div>
                  ))
                )}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </CatalogueShell>
  );
}
