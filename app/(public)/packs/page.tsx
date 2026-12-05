import type { Metadata } from "next";
import Link from "next/link";

import { CatalogueShell, PackPreviewGrid } from "@/components/packs/public-catalogue-ui";
import { ReadyPdfPacksSection } from "@/components/packs/ready-pdf-packs-section";
import { ReadyPdfPurchaseStatus } from "@/components/packs/ready-pdf-purchase-status";
import { getServerSession } from "@/lib/auth/server-session";
import { listPublicPacks, parsePublicTheme, publicThemeLabel } from "@/lib/packs/public-catalogue";
import { packsListingHref, parsePackSort } from "@/lib/packs/ready-pdf-pack-sort";
import { pageSocial } from "@/lib/seo";

const pageDescription =
  "Catalogue de packs imprimables pour la maternelle : imagiers, memory et cartes à imprimer.";

export const metadata: Metadata = pageSocial({
  title: "Packs imprimables",
  description: pageDescription,
  path: "/packs",
});

export const dynamic = "force-dynamic";

const themeFilters = [
  { value: "", label: "Tous les thèmes" },
  { value: "General", label: "Général" },
] as const;

type PacksPageProps = {
  searchParams: Promise<{
    theme?: string | string[];
    achat?: string | string[];
    session_id?: string | string[];
    // Ajouté par Stripe au retour d'une validation 3D Secure (formulaire intégré).
    payment_intent?: string | string[];
    tri?: string | string[];
  }>;
};

export default async function PacksPage({ searchParams }: PacksPageProps) {
  const params = await searchParams;
  const theme = parsePublicTheme(params.theme);
  const achat = Array.isArray(params.achat) ? params.achat[0] : params.achat;
  const sessionId =
    (Array.isArray(params.session_id) ? params.session_id[0] : params.session_id) ??
    (Array.isArray(params.payment_intent) ? params.payment_intent[0] : params.payment_intent);
  const tri = parsePackSort(params.tri);
  // Après un paiement sans compte, la page merci propose de créer un compte.
  const loggedIn = achat === "merci" ? Boolean(await getServerSession().catch(() => null)) : true;
  let unavailable = false;
  let packs: Awaited<ReturnType<typeof listPublicPacks>> = [];

  try {
    packs = await listPublicPacks(theme);
  } catch (error) {
    console.error(error);
    unavailable = true;
  }

  return (
    <CatalogueShell>
      <header style={{ display: "flex", flexDirection: "column", gap: "12px", maxWidth: "720px" }}>
        <p
          className="font-bold text-xs uppercase tracking-widest"
          style={{ color: "#8662af", margin: 0 }}
        >
          Catalogue
        </p>
        <h1 className="font-title text-4xl font-bold" style={{ color: "#1c2857", margin: 0 }}>
          Packs imprimables
        </h1>
        <p className="text-base leading-relaxed" style={{ color: "#64748b", margin: 0 }}>
          Imagiers et memory prêts pour la maternelle. Ouvre un pack pour voir les images, puis
          connecte-toi pour télécharger le PDF.
        </p>
      </header>

      <ReadyPdfPurchaseStatus achat={achat} sessionId={sessionId} loggedIn={loggedIn} />

      <nav
        aria-label="Filtrer par thème"
        style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "24px" }}
      >
        {themeFilters.map((filter) => {
          const active = (theme ?? "") === filter.value;
          const href = packsListingHref({
            theme: filter.value || undefined,
            tri,
            achat,
            sessionId,
          });

          return (
            <Link
              key={filter.label}
              href={href}
              aria-current={active ? "page" : undefined}
              className="font-bold text-sm"
              style={{
                padding: "8px 14px",
                borderRadius: "999px",
                textDecoration: "none",
                background: active ? "rgba(134,98,175,0.14)" : "white",
                color: active ? "#6b4d91" : "#1c2857",
                border: "1px solid rgba(134,98,175,0.22)",
              }}
            >
              {filter.label}
            </Link>
          );
        })}
      </nav>

      {unavailable ? (
        <p style={{ color: "#64748b", marginTop: "28px" }}>
          Le catalogue est momentanément indisponible. Réessaie dans un instant.
        </p>
      ) : null}

      {!unavailable && packs.length === 0 ? (
        <p style={{ color: "#64748b", marginTop: "28px" }}>
          {theme ? "Aucun pack publié pour ce thème." : "Aucun pack publié pour le moment."}
        </p>
      ) : null}

      {packs.length > 0 ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(min(240px, 100%), 1fr))",
            gap: "16px",
            marginTop: "28px",
          }}
        >
          {packs.map((pack) => (
            <article
              key={pack.slug}
              className="rounded-[16px]"
              style={{
                background: "rgba(255,255,255,0.78)",
                border: "1px solid rgba(255,255,255,0.85)",
                boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
                overflow: "hidden",
              }}
            >
              <Link
                href={`/packs/${pack.slug}`}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  textDecoration: "none",
                  color: "inherit",
                  height: "100%",
                }}
              >
                <div style={{ padding: "12px 12px 0" }}>
                  <PackPreviewGrid previews={pack.previews} variant="card" />
                </div>
                <div
                  style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "16px" }}
                >
                  <p className="text-xs font-bold" style={{ color: "#8662af", margin: 0 }}>
                    {publicThemeLabel(pack.theme)} · {pack.level}
                  </p>
                  <h2
                    className="font-title text-xl font-bold"
                    style={{ color: "#1c2857", margin: 0 }}
                  >
                    {pack.title}
                  </h2>
                  <p className="text-sm leading-relaxed" style={{ color: "#64748b", margin: 0 }}>
                    {pack.description || "Imagier et memory prêts à imprimer pour la classe."}
                  </p>
                </div>
              </Link>
            </article>
          ))}
        </div>
      ) : null}

      <ReadyPdfPacksSection tri={tri} theme={theme} achat={achat} sessionId={sessionId} />
    </CatalogueShell>
  );
}
